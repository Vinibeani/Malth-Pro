// Interface do modo G27/G29: seis capturas, calibrações H e G27 independentes e ré lida do firmware.
// Execute em desktop/: xvfb-run -a node_modules/.bin/electron --no-sandbox tests/g27-ui.cjs
const {app,BrowserWindow,ipcMain}=require('electron');const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');app.disableHardwareAcceleration();app.setPath('userData',path.join(root,'firmware/build/g27-ui-profile'));let saved;
for(const n of ['shortcut:get','shortcut:set','shortcut:capture','device:connect','device:command'])ipcMain.handle(n,()=>null);
ipcMain.handle('device:send-profile',(_e,p,o)=>{saved=JSON.parse(JSON.stringify(p));return {sent:true,applied:true,persisted:!!o?.persist};});
app.whenReady().then(async()=>{const w=new BrowserWindow({show:false,frame:false,width:1080,height:620,webPreferences:{preload:path.join(root,'desktop/preload.cjs'),sandbox:true,contextIsolation:true,offscreen:true}});
const run=s=>w.webContents.executeJavaScript(s),wait=ms=>new Promise(r=>setTimeout(r,ms));
function state(x,y,gear=0,rev){const m={type:'state',raw:[0,0,0,0,x,y],steering:0,gear,armed:0,centered:1,overruns:0};if(rev!==undefined)m.rev=rev;w.webContents.send('device:message',m);}
const mode=v=>run(`{const e=document.querySelector('[data-setting="shifterModeCfg"]');e.value='${v}';e.dispatchEvent(new Event('input',{bubbles:true}));}`);
const visible=sel=>run(`Array.from(document.querySelectorAll('${sel}')).filter(e=>getComputedStyle(e).display!=='none').map(e=>e.dataset.gear)`);
const save=async()=>{await run(`document.querySelector('#saveProfile').click()`);await wait(200);};
const axisButtons = () => run(`[...document.querySelectorAll('[data-capture-axis]')].filter(button => button.getClientRects().length).length`);
const captureAxis = async (axis, endpoint, x, y) => {
  state(x,y); await wait(75);
  await run(`document.querySelector('[data-capture-axis="${axis}"][data-endpoint="${endpoint}"]').click()`);
};
const hKeys=['xLowCfg','xMidCfg','xHighCfg','yLowCfg','yHighCfg','gear7XCfg','gearRXCfg','gearRYCfg'];
async function calibrate(gears,pos){await run(`document.querySelector('#calibrateButton').click()`);await wait(60);
  for(let i=0;i<gears.length;++i){state(...pos(i));await wait(75);await run(`document.querySelector('#shifterCaptureControls [data-gear="${gears[i]}"]').click()`);}
  await run(`document.querySelector('#okShifter').click()`);await wait(200);}
try{await w.loadFile(path.join(root,'malth-control/index.html'));await run('localStorage.clear()');await w.reload();await wait(250);w.webContents.setZoomFactor(1.2);
w.webContents.send('device:state',{state:'connected'});state(500,500);await wait(120);
await run(`document.querySelector('[data-tab="shifter"]').click()`);
assert(await run(`Array.from(document.querySelectorAll('[data-setting="shifterModeCfg"] option')).some(o=>o.value==='2'&&o.textContent==='G27/G29')`),'opção G27/G29 no seletor');
// 1. Calibração H-Shifter de 8 posições (a mesma do teste shifter-ui).
await mode('1');await calibrate(['1','2','3','4','5','6','7','R'],i=>[400+Math.floor(i/2)*70,i%2?550:450]);
const h=saved.settings;assert.equal(h.shifterModeCfg,1);assert.deepEqual([h.xLowCfg,h.xMidCfg,h.xHighCfg,h.yLowCfg,h.yHighCfg],[435,505,575,483,517]);
const hSnapshot=JSON.stringify(hKeys.map(k=>h[k]));
// 2. Troca para G27/G29: seis capturas, 7 e R ocultos, X superior oculto, calibração própria (padrão).
await mode('2');await wait(80);
assert.deepEqual(await visible('#shifterCaptureControls button'),['1','2','3','4','5','6']);
assert.deepEqual((await visible('.gear-cell')).sort(),['1','2','3','4','5','6']);
assert.equal(await run(`getComputedStyle(document.querySelector('#xHighGuide')).display`),'none');
assert.equal(await run(`document.querySelector('.gear-cell[data-gear="6"]').getAttribute('aria-label')`),'Sexta marcha e ré');
assert.match(await run(`document.querySelector('#shifterModeHint').textContent`),/Ré na posição da 6ª/);
assert.equal(await axisButtons(), 0);
await run(`document.querySelector('#calibrateButton').click()`);await wait(60);
assert.match(await run(`document.querySelector('#shifterCalibrationHint').textContent`),/\(0\/6\)\. A ré usa a posição da 6ª\./);
assert.equal(await axisButtons(), 4);
await captureAxis('x','min',504,531);
await run(`document.querySelector('#okShifter').click()`); await wait(75);
assert.equal(await axisButtons(), 4);
assert.match(await run(`document.querySelector('#toast').textContent`),/outro extremo/);
await captureAxis('x','max',502,531);
assert.match(await run(`document.querySelector('#toast').textContent`),/pelo menos 4/);
await captureAxis('x','max',492,531);
await captureAxis('y','min',498,537);
await captureAxis('y','max',498,525);
assert.deepEqual(await run(`['--map-x','--map-y'].map(name => document.querySelector('#shifterPoint').style.getPropertyValue(name))`), ['50%','0%']);
assert.equal(await run(`document.querySelector('[data-setting="xMidCfg"]').max`), '504');
await run(`document.querySelector('#toast').classList.remove('is-visible')`); await wait(200);
fs.writeFileSync(path.join(root,'firmware/build/shifter-axis-155.png'),(await w.webContents.capturePage()).toPNG());
await run(`document.querySelector('#okShifter').click()`); await wait(200);
assert.equal(await axisButtons(), 0);
assert.deepEqual(saved.settings.shifterAxisRangesCfg, {x:{min:504,max:492},y:{min:537,max:525}});
assert.deepEqual([saved.settings.xLowCfg,saved.settings.xMidCfg,saved.settings.yLowCfg,saved.settings.yHighCfg],[496,500,528,534]);
assert.equal(saved.settings.shifterCapturedGears.length,0);
// 3. Calibração G27: 3 colunas, 6 marchas.
await calibrate(['1','2','3','4','5','6'],i=>[504-Math.floor(i/2)*6,i%2?537:525]);
const g=saved.settings;assert.equal(g.shifterModeCfg,2);assert.deepEqual([g.xLowCfg,g.xMidCfg,g.xHighCfg,g.yLowCfg,g.yHighCfg],[495,501,1023,529,533]);
assert.deepEqual(g.shifterAxisRangesCfg, {x:{min:504,max:492},y:{min:537,max:525}});
assert.equal(g.shifterCapturedGears.length,6);
assert.equal(JSON.stringify(hKeys.map(k=>g.shifterCalibrations.h[k])),hSnapshot,'calibração H guardada intacta');
fs.writeFileSync(path.join(root,'firmware/build/g27-calibrated.png'),(await w.webContents.capturePage()).toPNG());
// 4. Volta para H: calibração H restaurada; G27 guardada.
await mode('1');await save();
assert.equal(saved.settings.shifterModeCfg,1);
assert.equal(JSON.stringify(hKeys.map(k=>saved.settings[k])),hSnapshot,'H restaurado ao voltar');
assert.deepEqual([saved.settings.shifterCalibrations.g27.xMidCfg,saved.settings.shifterCalibrations.g27.xHighCfg],[501,1023]);
assert.equal(saved.settings.shifterCapturedGears.length,8);
assert.deepEqual(await visible('#shifterCaptureControls button'),['1','2','3','4','5','6','7','R']);
await run(`document.querySelector('#calibrateButton').click()`);
await captureAxis('x','min',395,500);
await captureAxis('x','max',615,500);
await run(`document.querySelector('#okShifter').click()`); await wait(200);
assert.equal(JSON.stringify(hKeys.map(k=>saved.settings[k])),hSnapshot,'faixa H conserva posições e guias calibradas');
assert.deepEqual(saved.settings.shifterAxisRangesCfg,{x:{min:395,max:615}});
// 5. G27 de novo: calibração G27 restaurada; telemetria real do firmware dirige a exibição.
await mode('2');await save();
assert.deepEqual([saved.settings.xLowCfg,saved.settings.xMidCfg,saved.settings.xHighCfg],[495,501,1023]);
const shown=async()=>[await run(`document.querySelector('#currentGear').textContent`),await run(`document.querySelector('.gear-cell[data-gear="6"]').classList.contains('is-active')`),await run(`document.querySelector('#shifterModeHint').textContent`)];
state(492,537,6,0);await wait(150);
assert.deepEqual(await shown(),['6',true,'Ré na posição da 6ª · botão da ré: solto']);
state(492,537,8,1);await wait(150);
assert.deepEqual(await shown(),['R',true,'Ré na posição da 6ª · botão da ré: pressionado']);
await run(`document.querySelector('#toast').classList.remove('is-visible')`);await wait(200);
await w.webContents.capturePage();fs.writeFileSync(path.join(root,'firmware/build/g27-reverse.png'),(await w.webContents.capturePage()).toPNG());
state(498,531,0,1);await wait(150);
const n=await shown();assert.equal(n[0],'N');assert.equal(n[1],false);assert.match(n[2],/pressionado/);
state(498,531,0,7);await wait(150);
assert.match((await shown())[2],/pressionado/,'rev inválido é ignorado');
// 6. Persistência: reabrir o app mantém G27 ativo e a calibração H guardada.
await w.reload();await wait(300);w.webContents.send('device:state',{state:'connected'});await run(`document.querySelector('[data-tab="shifter"]').click()`);await wait(80);
assert.equal(await run(`document.querySelector('[data-setting="shifterModeCfg"]').value`),'2');
await mode('1');await save();assert.equal(JSON.stringify(hKeys.map(k=>saved.settings[k])),hSnapshot,'H restaurado após reabrir');
await mode('2');await save();assert.deepEqual([saved.settings.xLowCfg,saved.settings.xMidCfg,saved.settings.xHighCfg],[495,501,1023]);
assert.deepEqual(saved.settings.shifterAxisRangesCfg,{x:{min:504,max:492},y:{min:537,max:525}});
console.log('UI: calibração independente de eixos H e G27/G29, faixa curta invertida, preservação de marchas, troca 6ª/R e persistência.');
}catch(e){console.error(e);process.exitCode=1;}finally{w.destroy();app.quit();}});
