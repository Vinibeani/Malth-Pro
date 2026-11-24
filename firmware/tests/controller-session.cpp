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

  // C: jogo inicia o FFB sem aplicativo: Reset, cria constante, Set, forca, Start.
  report(RESET, 2);
  USB_FFBReport_CreateNewEffect_Feature_Data_t create = {5, USB_EFFECT_CONSTANT, 0};
  testHid.pidReportHandler.CreateNewEffect(&create);
  report(ETS_SET, sizeof(ETS_SET)); report(ETS_FORCE, sizeof(ETS_FORCE)); report(ETS_START, sizeof(ETS_START));
  run(10);
  int32_t gameForce = force();
  check(gameForce < -500 && gameForce > -700 && motorOn()); // 850 * ganho constante 70% ~ -594

  // A stale caller clock must not expire a newly published effect.
  check(calculateForce(0,3001,millis()-1,2000)==gameForce);

  // D: o aplicativo abre no meio da corrida: HELLO nao interrompe e anuncia ffbAuto.
  check(host("HELLO 2") && strstr(reply, "\"ffbAuto\":1") && strstr(reply, "\"firmware\":\"0.2.3\"") && strstr(reply, "\"g27\":1"));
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
  Config invalid = g27; invalid.value[SHIFTER_MODE] = 3;
  check(!send(invalid) && strstr(reply, "CONFIG") && config.value[SHIFTER_MODE] == 1);
  check(send(g27) && config.value[SHIFTER_MODE] == 2 && centered);
  auto stick = [](int x, int y) { testAnalog[4] = x; testAnalog[5] = y; };
  auto reverse = [](bool down) { if (down) PIND &= ~_BV(1); else PIND |= _BV(1); };
  auto hid = [](uint8_t b) { return (wheel.buttons >> b) & 1; };
  auto gearButtons = []() { uint8_t n = 0; for (uint8_t b = 16; b < 24; ++b) n += (wheel.buttons >> b) & 1; return n; };
  check(PORTD & _BV(1)); // pull-up do D2 ligado em malthBegin
  // A: posicao 6/R com botao solto -> 6a (botao HID 22, indice 21).
  reverse(false); stick(853, 900); run(10);
  check(gear == 6 && hid(21) && !hid(23) && gearButtons() == 1 && !reverseButton);
  // E + B: botao pressionado depois, sem mover a alavanca -> re (botao HID 24, indice 23).
  reverse(true); run(10);
  check(gear == 8 && hid(23) && !hid(21) && gearButtons() == 1 && reverseButton);
  // F: botao solto de novo -> volta a 6a.
  reverse(false); run(10);
  check(gear == 6 && hid(21) && !hid(23) && gearButtons() == 1);
  // G: alavanca sai da posicao compartilhada (de R e de 6) -> neutro, nada acionado.
  reverse(true); run(10); check(gear == 8);
  stick(512, 512); run(10); check(gear == 0 && gearButtons() == 0);
  reverse(false); stick(853, 900); run(10); check(gear == 6);
  stick(853, 512); run(10); check(gear == 0 && gearButtons() == 0);
  // C: botao pressionado em outra posicao -> mantem a marcha fisica.
  reverse(true);
  const int16_t others[5][3] = {{171,100,1}, {171,900,2}, {512,100,3}, {512,900,4}, {853,100,5}};
  bool othersOk = true;
  for (auto& o : others) { stick(o[0], o[1]); run(10); if (gear != o[2] || hid(23) || gearButtons() != 1 || !hid(15 + o[2])) othersOk = false; }
  check(othersOk);
  // D: neutro com botao pressionado -> neutro.
  stick(512, 512); run(10); check(gear == 0 && gearButtons() == 0);
  // Debounce: um pulso de 1 leitura nao vira re; contato oscilando a cada leitura tambem nao.
  reverse(false); stick(853, 900); run(10); check(gear == 6);
  reverse(true); run(2); reverse(false); run(10); check(gear == 6 && !hid(23));
  bool bounceOk = true;
  for (uint8_t i = 0; i < 40; ++i) { reverse(i & 1); run(2); if (hid(23)) bounceOk = false; }
  check(bounceOk);
  // Latencia: pressionado firme, a re aparece em ate 3 leituras (~6 ms) e fica estavel.
  reverse(false); run(10); reverse(true); run(8); check(gear == 8);
  bool steady = true; for (uint8_t i = 0; i < 20; ++i) { run(2); if (gear != 8 || hid(21)) steady = false; }
  check(steady);
  // Troca rapida 6 <-> R repetida: nunca as duas ao mesmo tempo.
  bool exclusive = true;
  for (uint8_t i = 0; i < 30; ++i) { reverse(i % 6 < 3); run(2); if (hid(21) && hid(23)) exclusive = false; }
  check(exclusive);
  // Outros eixos e FFB seguem: volante e batente continuam com o cambio em uso.
  wheelAt(3500); run(10); check(motorOn() && force() < 0); wheelAt(0);
  // H-Shifter original: o botao nao altera nada; a re continua sendo a posicao R calibrada.
  Config h = g27; defaultConfig(h);
  check(send(h) && config.value[SHIFTER_MODE] == 1);
  reverse(true); stick(640, 900); run(10); check(gear == 6 && hid(21) && !hid(23));
  stick(896, 900); run(10); check(gear == 8 && hid(23));
  reverse(false); stick(896, 100); run(10); check(gear == 7 && hid(22) && gearButtons() == 1);
  // Sequencial: o botao tambem nao interfere.
  Config sequential = h; sequential.value[SHIFTER_MODE] = 0;
  check(send(sequential) && config.value[SHIFTER_MODE] == 0);
  reverse(true); stick(512, 512); run(10); check(gearButtons() == 0);
  reverse(false);

  for (uint8_t mode = 0; mode < 3; ++mode) {
    h = mode == 2 ? g27 : h; h.value[SHIFTER_MODE] = mode;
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
  check(host("HELLO 2") && strstr(reply, "\"sOff\":1") && strlen(reply) < sizeof(reply));
  testResult[1] = cases; testResult[2] = failures; testResult[0] = 0xa5; for (;;) {}
}
