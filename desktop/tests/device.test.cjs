const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { DeviceLink } = require('../device-link.cjs');
const { encodeProfile, profileFrames, REGISTER_COUNT } = require('../device-protocol.cjs');

function interfaceProfile() {
  const source = fs.readFileSync(path.join(__dirname, '../../malth-control/app.js'), 'utf8');
  const context = {};
  vm.runInNewContext(source.slice(0, source.indexOf('  const effectOptions')) + 'globalThis.values = {settings: defaults, pedalCalibration: calibrationDefaults()};})();', context);
  return JSON.parse(JSON.stringify(context.values));
}
class SerialDouble extends EventEmitter {
  constructor() { super(); this.isOpen = true; this.frames = []; this.registers = []; this.committed = null; }
  write(text, callback) {
    const frame = text.trim(); this.frames.push(frame);
    const [cmd, ...args] = frame.split(' ');
    if (cmd === 'BEGIN') this.registers = [];
    if (cmd === 'SET') { assert.equal(Number(args.shift()), this.registers.length); this.registers.push(...args.map(Number)); }
    if (cmd === 'COMMIT') this.committed = [...this.registers];
    const message = cmd === 'HELLO' ? { type: 'hello', device: 'MalthPro', protocol: 2, registers: 65, firmware: '0.1.0' } : { type: 'ack', cmd };
    const data = `${JSON.stringify(message)}\n`;
    setImmediate(() => { callback?.(); this.emit('data', Buffer.from(data.slice(0, 7))); this.emit('data', Buffer.from(data.slice(7))); });
  }
  close(callback) { this.isOpen = false; this.emit('close'); callback?.(); }
}
test('o perfil real da interface cabe nas linhas do AVR', () => {
  const profile = interfaceProfile();
  assert.equal(encodeProfile(profile).length, REGISTER_COUNT);
  assert(profileFrames(profile).every((line) => Buffer.byteLength(line) < 79));
  profile.pedalCalibration.accel = { min: 25.25, max: 78.75 };
  assert.deepEqual(encodeProfile(profile).slice(7, 9), [258, 806]);
});
test('zonas recortam o curso nos dois sentidos e perfis antigos mantêm a curva do freio', () => {
  const p = interfaceProfile();
  Object.assign(p.settings, {accelDzBotCfg: 10, accelDzTopCfg: 20, brakeDzBotCfg: 10, brakeDzTopCfg: 20});
  p.pedalCalibration.brake = {min:100,max:0};
  const legacy = encodeProfile(p,65), current = encodeProfile(p);
  assert.deepEqual(current.slice(7,11), [102,818,921,205]);
  assert.deepEqual(current.slice(0,65), legacy);
  p.settings.accelPoint50 = 411;
  assert.throws(()=>encodeProfile(p,65),/0.2.5/);
  assert.equal(encodeProfile(p)[69],411);
  p.settings.buttonMap[0]=2;
  assert.throws(()=>encodeProfile(p),/Mapa/);
});
test('limites invalidos e modos fora da pinagem sao rejeitados antes de enviar', () => {
  for (const setting of [{ steeringAngleCfg: 29 }, { steeringAngleCfg: 1081 }, { pwmFreqCfg: '32KHz' },
    { driveModeCfg: '2PWM + 2DIR' }, { useIndexCfg: true }, { yLowCfg: 900 }, { minforceCfg: 99, maxForceCfg: 10 },
    { brakeLin50Cfg: 0 }]) {
    const profile = interfaceProfile(); Object.assign(profile.settings, setting);
    assert.throws(() => encodeProfile(profile));
  }
  const profile = interfaceProfile();
  profile.settings.steeringAngleCfg = 30; profile.settings.pwmFreqCfg = '4KHz'; assert.equal(encodeProfile(profile)[3], 4000);
  profile.settings.steeringAngleCfg = 1080; profile.settings.pwmFreqCfg = '20KHz'; assert.equal(encodeProfile(profile)[1], 1080);
});
test('handshake, ACKs fragmentados, perfil atomico e gravacao confirmada', async () => {
  const serial = new SerialDouble(), link = new DeviceLink(serial);
  try {
    await link.handshake();
    assert.equal(link.connected, true);
    const profile = interfaceProfile();
    const result = await link.sendProfile(profile, true);
    assert.deepEqual(serial.committed, encodeProfile(profile, 65));
    assert.deepEqual(serial.frames.slice(-2), ['COMMIT', 'SAVE']);
    assert.equal(result.persisted, true);
  } finally { link.close(); }
});
test('handshake aceita HELLO de 104 registradores em três relatórios HID', async () => {
  const serial = new SerialDouble();
  serial.write = (frame, callback) => {
    assert.equal(frame, 'HELLO 2\n');
    const hello = '{"type":"hello","device":"MalthPro","protocol":2,"firmware":"0.2.6","registers":104,"btsPwmDir":1,"ffbAuto":1,"g27":1,"sOff":1}\n';
    assert.equal(hello.length, 128);
    setImmediate(() => {
      callback();
      for (let offset = 0; offset < hello.length; offset += 62) {
        serial.emit('data', Buffer.from(hello.slice(offset, offset + 62)));
      }
    });
  };
  const link = new DeviceLink(serial);
  try {
    assert.equal((await link.handshake()).firmware, '0.2.6');
    assert.equal(link.registerCount, 104);
    assert.equal(link.ffbAuto, true);
  } finally { link.close(); }
});
test('comandos concorrentes sao enviados em ordem, sem misturar ACKs', async () => {
  const serial = new SerialDouble(), link = new DeviceLink(serial);
  try {
    await link.handshake();
    await Promise.all([link.sendProfile(interfaceProfile()), link.command('CENTER'), link.command('ARM')]);
    assert.deepEqual(serial.frames.slice(-3), ['COMMIT', 'CENTER', 'ARM']);
  } finally { link.close(); }
});
test('porta sem resposta expira e desconecta em vez de congelar a operacao', async () => {
  const serial = new SerialDouble(); serial.write = (_data, cb) => cb?.();
  const link = new DeviceLink(serial);
  await assert.rejects(link.exchange('PING', () => false, 20), /não confirmou/);
  assert.equal(link.closed, true); assert.equal(serial.isOpen, false);
});
test('perda de USB cancela o comando que aguarda confirmacao', async () => {
  const serial = new SerialDouble(); serial.write = (_data, cb) => cb?.();
  const link = new DeviceLink(serial);
  const pending = link.command('CENTER');
  setImmediate(() => serial.close());
  await assert.rejects(pending, /desconectado/);
});

