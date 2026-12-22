// Imagem REAL (HEX/ELF compilado) no emulador: trava o programa, espera o watchdog e
// confere que a placa volta sem forca, com a causa registrada. USB fisico nao e simulado.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { CPU, avrInstruction, AVREEPROM, EEPROMMemoryBackend, AVRWatchdog, watchdogConfig, AVRClock, clockConfig,
  AVRTimer, timer0Config, timer1Config } = require('../tooling/emulator/package/dist/cjs/index.js');
const root = path.resolve(__dirname, '..'), elf = path.join(root, 'build/leonardo/MalthProLeonardo.ino.elf');
const bin = path.join(root, 'tooling/data/packages/arduino/tools/avr-gcc/7.3.0-atmel3.6.1-arduino7/bin');
const tool = name => { const file = path.join(bin, name + (process.platform === 'win32' ? '.exe' : '')); return fs.existsSync(file) ? file : name; };
const symbols = execFileSync(tool('avr-nm'), ['-C', elf], { encoding: 'utf8' });
const at = name => { const m = symbols.match(new RegExp(`^([\\da-f]+)\\s+\\w\\s+${name}$`, 'm')); assert(m, name); return parseInt(m[1], 16) - 0x800000; };
const version = fs.readFileSync(path.join(root, 'Leonardo/MalthProLeonardo/Version.h'), 'utf8').match(/VERSION "([\d.]+)"/)[1];
const program = new Uint16Array(16384), bytes = new Uint8Array(program.buffer);
for (const line of fs.readFileSync(path.join(root, `releases/Malth Pro-v${version}.hex`), 'utf8').trim().split(/\r?\n/)) {
  const data = Buffer.from(line.slice(1), 'hex'); if (data[3] === 0) bytes.set(data.subarray(4, 4 + data[0]), data.readUInt16BE(1));
}
const cpu = new CPU(program, 2560);
new AVREEPROM(cpu, new EEPROMMemoryBackend(1024));
new AVRWatchdog(cpu, { ...watchdogConfig, watchdogInterrupt: 0x18 }, new AVRClock(cpu, 16e6, clockConfig));
let resets = 0, resetAt = -1e9; const reset = cpu.reset.bind(cpu);
cpu.reset = () => { const ram = cpu.data.slice(0x100); reset(); cpu.data.set(ram, 0x100);
  if (cpu.cycles - resetAt > 1000) ++resets; resetAt = cpu.cycles; }; // a RAM sobrevive; o avr8js duplica o evento de reset
cpu.readHooks[0x49] = () => 1; // PLL do USB travado
cpu.writeHooks[0x7a] = value => { cpu.data[0x7a] = value & ~0x40; return true; }; // conversao ADC imediata
// Vetores do ATmega32U4 (os padroes do emulador sao do 328P).
new AVRTimer(cpu, { ...timer0Config, compAInterrupt: 0x2a, compBInterrupt: 0x2c, ovfInterrupt: 0x2e });
new AVRTimer(cpu, { ...timer1Config, captureInterrupt: 0x3e, compAInterrupt: 0x40, compBInterrupt: 0x42, compCInterrupt: 0x44, ovfInterrupt: 0x46,
  TIFR: 0x38, OCRA: 0x98, OCRB: 0x9a, OCRC: 0x9c, ICR: 0x96, TCNT: 0x94, TCCRA: 0x90, TCCRB: 0x91, TCCRC: 0x92, TIMSK: 0x71 });
const run = ms => { const end = cpu.cycles + ms * 16000; while (cpu.cycles < end) { avrInstruction(cpu); cpu.tick(); } };
const word = address => cpu.data[address] | cpu.data[address + 1] << 8;
run(1500);
assert.equal(cpu.data[at('centered')], 1); assert.equal(cpu.data[at('bootCause')], 0); assert.equal(resets, 0);
let margin = 0; const heap = word(at('__brkval')); while (cpu.data[heap + margin] === 0xC5) ++margin;
console.log(`RAM: estatica+heap ate 0x${heap.toString(16)}; livre ${2816 - heap} bytes; folga nao tocada ${margin} bytes (sem USB nem jogo).`);
// Trava o laco principal (as interrupcoes continuam) ate o watchdog agir.
const pc = cpu.pc, saved = program[pc]; program[pc] = 0xCFFF; // rjmp .-2
for (let i = 0; i < 1200 && !resets; ++i) run(1);
program[pc] = saved; assert.equal(resets, 1, 'o watchdog nao reiniciou a placa');
run(1000);
assert.equal(cpu.data[at('bootCause')], 1); assert.equal(cpu.data[at('bootRestarts')], 1); assert.equal(cpu.data[at('centered')], 0);
console.log('Travamento: watchdog reiniciou, causa registrada, forca bloqueada ate centralizar.');
