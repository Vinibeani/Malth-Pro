const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { encodeProfile } = require('../device-protocol.cjs');
const root = path.resolve(__dirname, '../..');
app.setPath('userData', path.join(root, 'firmware/build/ui-smoke-profile'));
app.disableHardwareAcceleration();
const commands = [], profiles = [];
ipcMain.handle('device:send-profile', (_event, profile, options) => {
  profiles.push(profile); return { sent: true, applied: true, persisted: options?.persist === true };
});
ipcMain.handle('device:command', (_event, command) => { commands.push(command); return { type: 'ack', cmd: command }; });
ipcMain.handle('device:connect', () => ({ connected: true }));
ipcMain.handle('device:disconnect', () => ({}));
ipcMain.handle('shortcut:get', () => '');
ipcMain.handle('shortcut:capture', () => true);
ipcMain.handle('device:diagnostics', () => ({uptime:75,overruns:1,received:128,rejected:2,created:3,playing:1,enabled:true,paused:false,bridgeEnabled:true,forcePercent:-12.5}));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, frame: false, width: 1080, height: 620, webPreferences: {
    preload: path.join(root, 'desktop/preload.cjs'), contextIsolation: true, nodeIntegration: false,
    sandbox: true, backgroundThrottling: false,
  } });
  win.webContents.on('console-message',event=>{if(event.level==='error')console.error('Renderer:',event.message);});
  try {
    await win.loadFile(path.join(root, 'malth-control/index.html'));
    await win.webContents.executeJavaScript('localStorage.clear()');
    await win.reload();
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
    win.webContents.setZoomFactor(1.2);
    win.webContents.send('device:state', { state: 'connected', detail: 'COM-teste' });
    // Canais opcionais com leituras altas/ruidosas, mesmo desabilitados.
    win.webContents.send('device:message', { type: 'state', raw: [258, 400, 900, 700, 128, 768], steering: 16384, gear: 2, armed: 0, centered: 1, overruns: 0 });
    await new Promise((resolve) => setTimeout(resolve, 180));
    const before = await win.webContents.executeJavaScript(`({
      connected: document.querySelector('#connectionStatus').textContent,
      gear: document.querySelector('#currentGear').textContent,
      meter: document.querySelector('[data-pedal-meter="accel"]').getAttribute('aria-valuenow'),
      min: document.querySelector('#steeringRange').min, max: document.querySelector('#steeringRange').max,
      manualForceButton: Boolean(document.querySelector('#toggleMotor')),
      wheel: document.querySelector('.wheel-illustration').style.transform,
    })`);
    assert.equal(before.connected, 'Conectado'); assert.equal(before.gear, '2'); assert.equal(before.meter, '25');
    assert.equal(before.min, '30'); assert.equal(before.max, '1080'); assert.equal(before.manualForceButton, false);
    assert(before.wheel.includes('135deg'));
    const optionalState = () => win.webContents.executeJavaScript(`['clutch', 'handbrake'].map((pedal) => ({
      fill: document.querySelector('[data-pedal-meter="' + pedal + '"] span').style.width,
      value: document.querySelector('[data-pedal-meter="' + pedal + '"]').getAttribute('aria-valuenow'),
      disabled: document.querySelector('[data-pedal-meter="' + pedal + '"]').getAttribute('aria-disabled'),
      captureDisabled: document.querySelector('[data-capture-pedal="' + pedal + '"]').disabled,
    }))`);
    const settleOptional = async (expected) => {
      const until = Date.now() + 4000;
      let actual;
      do {
        // A janela oculta pode reduzir o ritmo de renderizacao. Manter a
        // telemetria ativa como o Arduino e esperar o quadro em vez de 100 ms fixos.
        win.webContents.send('device:message', { type: 'state', raw: [258, 400, 900, 700, 128, 768], steering: 16384, gear: 2, armed: 0, centered: 1, overruns: 0 });
        await new Promise((resolve) => setTimeout(resolve, 50));
        actual = await optionalState();
        if (actual.every((pedal, i) => pedal.value === expected[i])) return actual;
      } while (Date.now() < until);
      assert.fail(`Medidores nao atualizaram: ${JSON.stringify(actual)}`);
    };
    for (const pedal of await optionalState()) {
      assert.equal(pedal.fill, '0%'); assert.equal(pedal.value, '0');
      assert.equal(pedal.disabled, 'true'); assert.equal(pedal.captureDisabled, true);
    }
    await win.webContents.executeJavaScript(`for (const key of ['enableClutchCfg', 'enableHandbrakeCfg']) {
      const input = document.querySelector('[data-setting="' + key + '"]');
      input.checked = true; input.dispatchEvent(new Event('input', {bubbles:true}));
    }`);
    const enabled = await settleOptional(['88', '68']);
    assert.equal(enabled[0].value, '88'); assert.equal(enabled[1].value, '68');
    assert(enabled.every((pedal) => pedal.disabled === 'false' && !pedal.captureDisabled));
    await win.webContents.executeJavaScript(`document.querySelector('#saveProfile').click()`);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(encodeProfile(profiles.at(-1))[6], 15);
    await win.webContents.executeJavaScript(`for (const key of ['enableClutchCfg', 'enableHandbrakeCfg']) {
      const input = document.querySelector('[data-setting="' + key + '"]');
      input.checked = false; input.dispatchEvent(new Event('input', {bubbles:true}));
    }`);
    for (const pedal of await settleOptional(['0', '0'])) {
      assert.equal(pedal.fill, '0%'); assert.equal(pedal.value, '0');
      assert.equal(pedal.disabled, 'true'); assert.equal(pedal.captureDisabled, true);
    }
    for (let i=0;i<5;i++) {
      win.webContents.send('device:message',{type:'state',raw:[258,400,900,700,128,768],steering:0,gear:0,armed:0,centered:1,overruns:0});
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    const pedalPopup = await win.webContents.executeJavaScript(`(() => {
      const toast = document.querySelector('#toast'); toast.classList.remove('is-visible'); toast.textContent = '';
      document.querySelector('[data-capture-pedal="accel"][data-endpoint="min"]').click();

      return toast.classList.contains('is-visible') || toast.textContent !== '';
    })()`);
    assert.equal(pedalPopup, false);
    await win.webContents.executeJavaScript(`document.querySelector('#saveProfile').click();`);
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert(Math.abs(profiles.at(-1).pedalCalibration.accel.min - 258 / 1023 * 100) < 0.1);
    assert.equal(await win.webContents.executeJavaScript(`document.querySelector('#saveState').textContent`), 'Salvo');
    assert.equal(encodeProfile(profiles.at(-1))[6], 3);
    await win.webContents.executeJavaScript(`document.querySelector('#centerButton').click(); document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'}));`);
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.deepEqual(commands, ['CENTER']);
    const sendBrake = async raw => {
      const until=Date.now()+4000;
      do {
        win.webContents.send('device:message',{type:'state',raw:[258,raw,900,700,128,768],steering:0,gear:0,armed:0,centered:1,overruns:0});
        await new Promise(resolve=>setTimeout(resolve,50));
        if(await win.webContents.executeJavaScript(`document.querySelector('#curveRawReadout').textContent===${JSON.stringify(String(raw))}`))return;
      }while(Date.now()<until);
      assert.fail('Leitura bruta do freio nao chegou: '+raw);
    };
    for (let i=0;i<5;i++) await sendBrake(800);
    await win.webContents.executeJavaScript(`document.querySelector('[data-capture-pedal="brake"][data-endpoint="min"]').click()`);
    for (let i=0;i<5;i++) await sendBrake(300);
    await win.webContents.executeJavaScript(`document.querySelector('[data-capture-pedal="brake"][data-endpoint="max"]').click();document.querySelector('#brakeLinearity').click();`);
    await win.webContents.executeJavaScript(`{
      const curve=[10,41,92,164,256,368,501,655,829,1023];
      curve.forEach((value,i)=>{const input=document.querySelector('[data-setting="brakeLin'+(i+1)*10+'Cfg"]');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));});
      document.querySelector('#saveProfile').click();
    }`);
    await sendBrake(550);
    const brakePreview = await win.webContents.executeJavaScript(`({raw:document.querySelector('#curveRawReadout').textContent,input:document.querySelector('#curveInputReadout').textContent,output:document.querySelector('#curveConvReadout').textContent,meter:document.querySelector('[data-pedal-meter="brake"]').getAttribute('aria-valuenow')})`);
    assert.deepEqual(brakePreview,{raw:'550',input:'511',output:'255',meter:'25'});
    assert.deepEqual(encodeProfile(profiles.at(-1)).slice(9,11),[800,300]);
    await win.webContents.executeJavaScript(`document.querySelector('#brakeLinearity').click();new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
    assert.equal(await win.webContents.executeJavaScript(`getComputedStyle(document.querySelector('#linearityPanel')).display`),'grid');
    fs.writeFileSync(path.join(root,'firmware/build/brake-linearity-preview.png'),(await win.webContents.capturePage()).toPNG());
    await win.webContents.executeJavaScript(`{
      const byId = id => document.getElementById(id);
      const change = (id,value) => { byId(id).value=value; byId(id).dispatchEvent(new Event('change',{bubbles:true})); };
      change('curvePedal','accel'); change('curvePreset','progressive'); change('deadStart','10'); change('deadEnd','15');
      byId('mapButtons').click();
      const select=byId('advancedFields').querySelector('select'); select.value='5'; select.dispatchEvent(new Event('change'));
      byId('advancedDone').click(); byId('fineForce').click();
      const gain=byId('advancedFields').querySelector('[data-setting="gainTriangleCfg"]'); gain.value=45; gain.dispatchEvent(new Event('input',{bubbles:true}));
      byId('advancedDone').click(); byId('saveProfile').click();
      byId('connectButton').click(); byId('diagPanel').open=true;
    }`);
    await new Promise(resolve=>setTimeout(resolve,180));
    const advanced=profiles.at(-1).settings;
    assert.deepEqual([advanced.accelPoint50,advanced.brakeLin50Cfg,advanced.clutchPoint50],[256,256,512]);
    assert.deepEqual([advanced.accelDzBotCfg,advanced.accelDzTopCfg,advanced.gainTriangleCfg],[10,15,45]);
    assert.deepEqual(advanced.buttonMap.slice(0,5),[5,2,3,4,1]);
    assert.match(await win.webContents.executeJavaScript("document.getElementById('diagReadout').textContent"), /128 recebidos · 2 rejeitados/);
    const editor = await win.webContents.executeJavaScript(`(() => {
      const el = id => document.getElementById(id);
      el('connectDialog').close();
      const change = (id, value) => {el(id).value = value; el(id).dispatchEvent(new Event('change', {bubbles:true}));};
      const selected = () => el('curvePreset').value;
      const values = [selected()];
      change('curvePedal','clutch'); values.push(selected());
      change('curvePreset','smooth'); values.push(selected());
      el('linearityRows').querySelector('[data-nudge="1"]').click(); values.push(selected());
      change('curvePedal','accel'); values.push(selected());
      change('curvePedal','handbrake'); values.push(selected());
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const layout = {fixed:el('curvePreset').disabled, sliders:el('linearityRows').childElementCount,
        footerBelow:rect('.linearity-actions').top >= rect('.linearity-graph').bottom-1,
        wideChart:rect('.linearity-chart-area').width > rect('#linearityPanel').width*.85};
      document.querySelector('[data-tab="output"]').click();
      const preset=rect('#ffbPreset'), fine=rect('#fineForce');
      return {values, ...layout, adjacent:preset.right <= fine.left && Math.abs(preset.top-fine.top)<2 && preset.width < 80};
    })()`);
    assert.deepEqual(editor, {values:['progressive','linear','smooth','custom','progressive','linear'],
      fixed:true,sliders:0,footerBelow:true,wideChart:true,adjacent:true});
    fs.writeFileSync(path.join(root, 'firmware/build/ui-smoke-result.json'), JSON.stringify({ passed: true, optionalPedals: 'disabled-zero / enabled-live / disabled-zero', state: before,brakePreview }, null, 2));
    console.log('Interface Electron: pedais opcionais desabilitados zerados; habilitados com leitura real; mascara enviada ao firmware correta. Calibracao, conexao e comandos aprovados.');
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