test('reinício da sessão cancela o comando pendente, inclusive PING do heartbeat', async () => {
  const serial = new SerialDouble(); serial.write = (_data, cb) => cb?.();
  const link = new DeviceLink(serial);
  const pending = link.command('PING');
  setImmediate(() => serial.emit('data', Buffer.from('{"type":"error","code":"HELLO_REQUIRED"}\n')));
  await assert.rejects(pending, { code: 'HELLO_REQUIRED' });
  assert.equal(link.closed, true); assert.equal(serial.isOpen, false);
});

test('erro antes de terminar abertura também libera a porta que abre tardiamente', () => {
  const serial = new SerialDouble(); serial.isOpen = false;
  const link = new DeviceLink(serial);
  serial.emit('error', Error('USB disconnected during open'));
  serial.isOpen = true; serial.emit('open');
  assert.equal(link.closed, true); assert.equal(serial.isOpen, false);
  assert.deepEqual(serial.frames, []);
});

test('CHECK confere o perfil e impede SAVE se o CRC do Leonardo divergir', async () => {
  const {profileCrc} = require('../device-protocol.cjs');
  const profile = interfaceProfile();
  const link = new DeviceLink(new SerialDouble());
  link.canCheck = true;
  link.registerCount = REGISTER_COUNT;
  link.btsPwmDir = link.shifterOff = true;
  let crc = profileCrc(encodeProfile(profile));
  const commands = [];
  link.exchange = async frame => {
    commands.push(frame);
    return { type:'ack', cmd:frame.split(' ')[0], crc };
  };
  assert.equal(await link.checkProfile(profile), true);
  assert.deepEqual(commands, ['CHECK']);
  await link.sendProfile(profile, true);
  assert.deepEqual(commands.slice(-3), ['COMMIT', 'CHECK', 'SAVE']);
  crc ^= 1;
  commands.length = 0;
  assert.equal(await link.checkProfile(profile), false);
  await assert.rejects(link.sendProfile(profile, true), /diverge/);
  assert(!commands.includes('SAVE'));
});
