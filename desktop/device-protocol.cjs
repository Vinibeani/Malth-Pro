const REGISTER_COUNT = 104;
const LEGACY_COUNT = 65;
const PROTOCOL = 2;
const DEVICE = 'MalthPro';

function number(value, fallback, lo, hi, label) {
  const result = value === undefined ? fallback : Number(value);
  if (!Number.isFinite(result) || result < lo || result > hi) throw new RangeError(`${label}: valor permitido de ${lo} a ${hi}.`);
  return Math.round(result);
}

function encodeProfile(profile, registerCount = REGISTER_COUNT) {
  if (!profile || typeof profile.settings !== 'object' || !profile.settings) throw new TypeError('Perfil inválido.');
  const s = profile.settings;
  const driveMode = { '2PWM + 1DIR': 2, '1PWM + 1DIR': 4 }[s.driveModeCfg ?? '2PWM + 1DIR'];
  if (driveMode === undefined) throw new RangeError('Esse modo exige outra ligação. Use 2PWM + 1DIR ou 1PWM + 1DIR na BTS7960 com D8 comum.');
  if (s.hbridgeCfg !== undefined && s.hbridgeCfg !== 'BTS7960') throw new RangeError('A ponte H deste projeto é a BTS7960.');
  if (s.useIndexCfg) throw new RangeError('O sinal Z não está conectado no esquema confirmado. Desmarque Índice Z.');
  const pwm = Number(String(s.pwmFreqCfg ?? '16KHz').replace(/khz/i, '').trim()) * 1000;
  const regs = [
    number(s.cprCfg, 4000, 4, 32000, 'CPR'),
    number(s.steeringAngleCfg, 540, 30, 1080, 'Ângulo'),
    s.invertSteeringCfg ? 1 : 0,
    number(pwm, 16000, 4000, 20000, 'Frequência PWM'), driveMode, 0,
    (s.enableAccelCfg !== false ? 1 : 0) | (s.enableBrakeCfg !== false ? 2 : 0) |
    (s.enableClutchCfg ? 4 : 0) | (s.enableHandbrakeCfg ? 8 : 0),
  ];
  for (const pedal of ['accel', 'brake', 'clutch', 'handbrake']) {
    const label = { accel: 'Acelerador', brake: 'Freio', clutch: 'Embreagem', handbrake: 'Freio de mão' }[pedal];
    const calibration = profile.pedalCalibration?.[pedal] ?? { min: 0, max: 100 };
    const min = Number(calibration.min ?? 0);
    const max = Number(calibration.max ?? 100);
    number(min, 0, 0, 100, `${label} mínimo`);
    number(max, 100, 0, 100, `${label} máximo`);
    const rest = Math.round(min * 1023 / 100), pressed = Math.round(max * 1023 / 100);
    if (rest === pressed) throw new RangeError(`${label}: capture leituras diferentes com o pedal solto e pressionado.`);
    const bottom = number(s[pedal + 'DzBotCfg'], 0, 0, 99, label + ' zona inicial');
    const top = number(s[pedal + 'DzTopCfg'], 0, 0, 99, label + ' zona final');
    const span = pressed - rest;
    const start = rest + Math.round(span * bottom / 100);
    const end = pressed - Math.round(span * top / 100);
    if (bottom + top >= 100 || start === end) throw new RangeError(label + ': as zonas mortas eliminam o curso útil.');
    regs.push(start, end);
  }
  let previous = 0;
  for (let percent = 10; percent <= 100; percent += 10) {
    const value = number(s[`brakeLin${percent}Cfg`], Math.round(percent * 1023 / 100), previous, 1023, `Linearidade ${percent}%`);
    regs.push(value); previous = value;
  }
  // 0 = sequencial, 1 = H-Shifter (7 + R), 2 = G27/G29 (6 + R na posição da 6ª, firmware 0.2.1).
  regs.push(s.enableShifterCfg === false ? -1 : number(s.shifterModeCfg, 1, 0, 2, 'Modo do câmbio'));
  for (const [key, fallback, label] of [['yLowCfg', 256, 'Y inferior'], ['yHighCfg', 768, 'Y superior'],
    ['xLowCfg', 256, 'X inferior'], ['xMidCfg', 512, 'X central'], ['xHighCfg', 768, 'X superior']]) {
    regs.push(number(s[key], fallback, 0, 1023, label));
  }
  if (regs[26] >= regs[27] || regs[28] >= regs[29] || regs[29] >= regs[30]) {
    throw new RangeError('Ajuste os limites: Y inferior < Y superior e X inferior < X central < X superior.');
  }
  ['1', '2', '3', '4', '5', '6', '7', 'R'].forEach((gear, i) => {
    regs.push(number(s[`gear${gear}XCfg`], 128 + Math.floor(i / 2) * 256, 0, 1023, `Marcha ${gear} X`));
    regs.push(number(s[`gear${gear}YCfg`], i % 2 ? 768 : 256, 0, 1023, `Marcha ${gear} Y`));
  });
  for (const [key, fallback, label] of [
    ['hardLockCfg', 50, 'Batente rígido'], ['softLockCfg', 50, 'Batente suave'],
    ['minforceCfg', 0, 'Força mínima'], ['maxForceCfg', 100, 'Força máxima'],
    ['gainConstantCfg', 100, 'Força constante'], ['gainSpringCfg', 100, 'Força de mola'], ['gainSineCfg', 100, 'Força senoidal'],
    ['gainDamperCfg', 100, 'Amortecimento'], ['gainFrictionCfg', 100, 'Força de atrito'], ['gainInertiaCfg', 100, 'Força de inércia'],
    ['damperFilterCfg', 20, 'Filtro de amortecimento'], ['frictionFilterCfg', 20, 'Filtro de atrito'], ['inertiaFilterCfg', 20, 'Filtro de inércia'],
  ]) regs.push(number(s[key], fallback, 0, 100, label));
  if (regs[49] > regs[50]) throw new RangeError('Força mínima precisa ser menor ou igual à força máxima.');
  const effect = ['Off', 'Spring', 'Damper', 'Friction'].indexOf(s.effectTypeCfg ?? 'Off');
  if (effect < 0) throw new RangeError('Efeito fora do jogo inválido.');
  regs.push(effect, number(s.desktopEffectForceCfg, 0, 0, 100, 'Força fora do jogo'));
  // Preserve old register offsets. No secondary scales on 0.2.9.
  regs.push(50, 50, 50);
  const extra = [];
  const neutral = [];
  for (const pedal of ['accel', 'clutch']) {
    let last = 0;
    for (let percent = 10; percent <= 100; percent += 10) {
      const linear = Math.round(percent * 1023 / 100);
      last = number(s[pedal + 'Point' + percent], linear, last, 1023, 'Curva de ' + pedal);
      extra.push(last); neutral.push(linear);
    }
  }
  // Square and triangle at unity, constant force unfiltered.
  extra.push(100, 100, 0);
  neutral.push(100, 100, 0);
  const map = s.buttonMap ?? Array.from({length:16}, (_, i) => i + 1);
  if (!Array.isArray(map) || map.length !== 16 || new Set(map).size !== 16 ||
      !map.every(n => Number.isInteger(n) && n >= 1 && n <= 16)) throw new RangeError('Mapa de botões inválido.');
  map.forEach((n, i) => { extra.push(n - 1); neutral.push(i); });
  if (registerCount === LEGACY_COUNT && extra.some((v, i) => v !== neutral[i]))
    throw new Error('Estes ajustes de pedal, força ou botões requerem o firmware 0.2.5.');
  if (registerCount === REGISTER_COUNT) regs.push(...extra);
  if (regs.length !== registerCount) throw new Error('Versão do protocolo inconsistente.');
  return regs;
}

