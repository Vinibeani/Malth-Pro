const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { DeviceLink } = require('../device-link.cjs');
const { MotorSession } = require('../motor-session.cjs');
const { encodeProfile } = require('../device-protocol.cjs');

test('câmbio desligado preserva modo e calibração no perfil e envia -1', () => {
  for (const mode of [0, 1, 2]) {
    const profile = { settings: { shifterModeCfg: mode, enableShifterCfg: false, gear6XCfg: 853 } };
    const before = JSON.stringify(profile);
    assert.equal(encodeProfile(profile)[25], -1);
    assert.equal(JSON.stringify(profile), before);
    profile.settings.enableShifterCfg = true;
    assert.equal(encodeProfile(profile)[25], mode);
  }
  assert.equal(encodeProfile({settings:{}})[25], 1);
});

test('firmware anuncia versão e capacidade; antigo recusa desligamento antes de BEGIN', async () => {
  for (const enabled of [false, true]) {
    const h = harness({firmware:'0.2.3', sOff: enabled ? 1 : 0, ffbAuto:1}, 1);
    const port = new h.HidPort({path:'settings'}), link = new DeviceLink(port);
    try {
      await new Promise((resolve, reject) => port.open(e => e ? reject(e) : resolve()));
      await link.handshake();
      assert.equal(link.firmware, '0.2.3');
      const before = h.commands.length;
      const apply = () => link.sendProfile({settings:{enableShifterCfg:false, shifterModeCfg:2}});
      if (enabled) { await apply(); assert(h.commands.includes('COMMIT')); }
      else { assert.throws(apply, /0.2.3/); assert.equal(h.commands.length, before); }
    } finally { link.close(); }
  }
});

