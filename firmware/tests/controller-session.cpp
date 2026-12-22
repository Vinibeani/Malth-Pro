// Sessao completa do Controller.cpp REAL em instrucoes AVR (avr8js), sem aplicativo.
// O jogo e simulado pelos relatorios USB PID reais (sequencia observada no ETS2).
// Nao simula a eletronica da BTS7960 nem o USB fisico: verifica a logica de liberacao
// do motor (D8 = PORTB bit4) e a forca calculada (diagnosticForce).
#include <Arduino.h>
struct TestUSB { bool present = true; bool configured() { return present; } } testUSB;
struct TestSerial { void begin(unsigned long) {} uint32_t baud() { return 115200; } bool dtr() { return true; } } testSerial;
#define USBDevice testUSB
#define Serial testSerial
static unsigned long clockUs = 1000;
extern "C" {
unsigned long millis(void) { return clockUs / 1000; }
unsigned long micros(void) { return clockUs; }
void pinMode(uint8_t, uint8_t) {}
void digitalWrite(uint8_t, uint8_t) {}
int digitalRead(uint8_t) { return HIGH; }
static int testAnalog[6] = {512, 512, 512, 512, 512, 512};
int analogRead(uint8_t pin) { return testAnalog[pin - A0]; }
void attachInterrupt(uint8_t, void (*)(void), int) {}
}
extern "C" { extern uint8_t __heap_start; uint8_t* __brkval = &__heap_start; }
#include "Controller.cpp"
FakeDynamicHID testHid;
FakeDynamicHID& DynamicHID() { return testHid; }

volatile uint8_t testResult[3];
static uint8_t cases = 0, failures = 0;
static void check(bool x) { ++cases; if (!x) ++failures; }
static void run(uint32_t ms) { for (uint32_t i = 0; i < ms * 2; ++i) { clockUs += 500; malthLoop(); } }
static bool motorOn() { return PORTB & _BV(4); }
static int32_t force() { return diagnosticForce; }
static void report(const uint8_t* d, uint8_t n) { uint8_t b[24]; memcpy(b, d, n); testHid.pidReportHandler.UppackUsbData(b, n); }
static void wheelAt(int32_t p) { ATOMIC_BLOCK(ATOMIC_RESTORESTATE) { encoderCount = encoderCenter + p; } }
static bool host(const char* text) { char b[80]; strcpy(b, text); reply[0] = 0; command(b); return strstr(reply, "error") == nullptr; }

// Exercise SET/GET_FEATURE and verify the newline required by the desktop parser.
static bool helloOverFeatureReports() {
  static const char expected[] PROGMEM =
    "{\"type\":\"hello\",\"device\":\"MalthPro\",\"protocol\":2,\"firmware\":\"" MALTH_FIRMWARE_VERSION "\","
    "\"registers\":104,\"btsPwmDir\":1,\"ffbAuto\":1,\"g27\":1,\"sOff\":1,\"check\":1}\n";
  auto& channel = DynamicHID().controlChannel;
  uint8_t packet[HidControlChannel::REPORT_SIZE] = {HidControlChannel::REPORT_ID, 8};
  memcpy(packet+2, "HELLO 2\n", 8);
  channel.clear();
  reply[0] = 0;
  if (!channel.accept(packet, sizeof(packet))) return false;
  serviceHost();
  uint8_t offset = 0;
  while (channel.pending()) {
    channel.report(packet);
    if (packet[0] != HidControlChannel::REPORT_ID || !packet[1] ||
        (unsigned)offset + packet[1] >= sizeof(expected)) return false;
    for (uint8_t i = 0; i < packet[1]; ++i)
      if (packet[i+2] != pgm_read_byte(expected + offset++)) return false;
  }
  return offset == sizeof(expected)-1;
}

static const uint8_t RESET[] = {12, 4}, DISABLE[] = {12, 2}, ENABLE[] = {12, 1};
static const uint8_t ETS_SET[] = {1, 1, 1, 255, 127, 0, 0, 0, 0, 255, 0, 4, 63, 0, 0, 0, 0, 0, 0, 0};
static const uint8_t ETS_FORCE[] = {5, 1, 82, 3}; // +850, valor real lido no ETS2
static const uint8_t ETS_START[] = {10, 1, 1, 1};