// Same CRC-16 as Config.h over the signed 16-bit registers in AVR byte order.
function profileCrc(regs) {
  let crc = 0xffff;
  for (const word of regs) {
    for (const byte of [word & 255, (word >> 8) & 255]) {
      crc ^= byte;
      for (let bit = 0; bit < 8; ++bit) crc = (crc >>> 1) ^ ((crc & 1) ? 0xa001 : 0);
    }
  }
  return crc;
}

function profileFrames(profile, registerCount) {
  const regs = encodeProfile(profile, registerCount);
  const frames = ['BEGIN'];
  for (let offset = 0; offset < regs.length; offset += 6) {
    frames.push(`SET ${offset} ${regs.slice(offset, offset + 6).join(' ')}`);
  }
  frames.push('COMMIT');
  return frames;
}
const protocolErrors = {
  PROTOCOL: 'A versão de comunicação não é compatível.',
  HELLO_REQUIRED: 'Reconecte o Arduino antes de enviar os ajustes.',
  SAVING: 'O Arduino está gravando. Aguarde a conclusão.',
  ORDER: 'Os ajustes chegaram fora de ordem. Envie o perfil novamente.',
  VALUE: 'O Arduino recebeu um valor inválido.', EMPTY: 'O Arduino recebeu uma configuração vazia.',
  CONFIG: 'Confira os limites e as opções do perfil antes de salvar.',
  COMMAND_OR_CENTER_REQUIRED: 'Centralize o volante antes de ativar a força.',
  LINE_TOO_LONG: 'A mensagem de configuração ultrapassou o tamanho permitido.',
};
function deviceErrorMessage(error, { operation = error?.operation || 'open' } = {}) {
  const message = String(error?.message || error || 'Não foi possível comunicar com o Arduino.');
  if (/access.*denied|permission denied|resource busy|cannot lock/i.test(message)) return operation === 'open'
    ? 'O Windows recusou a abertura da porta USB. Ela pode estar ocupada ou se recuperando de uma desconexão. Tentando novamente automaticamente.'
    : 'A comunicação USB foi interrompida pelo Windows. Tentando reconectar automaticamente.';
  if (/file not found|cannot find|no such file|port is not open|invalid handle/i.test(message)) return 'A porta USB ficou indisponível. A reconexão será tentada automaticamente quando ela retornar.';
  return message;
}
module.exports = { PROTOCOL, DEVICE, REGISTER_COUNT, LEGACY_COUNT, encodeProfile, profileCrc, profileFrames, protocolErrors, deviceErrorMessage };
