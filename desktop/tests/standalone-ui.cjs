const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '../..');
const profiles = [];
let matches = false;
ipcMain.handle('device:check-profile', () => matches);
app.setPath('userData', path.join(root, 'firmware/build/standalone-ui-profile'));
app.disableHardwareAcceleration();
for (const name of ['shortcut:get', 'shortcut:set', 'shortcut:capture', 'device:connect', 'device:command']) {
  ipcMain.handle(name, () => null);
}
ipcMain.handle('device:send-profile', (_event, profile, options) => {
  profiles.push({ profile, options });
  return { sent: true, applied: true, persisted: options?.persist === true };
});

app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, frame: false, width: 1080, height: 620,
    webPreferences: { preload: path.join(root, 'desktop/preload.cjs'), contextIsolation: true, sandbox: true } });
  const wait = () => new Promise(resolve => setTimeout(resolve, 150));
  try {
    await window.loadFile(path.join(root, 'malth-control/index.html'));
    window.webContents.send('device:state', { state: 'connected', ffbAuto: true });
    await wait();
    const status = () => window.webContents.executeJavaScript("document.querySelector('#saveState').textContent");
    window.webContents.send('device:state', { state: 'connected', ffbAuto: true, canCheck: true });
    await wait();
    assert.equal(await status(), 'Perfil diferente na placa');
    matches = true;
    window.webContents.send('device:state', { state: 'connected', ffbAuto: true, canCheck: true });
    await wait();
    assert.equal(await status(), 'Perfil conferido');
    assert.equal(profiles.length, 0, 'Opening the app must preserve the board profile.');
    await window.webContents.executeJavaScript("document.querySelector('#saveProfile').click()");
    await wait();
    assert.equal(profiles.length, 1);
    assert.equal(profiles[0].options.persist, true);
    window.webContents.send('device:state', { state: 'disconnected' });
    window.webContents.send('device:state', { state: 'connected', ffbAuto: true });
    await wait();
    assert.equal(profiles.length, 1, 'Reconnecting must preserve the board profile.');
    const state = {type:'state',raw:[512,512,512,512,512,512],steering:0,gear:0,armed:1,centered:1};
    window.webContents.send('device:message',state); await wait();
    let text = await window.webContents.executeJavaScript("document.querySelector('#motorState').textContent");
    assert.match(text,/Permissão local/); assert.match(text,/jogo pode pausar/);
    window.webContents.send('device:message',{...state,centered:0}); await wait();
    text = await window.webContents.executeJavaScript("document.querySelector('#motorState').textContent");
    assert.match(text,/Centralização necessária/);
    // Placa reiniciada em uso: o pedido para centralizar aparece e some ao recuperar o centro.
    const center = () => window.webContents.executeJavaScript("document.querySelector('#centerButton').textContent");
    assert.equal(await center(), 'Centralizar');
    await new Promise(resolve => setTimeout(resolve, 1600));
    window.webContents.send('device:message',{...state,centered:0}); await wait();
    assert.equal(await center(), 'Centralizar para religar a força');
    window.webContents.send('device:message',{...state,armed:0}); await wait();
    assert.equal(await center(), 'Centralizar');
    text = await window.webContents.executeJavaScript("document.querySelector('#motorState').textContent");
    assert.match(text,/bloqueado localmente/);
    console.log('Autonomous UI: connect/reconnect preserve the board profile; Save applies it.');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    window.destroy();
    app.quit();
  }
});
