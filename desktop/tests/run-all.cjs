// npm test: Node, telas no Electron e firmware no emulador AVR. Nada aqui acessa o volante.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');
const firmware = path.resolve(__dirname, '../../firmware'), avr = path.join(firmware, 'tests/run-avr-math.cjs');
const electron = process.env.ELECTRON_EXE || require('electron');
const files = fs.readdirSync(__dirname);
const steps = [['node', process.execPath, ['--test', ...files.filter(f => f.endsWith('.test.cjs')).map(f => path.join(__dirname, f))]]];
for (const f of ['ui-smoke.cjs', 'layout-smoke.cjs', ...files.filter(f => f.endsWith('-ui.cjs'))]) steps.push([f, electron, [path.join(__dirname, f)]]);
if (fs.existsSync(path.join(firmware, 'tooling/emulator'))) {
  for (const mode of [[], ['--pwm'], ['--effects'], ['--commutation'], ['--session']]) steps.push([`avr ${mode[0] || '--math'}`, process.execPath, [avr, ...mode]]);
  steps.push(['hex', process.execPath, [path.join(firmware, 'tests/check-hex.cjs')]]);
  if (fs.existsSync(path.join(firmware, 'build/leonardo/MalthProLeonardo.ino.elf')))
    steps.push(['reinicio', process.execPath, [path.join(firmware, 'tests/restart-image.cjs')]]);
} else console.log('PULADO: testes AVR (firmware/tooling ausente; execute build-firmware.ps1).');
let failed = 0;
for (const [name, command, args] of steps) {
  const r = spawnSync(command, args, { encoding: 'utf8', timeout: 180000 });
  const ok = r.status === 0;
  console.log(`${ok ? 'ok    ' : 'FALHOU'} ${name}`);
  if (!ok) { ++failed; console.log(r.stdout, r.stderr, r.error || ''); }
}
console.log(`${steps.length - failed} de ${steps.length} etapas passaram.`);
process.exitCode = failed ? 1 : 0;