int main() {
  malthBegin();
  // A: ligado, sem aplicativo e sem jogo. Volante no centro: nada acontece.
  run(20);
  check(centered && !inhibited && !hostSession); check(force() == 0 && !motorOn());

  // B: batente funciona sem aplicativo (meia faixa padrao = 3001 contagens).
  wheelAt(3500); run(10); check(force() < 0 && motorOn());
  wheelAt(-3500); run(10); check(force() > 0 && motorOn());
  wheelAt(0); run(10); check(force() == 0 && !motorOn());

  // Sem mola ou jogo: o mesmo limite aciona o canal restaurador nos dois lados.
  config.value[CPR] = 1600; config.value[ANGLE] = 900;
  config.value[HARDLOCK] = 100; config.value[MIN_FORCE] = 5;
  const uint8_t limits[] = {0, 30, 50, 100};
  for (uint8_t limit : limits) {
    config.value[MAX_FORCE] = limit;
    uint16_t expected = motorCompare(ICR1, limit * 100U);
    for (int8_t side = -1; side <= 1; side += 2) {
      wheelAt(side * 2000); run(10);
      check(force() == -side * 10000L && motorOn() == (limit != 0));
      check(OCR1A == (side > 0 ? expected : 0) && OCR1B == (side < 0 ? expected : 0));
      wheelAt(side * 1999); run(10); check(force() == 0 && !motorOn());
    }
  }
  defaultConfig(config); wheelAt(0); run(10);

  // C: jogo inicia o FFB sem aplicativo: Reset, cria constante, Set, forca, Start.
  report(RESET, 2);
  USB_FFBReport_CreateNewEffect_Feature_Data_t create = {5, USB_EFFECT_CONSTANT, 0};
  testHid.pidReportHandler.CreateNewEffect(&create);
  report(ETS_SET, sizeof(ETS_SET)); report(ETS_FORCE, sizeof(ETS_FORCE)); report(ETS_START, sizeof(ETS_START));
  run(10);
  int32_t gameForce = force();
  check(gameForce <= -845 && gameForce >= -850 && motorOn()); // 850 * ganho constante 100% ~ -849

  // A stale caller clock must not expire a newly published effect.
  check(calculateForce(0,3001,millis()-1,2000)==gameForce);

  // D: o aplicativo abre no meio da corrida: HELLO nao interrompe e anuncia ffbAuto.
  check(host("HELLO 2") && strstr(reply, "\"ffbAuto\":1") && strstr(reply, "\"firmware\":\"" MALTH_FIRMWARE_VERSION "\"") && strstr(reply, "\"g27\":1"));
  run(5); check(motorOn() && force() == gameForce);

  // E: aplicativo fechado/travado (sem PING por 5 s); o jogo continua enviando: FFB continua.
  for (uint8_t i = 0; i < 50; ++i) { report(ETS_FORCE, sizeof(ETS_FORCE)); run(100); }
  check(motorOn() && force() == gameForce);

  // F: o jogo trava e para de enviar relatorios: efeito ativo some em 1,5..2,0 s.
  run(1400); check(motorOn() && force() == gameForce);
  run(350); check(force() < gameForce / 5 && force() > gameForce / 2); // ~30% no meio do esmaecimento
  run(300); check(force() == 0 && !motorOn());
  // ...mas o batente local continua protegendo o fim de curso.
  wheelAt(3500); run(10); check(force() < 0 && motorOn()); wheelAt(0);

  // G: o jogo volta a enviar: a forca volta.
  report(ETS_FORCE, sizeof(ETS_FORCE)); run(10); check(force() == gameForce && motorOn());

  // H: o jogo desabilita os atuadores (Device Control): tudo desliga, inclusive o batente.
  report(DISABLE, 2); wheelAt(3500); run(10); check(!motorOn());
  report(ENABLE, 2); run(10); check(motorOn() && force() < 0); wheelAt(0);

  // I: corte manual pelo aplicativo (DISARM) vale ate o proximo ARM.
  report(ETS_FORCE, sizeof(ETS_FORCE));
  check(host("DISARM")); run(10); check(!motorOn());
  check(host("ARM")); run(10); check(motorOn() && force() == gameForce);

  // J: transacao de configuracao desliga o motor; ela termina e o FFB volta sozinho.
  check(host("BEGIN")); run(10); check(!motorOn());
  check(!host("SET 9 1")); run(10); check(motorOn());

  // An app crash after BEGIN must not leave the motor blocked forever.
  check(host("BEGIN")); run(10); check(transaction && !motorOn());
  for (uint8_t i = 0; i < 22; ++i) { report(ETS_FORCE, sizeof(ETS_FORCE)); run(100); }
  check(!transaction && motorOn() && force() == gameForce);

  // K: perda do USB: motor desliga e efeitos sao liberados; centro preservado.
  check(host("BEGIN"));
  testUSB.present = false; run(10); check(!motorOn() && centered && !transaction);
  bool empty = true; for (uint8_t id = 1; id <= MAX_EFFECTS; ++id) if (testHid.pidReportHandler.g_EffectStates[id].state) empty = false;
  check(empty);
  testUSB.present = true; run(10); check(force() == 0 && !motorOn());
  wheelAt(3500); run(10); check(motorOn() && force() < 0);

  // ---------- Leitura dos valores do SET (parseValue substitui strtol) ----------
  wheelAt(0);
  check(host("HELLO 2")); // a perda de USB do bloco K encerrou a sessao do aplicativo
  check(host("BEGIN") && host("SET 0 +4000 -32768 32767") && staging.value[0] == 4000 &&
        staging.value[1] == -32768 && staging.value[2] == 32767 && nextRegister == 3);
  check(host("BEGIN") && !host("SET 0 32768") && strstr(reply, "VALUE") && !transaction);
  check(host("BEGIN") && !host("SET 0 -32769") && strstr(reply, "VALUE"));
  check(host("BEGIN") && !host("SET 0 4x") && strstr(reply, "VALUE"));
  check(host("BEGIN") && !host("SET 0 -") && strstr(reply, "VALUE"));
  check(host("BEGIN") && !host("SET 0 99999999999") && strstr(reply, "VALUE"));

  // ---------- Cambio G27/G29 (modo 2) pelo protocolo real ----------
  Config g27 = config;
  g27.value[SHIFTER_MODE] = 2;
  g27.value[Y_LOW] = 256; g27.value[Y_HIGH] = 768;
  g27.value[X_LOW] = 341; g27.value[X_MID] = 682; g27.value[X_HIGH] = 1023;
  const int16_t g27Points[12] = {171,256, 171,768, 512,256, 512,768, 853,256, 853,768};
  for (uint8_t i = 0; i < 12; ++i) g27.value[GEAR_1_X + i] = g27Points[i];
  // Posicoes 7 e R (do H) ficam onde estao: o G27 nao as usa.
  auto send = [](const Config& c) {
    if (!host("BEGIN")) return false;
    char line[80];
    for (uint8_t first = 0; first < REGISTER_COUNT; first += 8) {
      int n = snprintf(line, sizeof(line), "SET %u", first);
      for (uint8_t r = first; r < first + 8 && r < REGISTER_COUNT; ++r) n += snprintf(line + n, sizeof(line) - n, " %d", c.value[r]);
      if (!host(line)) return false;
    }
    return host("COMMIT");
  };
  g27.value[SHIFTER_MODE] = 3;
  check(!send(g27) && strstr(reply, "CONFIG") && config.value[SHIFTER_MODE] == 1);
  g27.value[SHIFTER_MODE] = 2;
  check(send(g27) && config.value[SHIFTER_MODE] == 2 && centered);
  auto stick = [](int x, int y) { testAnalog[4] = x; testAnalog[5] = y; };
  auto reverse = [](bool down) { if (down) PIND &= ~_BV(1); else PIND |= _BV(1); };
  auto hid = [](uint8_t b) { return (wheel.buttons >> b) & 1; };
  auto gearButtons = []() { uint8_t n = 0; for (uint8_t b = 16; b < 24; ++b) n += (wheel.buttons >> b) & 1; return n; };
  check(PORTD & _BV(1)); // pull-up do D2 ligado em malthBegin
  // Conferir cada relatorio de 2 ms: um pulso de 6a ja pode ser capturado pelo jogo.
  auto frames = [&](uint8_t count, uint8_t expected) {
    bool ok = true;
    while (count--) {
      run(2);
      if (gear != expected || gearButtons() != (expected != 0) ||
          (expected && !hid(15 + expected))) ok = false;
    }
    check(ok);
  };
  // Apertar antes do movimento, soltar no encaixe, reaplicar perfil e voltar.
  reverse(true); stick(512, 512); frames(5, 0);
  stick(853, 900); frames(5, 8);
  reverse(false); frames(20, 8);
  check(send(g27)); frames(5, 8);
  stick(853, 512); frames(10, 0);
  // 6a normal e contato acionado somente apos o engate.
  stick(853, 900); frames(31, 0); frames(10, 6);
  reverse(true); frames(5, 6); reverse(false); frames(5, 6);
  stick(853, 512); frames(5, 0);
  // O contato fecha na ultima amostra da janela: re diretamente do neutro.
  stick(853, 900); frames(31, 0); reverse(true); frames(2, 0); frames(4, 8);
  reverse(false); frames(10, 8); stick(853, 512); frames(5, 0);
  // Contato confirmado no neutro, breve perda no trajeto.
  reverse(true); frames(6, 0); reverse(false); frames(20, 0);
  stick(853, 900); frames(5, 8); stick(853, 512); frames(5, 0);
  // Apertar e desistir no neutro nao arma indefinidamente.
  reverse(true); frames(6, 0); reverse(false); frames(80, 0);
  stick(853, 900); frames(31, 0); frames(5, 6); stick(853, 512); frames(5, 0);
  // Um pulso isolado nao engata re. Outras marchas ignoram o switch.
  stick(853, 900); reverse(true); frames(1, 0); reverse(false); frames(30, 0); frames(4, 6);
  reverse(true);
  const int16_t others[5][3] = {{171,100,1}, {171,900,2}, {512,100,3}, {512,900,4}, {853,100,5}};
  for (auto& o : others) { stick(o[0], o[1]); frames(5, o[2]); }
  stick(512, 512); frames(5, 0);
  // Outros eixos e FFB seguem: volante e batente continuam com o cambio em uso.
  wheelAt(3500); run(10); check(motorOn() && force() < 0); wheelAt(0);
  // H-Shifter original: o botao nao altera nada; a re continua sendo a posicao R calibrada.
  Config& h = g27; defaultConfig(h);
  check(send(h) && config.value[SHIFTER_MODE] == 1);
  reverse(true); stick(640, 900); run(10); check(gear == 6 && hid(21) && !hid(23));
  stick(896, 900); run(10); check(gear == 8 && hid(23));
  reverse(false); stick(896, 100); run(10); check(gear == 7 && hid(22) && gearButtons() == 1);
  // Sequencial: o botao tambem nao interfere.
  h.value[SHIFTER_MODE] = 0;
  check(send(h) && config.value[SHIFTER_MODE] == 0);
  reverse(true); stick(512, 512); run(10); check(gearButtons() == 0);
  reverse(false);

  for (uint8_t mode = 0; mode < 3; ++mode) {
    if (mode == 2) {
      h.value[X_LOW]=341; h.value[X_MID]=682; h.value[X_HIGH]=1023;
      for (uint8_t i=0;i<12;++i) h.value[GEAR_1_X+i]=g27Points[i];
    }
    h.value[SHIFTER_MODE] = mode;
    check(send(h));
    stick(mode == 2 ? 853 : 640, 900); reverse(true); run(10);
    h.value[SHIFTER_MODE] = -1;
    check(send(h));
    for (uint8_t i = 0; i < 12; ++i) {
      stick(i & 1 ? 0 : 1023, i & 2 ? 1023 : 0); run(4);
      check(gear == 0 && !(wheel.buttons & 0x03ff0000UL) && raw[4] == 512 && raw[5] == 512 &&
            wheel.rz == 512 && wheel.rudder == 512 && sequentialLatch == 0);
    }
    wheelAt(3500); run(10); check(motorOn() && force() < 0); wheelAt(0);
    check(validConfig(config));
    h.value[SHIFTER_MODE] = mode;
    check(send(h)); run(10); check(gear != 0 || mode == 0);
  }
  check(helloOverFeatureReports());
  defaultConfig(h);
  h.value[PEDAL_MASK] = 7;
  for (uint8_t i = 0; i < 5; ++i) {
    h.value[ACCEL_CURVE+i] = 0;
    h.value[CLUTCH_CURVE+i] = 128;
  }
  h.value[BUTTON_MAP] = 1; h.value[BUTTON_MAP+1] = 0;
  check(send(h));
  testAnalog[0] = testAnalog[1] = testAnalog[2] = 511;
  matrixButtons = 1; matrixRow = 1;
  reportInputs(0,3001);
  check(wheel.y == 0 && wheel.z > 508 && wheel.z < 514 && wheel.rx == 128);
  check(hid(1) && !hid(0));
  h.value[BUTTON_MAP+1] = 1;
  check(!send(h) && config.value[BUTTON_MAP+1] == 0);
  h.value[BUTTON_MAP+1] = 0;
  h.value[INVERT] = 1; check(send(h)); wheelAt(500); run(10); check(wheel.x < 0);
  // Recover the old 65-register layout, then persist extended fields and reload.
  const uint16_t legacyBytes = 65 * sizeof(int16_t);
  eeprom_update_block(&h, (void*)0, legacyBytes);
  eeprom_update_word((uint16_t*)legacyBytes, 42);
  eeprom_update_word((uint16_t*)(legacyBytes+2), recordCrc(h,42,legacyBytes));
  eeprom_update_byte((uint8_t*)(legacyBytes+4), 1);
  eeprom_update_byte((uint8_t*)(legacyBytes+5), 0xa5);
  loadSavedConfig();
  check(generation == 42 && config.value[INVERT] && config.value[BUTTON_MAP] == 0 && config.value[CLUTCH_CURVE] == 102);
  h.value[CONSTANT_FILTER] = 100; h.value[CONSTANT_SCALE] = 0;
  h.value[SQUARE_GAIN] = 40; h.value[TRIANGLE_GAIN] = 5;
  check(send(h) && host("SAVE"));
  while (saving) serviceSave();
  loadSavedConfig();
  check(generation == 43 && config.value[CLUTCH_CURVE] == 128 && config.value[BUTTON_MAP] == 1);
  wheelAt(0); report(RESET,2); testHid.pidReportHandler.CreateNewEffect(&create);
  report(ETS_SET,sizeof(ETS_SET)); report(ETS_FORCE,sizeof(ETS_FORCE)); report(ETS_START,sizeof(ETS_START));
  check(config.value[CONSTANT_FILTER] == 0 && config.value[CONSTANT_SCALE] == 50 &&
        config.value[SQUARE_GAIN] == 100 && config.value[TRIANGLE_GAIN] == 100);
  check(host("CHECK") && strstr(reply,"\"crc\":") && atoi(strstr(reply,"\"crc\":")+6) == (int)configCrc(config));
  check(calculateForce(0,3001,millis(),2000) == gameForce);
  // Short 120 Hz updates, including reversal, return to zero and low ripple.
  const int16_t road[] = {850, 870, 830, -850, 0, 5630, -2100, 0};
  for (int16_t sample : road) {
    const uint8_t packet[] = {5,1,(uint8_t)sample,(uint8_t)(sample >> 8)};
    report(packet,sizeof(packet));
    int32_t f = calculateForce(0,3001,millis(),2000);
    check(labs(f + sample) <= (labs(sample)/200+1));
    run(8); check(force() == f);
  }
  report(ETS_FORCE,sizeof(ETS_FORCE));
  config.value[CONSTANT_GAIN] = 50;
  check(calculateForce(0,3001,millis(),2000) == gameForce / 2);
  config.value[CONSTANT_GAIN] = 0;
  check(calculateForce(0,3001,millis(),2000) == 0);
  auto& effect = testHid.pidReportHandler.g_EffectStates[1];
  effect.magnitude = 1000; effect.period = 1000;
  for (uint8_t wave = 0; wave < 2; ++wave) {
    effect.effectType = wave ? USB_EFFECT_TRIANGLE : USB_EFFECT_SQUARE;
    check(calculateForce(0,3001,millis(),2000) != 0);
  }
  // Local effects are selected by the profile and do not require PID reports from a game.
  report(RESET,2);
  defaultConfig(h);
  h.value[DESKTOP_FORCE] = 100;
  h.value[MIN_FORCE] = 5;
  for (uint8_t local = 1; local <= 3; ++local) {
    h.value[DESKTOP_EFFECT] = local;
    wheelAt(0);
    check(send(h) && host("CENTER"));
    run(10); check(force() == 0 && !motorOn());
    wheelAt(500); run(4); check(force() < 0 && motorOn());
    wheelAt(-500); run(4); check(force() > 0 && motorOn());
    if (local != 1) { run(400); check(force() == 0 && !motorOn()); }
  }
  int32_t firstAcceleration = 0;
  for (uint8_t pass = 0; pass < 2; ++pass) {
    config.value[DAMPER_FILTER] = pass ? 100 : 0;
    wheelAt(0); check(host("CENTER")); run(10);
    wheelAt(1); run(2);
    if (!pass) firstAcceleration = acceleration;
    check(firstAcceleration > 0 && acceleration == firstAcceleration);
  }
  // Uma contagem isolada do encoder nao pode virar um tranco de inercia nem de atrito.
  report(RESET,2); defaultConfig(config); wheelAt(0); host("CENTER"); run(200);
  wheelAt(1);
  int32_t peak = 0;
  for (uint8_t i = 0; i < 20; ++i) { run(2); int32_t a = labs(acceleration) * 1000L / config.value[CPR]; if (a > peak) peak = a; }
  check(peak > 0 && peak < 1500);
  // Movimento lento e constante (1 contagem a cada 4 ciclos): atrito sem liga/desliga.
  int32_t low = 10000, high = 0, at = 1;
  for (uint8_t i = 0; i < 200; ++i) {
    if (!(i & 3)) wheelAt(++at);
    run(2); if (i < 100) continue;
    int32_t f = frictionMetric(friction, config.value[CPR]); if (f < low) low = f; if (f > high) high = f;
  }
  check(low > 0 && high - low < 5000);
  run(400); check(frictionMetric(friction, config.value[CPR]) == 0);
  // Batente: inteiro contra quem empurra ou segura, aliviado na volta.
  check(stopRebound(-10000, 3500, 0, 4000) == -10000 && stopRebound(-10000, 3500, 900, 4000) == -10000);
  check(stopRebound(-10000, 3500, -1000, 4000) == -5000 && stopRebound(10000, -3500, 1000, 4000) == 5000);
  check(stopRebound(-10000, 3500, -9000, 4000) == 0);

  // Reinicio em uso: motor bloqueado ate Centralizar, causa e contagem no diagnostico.
  uint8_t diag[64] = {};
  fillDiagnostic(diag); check(diag[1] == 2 && diag[31] == 0 && diag[33] == 0 && diag[30] > 0);
  const uint16_t marks[] = {BOOT_WATCHDOG, BOOT_RUNNING};
  for (uint8_t i = 0; i < 2; ++i) {
    bootMark = marks[i]; malthBegin(); wheelAt(3500); run(10);
    memset(diag, 0, sizeof(diag)); fillDiagnostic(diag);
    check(!centered && !motorOn() && diag[31] == i + 1 && diag[33] == i + 1);
    check(!host("ARM") && send(h) && strstr(reply, "\"centered\":2"));
    check(host("CENTER") && centered && send(h) && strstr(reply, "\"centered\":1"));
    wheelAt(3500); run(10); check(motorOn());
  }
  bootMark = 0; malthBegin(); check(centered && !centerLost && bootRestarts == 0);
  testResult[1] = cases; testResult[2] = failures; testResult[0] = 0xa5; for (;;) {}
}