function harness(hello = {}, commitCentered) {
  const output = [], commands = []; let closed = false;
  const device = {
    async sendFeatureReport(packet) {
      assert.equal(packet.length,64); assert.equal(packet[0],0x40);
      const line=Buffer.from(packet.slice(2,2+packet[1])).toString().trim(); commands.push(line);
      const cmd=line.split(' ')[0];
      const message=cmd==='HELLO'?{type:'hello',device:'MalthPro',protocol:2,registers:65,firmware:'0.1.5',btsPwmDir:1,...hello}:
        cmd==='COMMIT'&&commitCentered!==undefined?{type:'ack',cmd,centered:commitCentered}:{type:'ack',cmd};
      const bytes=Buffer.from(JSON.stringify(message)+'\n');
      for(let i=0;i<bytes.length;i+=62) output.push(bytes.subarray(i,i+62));
      return 64;
    },
    async getFeatureReport() { const p=Buffer.alloc(64); p[0]=0x40; const data=output.shift(); if(data){p[1]=data.length;data.copy(p,2);} return p; },
    async close(){closed=true;},
  };
  const HID={ devicesAsync:async()=>[
    {path:'game',vendorId:0x2341,productId:0x8036,usagePage:1,usage:4},
    {path:'settings',vendorId:0x2341,productId:0x8036,usagePage:0xff00,usage:1},
    {path:'bootloader',vendorId:0x2341,productId:0x0036,usagePage:0xff00,usage:1}],
    HIDAsync:{open:async()=>device} };
  const context={Buffer,setTimeout,clearTimeout,module:{exports:{}},require:n=>n==='node-hid'?HID:require(n)};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../hid-port.cjs'),'utf8'),context);
  return {...context.module.exports,device,commands,isClosed:()=>closed};
}
test('HID: seleciona somente coleção de configuração e remonta HELLO fragmentado',async()=>{
  const h=harness();const ports=await h.HidPort.list();assert.deepEqual(Array.from(ports,p=>p.path),['settings']);
  const port=new h.HidPort(ports[0]); const link=new DeviceLink(port);
  try{
    await new Promise((r,j)=>port.open(e=>e?j(e):r()));
    assert.equal((await link.handshake()).firmware,'0.1.5');
    const session=new MotorSession(link);
    assert.equal((await session.sendProfile({settings:{minforceCfg:0,maxForceCfg:100}})).forceEnabled,true);
    assert.deepEqual(h.commands.slice(-3),['COMMIT','CENTER','ARM']);
    await link.command('PING'); assert.equal(h.commands.at(-1),'PING');
    link.close(); await new Promise(r=>setTimeout(r,5));
    assert.equal(h.commands.at(-1),'DISARM'); assert(h.isClosed());
  }finally{link.close();}
});
test('HID: falha de polling cancela sessão; firmware não autenticado não recebe DISARM',async()=>{
  const h=harness(),port=new h.HidPort({path:'settings'}),link=new DeviceLink(port);
  await new Promise((r,j)=>port.open(e=>e?j(e):r()));
  h.device.getFeatureReport=async()=>{throw Error('HID transfer failed');};
  await new Promise(r=>setTimeout(r,20));
  assert(link.closed);assert(h.isClosed());assert.deepEqual(h.commands,[]);
});
test('FFB autônomo 0.2.0: conectar não recentraliza e fechar o app não envia DISARM',async()=>{
  const h=harness({firmware:'0.2.0',ffbAuto:1},1),port=new h.HidPort({path:'settings'}),link=new DeviceLink(port);
  try{
    await new Promise((r,j)=>port.open(e=>e?j(e):r()));
    await link.handshake(); assert.equal(link.ffbAuto,true);
    const session=new MotorSession(link);
    assert.equal((await session.sendProfile({settings:{minforceCfg:0,maxForceCfg:100}})).forceEnabled,false);
    assert.equal(h.commands.at(-1),'COMMIT'); assert(!h.commands.includes('CENTER')); assert(!h.commands.includes('ARM'));
    link.close(); await new Promise(r=>setTimeout(r,5));
    assert.equal(h.commands.at(-1),'COMMIT'); assert(!h.commands.includes('DISARM')); assert(h.isClosed());
  }finally{link.close();}
});
test('FFB autônomo 0.2.0: centraliza somente quando a placa perdeu o centro (CPR/INVERT)',async()=>{
  const h=harness({firmware:'0.2.0',ffbAuto:1},0),port=new h.HidPort({path:'settings'}),link=new DeviceLink(port);
  try{
    await new Promise((r,j)=>port.open(e=>e?j(e):r()));
    await link.handshake();
    const session=new MotorSession(link);
    await session.sendProfile({settings:{minforceCfg:0,maxForceCfg:100}});
    assert.deepEqual(h.commands.slice(-2),['COMMIT','CENTER']); assert(!h.commands.includes('ARM'));
  }finally{link.close();}
});
test('reinício em uso (0.3.0): o aplicativo não centraliza sozinho; Centralizar religa',async()=>{
  const h=harness({firmware:'0.3.0',ffbAuto:1},2),port=new h.HidPort({path:'settings'}),link=new DeviceLink(port);
  try{
    await new Promise((r,j)=>port.open(e=>e?j(e):r()));
    await link.handshake();
    const session=new MotorSession(link);
    await session.sendProfile({settings:{minforceCfg:0,maxForceCfg:100}});
    assert.equal(h.commands.at(-1),'COMMIT'); assert(!h.commands.includes('CENTER'));
    await session.command('CENTER'); assert.equal(h.commands.at(-1),'CENTER');
  }finally{link.close();}
});
test('diagnóstico: reinícios só existem no relatório versão 2',async()=>{
  for(const version of [1,2]){
    const h=harness(),port=new h.HidPort({path:'settings'});
    port.isOpen=port.authenticated=true;
    const p=Buffer.alloc(64);p[0]=0x41;p[1]=version;p[30]=90;p[31]=1;p[33]=3;
    port.device={getFeatureReport:async()=>p};
    const d=await port.readDiagnostics();
    assert.deepEqual([d.stackMargin,d.restartCause,d.restarts],version===2?[90,1,3]:[undefined,undefined,undefined]);
  }
});
test('versões: pacote, interface e firmware contam a mesma história',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,'../..',f),'utf8');
  const pkg=JSON.parse(read('desktop/package.json')),html=read('malth-control/index.html');
  const firmware=read('firmware/Leonardo/MalthProLeonardo/Version.h').match(/VERSION "([\d.]+)"/)[1];
  assert(html.includes('>v'+pkg.version+'<')&&html.includes('id="aboutAppVersion">'+pkg.version+'<'));
  assert.equal(pkg.build.extraResources[0].to,`firmware/Malth Pro-v${firmware}.hex`);
  for(const f of ['README.md','firmware/README.md','docs/PROJECT_STATUS.md'])
    assert(read(f).includes(pkg.version)&&read(f).includes(firmware),f);
});
test('G27/G29: firmware sem a capacidade g27 recusa o modo 2 antes de enviar; 0.2.1 aceita',async()=>{
  for(const [hello,ok] of [[{firmware:'0.2.0',ffbAuto:1},false],[{firmware:'0.2.1',ffbAuto:1,g27:1},true]]){
    const h=harness(hello,1),port=new h.HidPort({path:'settings'}),link=new DeviceLink(port);
    try{
      await new Promise((r,j)=>port.open(e=>e?j(e):r()));
      await link.handshake(); assert.equal(link.g27,ok);
      const session=new MotorSession(link),before=h.commands.length;
      const run=session.sendProfile({settings:{minforceCfg:0,maxForceCfg:100,shifterModeCfg:2}});
      if(ok){await run;assert.equal(h.commands.at(-1),'COMMIT');}
      else{await assert.rejects(run,/G27\/G29 requer o firmware/);assert.equal(h.commands.length,before);}
    }finally{link.close();}
  }
});
