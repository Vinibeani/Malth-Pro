const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const scratch = fs.mkdtempSync(path.join(root, 'firmware/build/shifter-disable-ui-'));
app.setPath('userData', scratch);
app.disableHardwareAcceleration();
let saved;
for (const name of ['device:connect','device:command','shortcut:get','shortcut:capture']) {
  ipcMain.handle(name, () => null);
}
ipcMain.handle('device:send-profile', (_event, profile, options) => {
  saved = JSON.parse(JSON.stringify(profile));
  return {sent:true, applied:true, persisted:options?.persist === true};
});
app.whenReady().then(async () => {
  const win = new BrowserWindow({show:false, frame:false, width:1080, height:620,
    webPreferences:{preload:path.join(root,'desktop/preload.cjs'), sandbox:true, contextIsolation:true}});
  const run = source => win.webContents.executeJavaScript(source);
  const wait = () => new Promise(resolve => setTimeout(resolve, 150));
  const state = {type:'state',raw:[0,0,0,0,100,100],steering:0,gear:1,armed:0,centered:1,buttons:1,rev:0};
  try {
    await win.loadFile(path.join(root,'malth-control/index.html'));
    win.webContents.setZoomFactor(1.2);
    win.webContents.send('device:state',{state:'connected',ffbAuto:true,firmware:'0.2.3'});
    win.webContents.send('device:message',state);
    await run(`document.querySelector('[data-tab="shifter"]').click()`);
    assert(await run(`document.querySelector('[data-setting="enableShifterCfg"]').checked`));
    await run(`document.querySelector('[data-setting="enableShifterCfg"]').click()`);
    await wait();
    assert.equal(await run(`document.querySelector('#currentGear').textContent`),'N');
    assert(await run(`document.querySelector('.shifter-console-panel').inert`));
    assert(await run(`document.querySelector('#calibrateButton').disabled`));
    await run(`document.querySelector('#saveProfile').click()`); await wait();
    assert.equal(saved.settings.enableShifterCfg,false);
    for (const mode of ['0','1','2']) {
      await run(`{const el=document.querySelector('[data-setting="shifterModeCfg"]');el.value='${mode}';el.dispatchEvent(new Event('input',{bubbles:true}));}`);
      win.webContents.send('device:message',{...state,gear:8,rev:1}); await wait();
      assert.equal(await run(`document.querySelector('#currentGear').textContent`),'N');
    }
    await run(`{const el=document.querySelector('[data-setting="shifterModeCfg"]');el.value='buttons';el.dispatchEvent(new Event('input',{bubbles:true}));}`);
    await wait();
    assert.equal(await run(`document.querySelector('#currentGear').textContent`),'1');
    assert.equal(await run(`document.querySelector('.shifter-console-panel').inert`),false);
    await run(`{const el=document.querySelector('[data-setting="shifterModeCfg"]');el.value='2';el.dispatchEvent(new Event('input',{bubbles:true}));} document.querySelector('#saveProfile').click();`);
    await wait();
    await win.loadFile(path.join(root,'malth-control/index.html')); await wait();
    assert.equal(await run(`document.querySelector('[data-setting="enableShifterCfg"]').checked`),false);
    win.webContents.send('device:state',{state:'connected',ffbAuto:true,firmware:'0.2.3'});
    await wait();
    assert.equal(await run(`document.querySelector('#motorState').textContent`),'Aguardando estado do Arduino');
    win.webContents.send('device:message',{...state,armed:1}); await wait();
    assert.match(await run(`document.querySelector('#motorState').textContent`),/Permissão local ativa/);
    assert.equal(await run(`document.querySelector('#detectedFirmware').textContent`),'0.2.3');
    assert.equal(await run(`document.querySelector('#aboutAppVersion').textContent`),require('../package.json').version);
    await run(`document.querySelector('[data-tab="shifter"]').click()`);
    fs.writeFileSync(path.join(scratch,'shifter.png'),(await win.webContents.capturePage()).toPNG());
    await run(`document.querySelector('#connectDialog').showModal()`);
    await wait();
    fs.writeFileSync(path.join(scratch,'about.png'),(await win.webContents.capturePage()).toPNG());
    win.webContents.send('device:state',{state:'disconnected'}); await wait();
    assert.equal(await run(`document.querySelector('#detectedFirmware').textContent`),'Aguardando conexão');
    console.log('Shifter toggle, neutral preview in all modes, matrix, persistence and About version passed.',scratch);
    app.exit(0);
  } catch (error) {console.error(error); app.exit(1);}
});
