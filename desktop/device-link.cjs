const { PROTOCOL, DEVICE, REGISTER_COUNT, LEGACY_COUNT, encodeProfile, profileCrc, profileFrames, protocolErrors, deviceErrorMessage } = require('./device-protocol.cjs');

class DeviceLink {
  constructor(port, onMessage = () => {}, onLost = () => {}) {
    this.port = port; this.onMessage = onMessage; this.onLost = onLost;
    this.buffer = ''; this.queue = Promise.resolve(); this.jobs = 0; this.pending = null;
    this.connected = false; this.closed = false;
    port.on('data', (chunk) => this.receive(chunk));
    port.on('error', (error) => this.fail(error));
    port.on('close', (error) => this.fail(error || new Error('Arduino desconectado.')));
    // Uma falha durante a abertura nao pode deixar uma COM aberta tardiamente.
    port.on('open', () => { if (this.closed && port.isOpen) port.close(() => {}); });
  }
  receive(chunk) {
    if (this.closed) return;
    this.buffer += chunk.toString('utf8');
    if (this.buffer.length > 4096) return this.fail(new Error('Resposta do Arduino excedeu o limite.'));
    let newline;
    while ((newline = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (!line) continue;
      let message;
      try { message = JSON.parse(line); } catch { continue; }
      if (message.type === 'error' && message.code === 'HELLO_REQUIRED') {
        const error = new Error('O Arduino perdeu a sessão de comunicação. Tentando reconectar automaticamente.');
        error.code = message.code;
        this.fail(error, 'session');
        return;
      }
      const waiting = this.pending;
      if (waiting && (message.type === 'error' || waiting.matches(message))) {
        this.pending = null; clearTimeout(waiting.timer);
        if (message.type === 'error') waiting.reject(new Error(protocolErrors[message.code] || 'O Arduino não conseguiu concluir a operação.'));
        else waiting.resolve(message);
      }
      this.onMessage(message);
    }
  }
  exchange(frame, matches, timeout = 2500) {
    if (this.closed || !this.port.isOpen) return Promise.reject(new Error('Arduino desconectado.'));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = null;
        const operation = { HELLO: 'a identificação', BEGIN: 'o início da configuração', SET: 'o envio dos ajustes',
          COMMIT: 'a aplicação do perfil', SAVE: 'a gravação', CENTER: 'a centralização',
          ARM: 'a ativação da força', DISARM: 'a desativação da força', PING: 'a conexão' }[frame.split(' ')[0]] || 'a operação';
        const error = new Error(`O Arduino não confirmou ${operation}.`);
        error.code = 'ACK_TIMEOUT';
        error.command = frame.split(' ')[0];
        reject(error); this.fail(error, 'timeout');
      }, timeout);
      this.pending = { resolve, reject, matches, timer };
      this.port.write(`${frame}\n`, (error) => {
        if (error) this.fail(error, 'write');
      });
    });
  }
  enqueue(work) {
    if (this.jobs >= 8) return Promise.reject(new Error('Aguarde a operação atual do Arduino terminar.'));
    ++this.jobs;
    const result = this.queue.then(() => {
      if (this.closed) throw new Error('Arduino desconectado.');
      return work();
    });
    this.queue = result.catch(() => {}).finally(() => { --this.jobs; });
    return result;
  }
  command(command) {
    return this.enqueue(() => this.exchange(command, (m) => m.type === 'ack' && m.cmd === command.split(' ')[0]));
  }
  async handshake() {
    const hello = await this.enqueue(() => this.exchange(`HELLO ${PROTOCOL}`, (m) => m.type === 'hello'));
    if (hello.device !== DEVICE || hello.protocol !== PROTOCOL || ![LEGACY_COUNT, REGISTER_COUNT].includes(hello.registers)) {
      this.fail(new Error('A porta selecionada não contém um programa Malth Pro compatível.'));
      throw new Error('O Arduino precisa ter o programa Malth Pro 0.1.0 ou compatível.');
    }
    this.canCheck = hello.check === 1;
    this.connected = true;
    this.registerCount = hello.registers;
    this.port.authenticated = true;
    this.btsPwmDir = hello.btsPwmDir === 1;
    // Firmware 0.2.1+: modo de câmbio G27/G29 (SHIFTER_MODE 2, botão da ré em D2).
    this.g27 = hello.g27 === 1;
    this.shifterOff = hello.sOff === 1;
    this.firmware = typeof hello.firmware === 'string' ? hello.firmware : null;
    // Firmware 0.2.0+: FFB independente do aplicativo (sem DISARM ao fechar, centro mantido na placa).
    this.ffbAuto = hello.ffbAuto === 1;
    this.port.ffbAuto = this.ffbAuto;
    this.heartbeat = setInterval(() => {
      if (this.connected && this.jobs === 0) this.command('PING').catch(() => {});
    }, 500);
    return hello;
  }
  async checkProfile(profile) {
    if (!this.canCheck) return null;
    const expected = profileCrc(encodeProfile(profile, this.registerCount));
    const reply = await this.command('CHECK');
    return reply.crc === expected;
  }
  sendProfile(profile, persist = false) {
    const expected = this.canCheck ? profileCrc(encodeProfile(profile, this.registerCount)) : null;
    const frames = profileFrames(profile, this.registerCount); // Validar tudo antes de interromper o motor.
    if (profile.settings.driveModeCfg === '1PWM + 1DIR' && !this.btsPwmDir) {
      throw new Error('Atualize o Arduino com Malth Pro-v0.1.2.hex para usar 1PWM + 1DIR.');
    }
    if (profile.settings.enableShifterCfg === false && !this.shifterOff) {
      throw new Error('Desabilitar o câmbio requer o firmware Malth Pro-v0.2.3.hex. O perfil não foi aplicado.');
    }
    if (profile.settings.enableShifterCfg !== false && Number(profile.settings.shifterModeCfg) === 2 && !this.g27) {
      throw new Error('O câmbio G27/G29 requer o firmware Malth Pro-v0.2.1.hex no Arduino.');
    }
    return this.enqueue(async () => {
      let commit;
      for (const frame of frames) {
        const command = frame.split(' ')[0];
        const ack = await this.exchange(frame, (m) => m.type === 'ack' && m.cmd === command);
        if (command === 'COMMIT') commit = ack;
      }
      if (expected !== null) {
        const check = await this.exchange('CHECK', m => m.type === 'ack' && m.cmd === 'CHECK');
        if (check.crc !== expected) throw new Error('O perfil na placa diverge do enviado. Gravação cancelada.');
      }
      if (persist) await this.exchange('SAVE', (m) => m.type === 'ack' && m.cmd === 'SAVE');
      const result = { sent: true, applied: true, persisted: persist };
      if (commit && commit.centered !== undefined) {
        result.firmwareCentered = commit.centered === 1;
        // 2 (firmware 0.3.0+): a placa reiniciou em uso e o centro precisa ser confirmado.
        result.centerLost = commit.centered === 2;
      }
      return result;
    });
  }
  fail(error, operation = this.connected ? 'io' : 'open') {
    if (this.closed) return;
    const original = error;
    error = new Error(deviceErrorMessage(original, { operation }), { cause: original });
    error.operation = operation;
    error.code = original.code;
    error.command = original.command;
    this.closed = true; this.connected = false; clearInterval(this.heartbeat);
    if (this.pending) { clearTimeout(this.pending.timer); this.pending.reject(error); this.pending = null; }
    if (this.port.isOpen) this.port.close(() => {});
    this.onLost(error);
  }
  close() { this.fail(new Error('Conexão encerrada.')); }
}
module.exports = { DeviceLink };
