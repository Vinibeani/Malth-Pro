const {test}=require('node:test'),assert=require('node:assert/strict');
const {gears,calibrate,step}=require('../../malth-control/shifter-math.js');const {encodeProfile}=require('../device-protocol.cjs');
function fixture(mirror=false){const s={};gears.forEach((g,i)=>{s[`gear${g}XCfg`]=mirror?700-Math.floor(i/2)*70:400+Math.floor(i/2)*70;s[`gear${g}YCfg`]=i%2?550:450;});return s;}
test('calibração estreita ajusta as zonas e envia limites/pontos ao firmware',()=>{const s=fixture(),c=calibrate(s);assert.deepEqual(c,{xLowCfg:435,xMidCfg:505,xHighCfg:575,yLowCfg:483,yHighCfg:517,xMinCfg:400,xMaxCfg:610,yMinCfg:450,yMaxCfg:550});const p=encodeProfile({settings:{...s,...c}});assert.deepEqual(p.slice(26,31),[483,517,435,505,575]);assert.deepEqual(p.slice(31,35),[400,450,400,550]);});
test('colunas invertidas conservam marchas e ordenam as linhas X',()=>{const c=calibrate(fixture(true));assert.deepEqual([c.xLowCfg,c.xMidCfg,c.xHighCfg],[525,595,665]);});
test('capturas repetidas e fileiras sobrepostas são recusadas',()=>{const s=fixture();s.gear3XCfg=s.gear4XCfg=400;assert.throws(()=>calibrate(s),/colunas/);const t=fixture();t.gear1YCfg=t.gear2YCfg=500;assert.throws(()=>calibrate(t),/fileiras/);});
test('prévia sequencial permite R N 1 e preserva os extremos',()=>{assert.deepEqual([step(0,2),step(8,2),step(8,1),step(0,1),step(1,2),step(7,1),step(3,0)],[8,8,0,1,0,7,3]);});
const {g27Gears,calibrateG27}=require('../../malth-control/shifter-math.js');const {encodeProfile:enc}=require('../device-protocol.cjs');
function g27Fixture(){const s={};g27Gears.forEach((g,i)=>{s[`gear${g}XCfg`]=200+Math.floor(i/2)*300;s[`gear${g}YCfg`]=i%2?850:150;});return s;}
test('G27/G29: seis marchas em três colunas; X superior no fim do curso; R sem captura própria',()=>{const c=calibrateG27(g27Fixture());assert.deepEqual([c.xLowCfg,c.xMidCfg,c.xHighCfg],[350,650,1023]);assert.equal(c.yLowCfg,383);assert.equal(c.yHighCfg,617);assert.deepEqual(g27Gears,['1','2','3','4','5','6']);});
test('G27/G29: colunas sobrepostas, fileiras sobrepostas são recusadas; X=1023 continua na coluna 5/6',()=>{const s=g27Fixture();s.gear3XCfg=s.gear4XCfg=200;assert.throws(()=>calibrateG27(s),/colunas/);const t=g27Fixture();t.gear1YCfg=t.gear2YCfg=500;assert.throws(()=>calibrateG27(t),/fileiras/);const u=g27Fixture();u.gear5XCfg=u.gear6XCfg=1023;assert(calibrateG27(u).xMidCfg<1023);});
test('protocolo aceita modo 2 (G27/G29) e recusa modo 3',()=>{const p=enc({settings:{shifterModeCfg:2}});assert(p.includes(2));assert.throws(()=>enc({settings:{shifterModeCfg:3}}),/câmbio/i);});

test('faixa curta usa todas as colunas HID mesmo com sensor invertido', () => {
  const { fitAxis, axisPercent, validAxisRange } = require('../../malth-control/shifter-math.js');
  assert.equal(validAxisRange({ min: 500, max: 503 }), false);
  assert.equal(validAxisRange({ min: 505, max: 500 }), true);
  assert.equal(axisPercent(507, 505, 500), 0);
  assert.equal(axisPercent(498, 505, 500), 100);
  for (const isG27 of [false, true]) {
    for (const reverse of [false, true]) {
      for (let span = 4; span <= 24; span++) {
        const range = reverse ? { min: 500 + span, max: 500 } : { min: 500, max: 500 + span };
        const settings = { shifterModeCfg: isG27 ? 2 : 1, ...fitAxis('x', range, isG27), ...fitAxis('y', range, isG27) };
        const regs = enc({ settings });
        const columns = (isG27 ? g27Gears : gears).map((_, i) => {
          const x = regs[31 + i * 2], y = regs[32 + i * 2];
          assert(i % 2 === Number(range.min > range.max) ? y >= regs[27] : y <= regs[26]);
          return regs.slice(28, 31).filter(limit => x > limit).length;
        });
        assert.deepEqual(columns, (isG27 ? [0,0,1,1,2,2] : [0,0,1,1,2,2,3,3]).map((column, _, list) => reverse ? list.at(-1) - column : column));
      }
    }
  }
});
test('G27 permite registrar posições distintas com X de 5 e Y de 12 contagens', () => {
  const settings = { shifterAxisRangesCfg: {x: {min: 505, max: 500}, y: {min: 537, max: 525}} };
  g27Gears.forEach((gear, index) => {
    settings[`gear${gear}XCfg`] = [505, 504, 500][Math.floor(index / 2)];
    settings[`gear${gear}YCfg`] = index % 2 ? 537 : 525;
  });
  const result = calibrateG27(settings);
  assert.deepEqual([result.xLowCfg,result.xMidCfg,result.yLowCfg,result.yHighCfg], [502,504,529,533]);
});
