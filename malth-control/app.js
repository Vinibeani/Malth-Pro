(() => {
  const STORAGE_KEY = 'malth-control-studio-profiles-v1';
  const ACTIVE_PROFILE_KEY = 'malth-control-active-profile-v1';
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const pedalAxes = { accel: 1, brake: 2, clutch: 3, handbrake: 4 };
  const shifterAxes = { x: 5, y: 6 };
  let curvePedal = 'brake';
  const pedalSamples = [];
  const previousCaptures = new WeakMap();
  const pointKey = (pedal, percent) => pedal === 'brake' ? 'brakeLin' + percent + 'Cfg' : pedal + 'Point' + percent;
  let activeGamepadId = '';
  let lastConnectionLabel = '';
  let nativeDeviceConnected = false;
  let profileRevision = 0;
  let nativeState = null;
  let nativeStateTime = 0;
  let latestShifterPosition = null;
  let latestSteeringAxis = null;
  let steeringCenterAxis = 0;
  let sequentialGear = 0;
  let sequentialShiftDirection = 0;
  let shifterCalibrationMode = false;
  let capturedGears = new Set();
  let shifterCalibrationError = '';
  let shifterCalibrationBackup = null;
  const shifterAxisDraft = new Map();
  const capturedShifterAxes = new Set();
  const matrixKeys = [];
  let lastMatrixReading;
  let matrixButtonMask = null;
  const calibrationDefaults = () => ({
    accel: { min: 0, max: 100 },
    brake: { min: 0, max: 100 },
    clutch: { min: 0, max: 100 },
    handbrake: { min: 0, max: 100 },
  });

  const brakeCurveDefaults = {
    brakeLin0Cfg: 0,
    brakeLin10Cfg: 102,
    brakeLin20Cfg: 205,
    brakeLin30Cfg: 307,
    brakeLin40Cfg: 409,
    brakeLin50Cfg: 512,
    brakeLin60Cfg: 614,
    brakeLin70Cfg: 716,
    brakeLin80Cfg: 818,
    brakeLin90Cfg: 921,
    brakeLin100Cfg: 1023,
  };

  const shifterGearDefaults = {
    gear1XCfg: 128, gear1YCfg: 256,
    gear2XCfg: 128, gear2YCfg: 768,
    gear3XCfg: 384, gear3YCfg: 256,
    gear4XCfg: 384, gear4YCfg: 768,
    gear5XCfg: 640, gear5YCfg: 256,
    gear6XCfg: 640, gear6YCfg: 768,
    gear7XCfg: 896, gear7YCfg: 256,
    gearRXCfg: 896, gearRYCfg: 768,
  };
  // G27/G29: 3 colunas (1/2, 3/4, 5/6); a ré usa a posição da 6ª com o botão em D2.
  // Sem a 4ª coluna (7/R do H), o X superior fica no fim do curso.
  const g27ShifterDefaults = {
    yLowCfg: 256, yHighCfg: 768, xLowCfg: 341, xMidCfg: 682, xHighCfg: 1023,
    gear1XCfg: 171, gear1YCfg: 256, gear2XCfg: 171, gear2YCfg: 768,
    gear3XCfg: 512, gear3YCfg: 256, gear4XCfg: 512, gear4YCfg: 768,
    gear5XCfg: 853, gear5YCfg: 256, gear6XCfg: 853, gear6YCfg: 768,
    xMinCfg: 0, xMaxCfg: 1023, yMinCfg: 0, yMaxCfg: 1023, shifterCapturedGears: [],
  };
  const hShifterDefaults = {
    ...shifterGearDefaults, yLowCfg: 256, yHighCfg: 768, xLowCfg: 256, xMidCfg: 512, xHighCfg: 768,
    xMinCfg: 0, xMaxCfg: 1023, yMinCfg: 0, yMaxCfg: 1023, shifterCapturedGears: [],
  };
  const shifterCalibrationKeys = [...Object.keys(hShifterDefaults), 'shifterAxisRangesCfg'];
  // Sequencial e H-Shifter compartilham a calibração, como antes; o G27/G29 tem a sua.
  const shifterBucket = (mode) => String(mode) === '2' ? 'g27' : 'h';
  const isG27Mode = () => String(activeProfile.settings.shifterModeCfg) === '2';
  const shifterGearList = () => isG27Mode() ? window.MalthShifterMath.g27Gears : window.MalthShifterMath.gears;
  // Estado real do botão da ré lido pelo firmware: true/false com telemetria recente; null sem leitura.
  const reverseButtonState = () => (nativeDeviceConnected && nativeState && performance.now() - nativeStateTime < 1500 &&
    (nativeState.rev === 0 || nativeState.rev === 1)) ? nativeState.rev === 1 : null;

  // Chaves do arquivo de configuração fornecido para a edição Pro.
  const defaults = {
    cprCfg: 4000,
    hbridgeCfg: 'BTS7960',
    useIndexCfg: false,
    indexForceCfg: 0,
    driveModeCfg: '2PWM + 1DIR',
    pwmFreqCfg: '16KHz',
    themesColorCfg: '#FF9E9E9E',
    steeringImageCfg: '',
    steeringAngleCfg: 540,
    invertSteeringCfg: false,
    enableAccelCfg: true,
    accelDzTopCfg: 0,
    accelDzBotCfg: 0,
    accelCurveCfg: 'Linear',
    accelLin0Cfg: 0,
    accelLin20Cfg: 20,
    accelLin40Cfg: 40,
    accelLin60Cfg: 60,
    accelLin80Cfg: 80,
    accelLin100Cfg: 100,
    enableBrakeCfg: true,
    brakeDzTopCfg: 0,
    brakeDzBotCfg: 0,
    brakeCurveCfg: 'Exponential',
    ...brakeCurveDefaults,
    ...Object.fromEntries(['accel','clutch'].flatMap(pedal => Array.from({length:10}, (_, i) =>
      [pointKey(pedal, (i+1)*10), Math.round((i+1)*1023/10)]))),
    handbrakeDzBotCfg: 0, handbrakeDzTopCfg: 0,
    buttonMap: Array.from({length:16}, (_, i) => i + 1),
    enableClutchCfg: false,
    clutchDzTopCfg: 0,
    clutchDzBotCfg: 0,
    clutchCurveCfg: 'S curve',
    clutchLin0Cfg: 0,
    clutchLin20Cfg: 20,
    clutchLin40Cfg: 40,
    clutchLin60Cfg: 60,
    clutchLin80Cfg: 80,
    clutchLin100Cfg: 100,
    enableHandbrakeCfg: false,
    buttonmodeCfg: 0,
    spibuttonmodeCfg: 0,
    strengthCfg: 0,
    minforceCfg: 0,
    enableStopCfg: false,
    hardLockCfg: 50,
    softLockCfg: 50,
    maxForceCfg: 100,
    ffbPresetCfg: 'Manual',
    effectTypeCfg: 'Off',
    desktopEffectForceCfg: 0,
    enableAutoCenterCfg: false,
    autoCenterCoefficientCfg: 45,
    gainConstantCfg: 100,
    gainSineCfg: 100,
    gainSpringCfg: 100,
    gainFrictionCfg: 100,
    gainDamperCfg: 100,
    gainInertiaCfg: 100,
    damperFilterCfg: 20,
    frictionFilterCfg: 20,
    inertiaFilterCfg: 20,
    shifterModeCfg: 1,
    enableShifterCfg: true,
    showMatrixCfg: false,
    // Calibrações guardadas de cada câmbio (h = H-Shifter/sequencial, g27 = G27/G29); a ativa fica nas chaves acima.
    shifterCalibrations: {},
    shifterAxisRangesCfg: {},
    yHighCfg: 768,
    yLowCfg: 256,
    xHighCfg: 768,
    xMidCfg: 512,
    xLowCfg: 256,
    xMinCfg: 0,
    xMaxCfg: 1023,
    yMinCfg: 0,
    yMaxCfg: 1023,
    ...shifterGearDefaults,
    vescUartMode: 0,
    vescCurrent: '',
    psuVoltage: 36,
    brakeResistance: 6,
  };

  const effectOptions = [
    { group: 'forceEffects', name: 'Força constante', force: 'gainConstantCfg', hint: 'Reproduz as variações da pista enviadas pelo jogo.' },
    { group: 'forceEffects', name: 'Força de mola', force: 'gainSpringCfg', hint: 'Regula a força de retorno enviada pelo jogo.' },
    { group: 'forceEffects', name: 'Força senoidal', force: 'gainSineCfg', hint: 'Regula as vibrações senoidais enviadas pelo jogo.' },
    { group: 'filterEffects', name: 'Amortecimento', force: 'gainDamperCfg', adjustment: 'damperFilterCfg', label: 'Filtro', hint: 'Resiste mais quanto mais rápido o giro.' },
    { group: 'filterEffects', name: 'Força de atrito', force: 'gainFrictionCfg', adjustment: 'frictionFilterCfg', label: 'Filtro', hint: 'Peso igual em qualquer velocidade.' },
    { group: 'filterEffects', name: 'Força de inércia', force: 'gainInertiaCfg', adjustment: 'inertiaFilterCfg', label: 'Filtro', hint: 'Resiste ao iniciar e ao parar o giro.' },
  ];
  // Valores internos preservados para os perfis e o protocolo do Arduino.
  const effectTypeLabels = { Off: 'Desligado', Spring: 'Mola', Damper: 'Amortecimento', Friction: 'Atrito' };
  const userErrorMessage = (error) => String(error?.message || 'Não foi possível concluir a operação.')
    .replace(/^Error invoking remote method '[^']+': (?:[A-Za-z]*Error): /, '');
  const gainDefaults = {
    gainConstantCfg: 100, gainSpringCfg: 100, gainSineCfg: 100,
    gainDamperCfg: 100, gainFrictionCfg: 100, gainInertiaCfg: 100,
    damperFilterCfg: 20, frictionFilterCfg: 20, inertiaFilterCfg: 20,
  };

  const newProfile = (name = 'Padrão', base = false) => ({
    id: `pro-${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)}`,
    name,
    variant: 'pro',
    settings: clone(defaults),
    pedalCalibration: calibrationDefaults(),
    base,
  });

  function clampSteeringAngle(settings) {
    const angle = Number(settings.steeringAngleCfg);
    settings.steeringAngleCfg = Number.isFinite(angle)
      ? Math.max(30, Math.min(1080, Math.round(angle / 10) * 10)) : defaults.steeringAngleCfg;
  }

  // Mantém só as chaves de calibração conhecidas, com números de 0 a 1023, nos grupos h e g27.
  function sanitizeShifterCalibrations(settings) {
    const cleanRanges = (ranges) => Object.fromEntries(
      ['x', 'y'].filter(axis => window.MalthShifterMath.validAxisRange(ranges?.[axis]))
        .map(axis => [axis, { min: ranges[axis].min, max: ranges[axis].max }])
    );
    settings.shifterAxisRangesCfg = cleanRanges(settings.shifterAxisRangesCfg);
    const source = settings.shifterCalibrations, result = {};
    if (source && typeof source === 'object') ['h', 'g27'].forEach((bucket) => {
      const saved = source[bucket];
      if (!saved || typeof saved !== 'object') return;
      const clean = {};
      shifterCalibrationKeys.forEach((key) => {
        if (key === 'shifterAxisRangesCfg') clean[key] = cleanRanges(saved[key]);
        else if (key === 'shifterCapturedGears') { if (Array.isArray(saved[key])) clean[key] = saved[key].filter((g) => typeof g === 'string'); }
        else if (Number.isFinite(Number(saved[key])) && saved[key] !== '' && Number(saved[key]) >= 0 && Number(saved[key]) <= 1023) clean[key] = Number(saved[key]);
      });
      result[bucket] = clean;
    });
    settings.shifterCalibrations = result;
  }

  function readStoredProfiles() {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current !== null) return JSON.parse(current);
    // Reconhecer perfis de versoes anteriores pelo formato do armazenamento.
    for (let index = 0; index < localStorage.length; ++index) {
      const key = localStorage.key(index);
      if (!key || key === STORAGE_KEY || !key.endsWith('-control-studio-profiles-v1')) continue;
      try {
        const candidate = JSON.parse(localStorage.getItem(key));
        if (!Array.isArray(candidate) || !candidate.length || !candidate.every((profile) =>
          profile && ['pro', 'm3'].includes(profile.variant) && typeof profile.name === 'string' &&
          profile.settings && typeof profile.settings === 'object')) continue;
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(candidate)); } catch { /* Leitura preservada se o armazenamento estiver cheio. */ }
        return candidate;
      } catch { /* Ignorar dados que nao correspondem a perfis do aplicativo. */ }
    }
    return null;
  }

  function loadProfiles() {
    const initial = newProfile('Padrão', true);
    try {
      const stored = readStoredProfiles();
      if (!Array.isArray(stored)) return [initial];
      const profiles = stored
        .filter((profile) => profile && ['pro', 'm3'].includes(profile.variant) &&
          typeof profile.name === 'string' && profile.settings && typeof profile.settings === 'object')
        .map((profile) => {
          const settings = clone(defaults);
          Object.keys(settings).forEach((key) => {
            if (Object.hasOwn(profile.settings, key)) settings[key] = profile.settings[key];
          });
          clampSteeringAngle(settings);
          if (!validButtonMap(settings.buttonMap)) settings.buttonMap = [...defaults.buttonMap];
          sanitizeShifterCalibrations(settings);
          const calibration = calibrationDefaults();
          Object.keys(calibration).forEach((pedal) => {
            const saved = profile.pedalCalibration?.[pedal];
            if (saved && Number.isFinite(Number(saved.min)) && Number.isFinite(Number(saved.max))) {
              calibration[pedal] = { min: Number(saved.min), max: Number(saved.max) };
            }
          });
          return {
            id: String(profile.id || `pro-${Math.random().toString(36).slice(2)}`),
            name: profile.name.slice(0, 48),
            variant: 'pro',
            settings,
            pedalCalibration: calibration,
            base: Boolean(profile.base),
          };
        });
      if (!profiles.some((profile) => profile.base)) profiles.unshift(initial);
      return profiles;
    } catch {
      return [initial];
    }
  }

  let profiles = loadProfiles();
  let rememberedProfileId;
  try { rememberedProfileId = localStorage.getItem(ACTIVE_PROFILE_KEY); } catch { /* Use saved base profile. */ }
  let activeProfile = clone(profiles.find((profile) => profile.id === rememberedProfileId) || profiles.find((profile) => profile.base) || profiles[0]);
  let dirty = false;
  let toastTimer;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const axisControls = $$('[data-capture-axis]').map(button => {
    const {captureAxis: axis, endpoint} = button.dataset;
    const key = `${axis}${endpoint === 'min' ? 'Min' : 'Max'}Cfg`;
    return {button, axis, endpoint, key, output: $(`.map-thresholds [data-value="${key}"]`)};
  });

  // Appearance is local to this computer, independent of profiles and USB.
  const ACCENT_KEY = 'malth-control-accent-v1';
  const accentWheel = $('#accentWheel');
  const accentContext = accentWheel.getContext('2d');
  let accentHue = 194.5, accentSaturation = .84, accentValue = .8314;

  function accentRgb(h, s, v) {
    const c = v * s, x = c * (1 - Math.abs(h / 60 % 2 - 1)), m = v - c;
    const rgb = h < 60 ? [c,x,0] : h < 120 ? [x,c,0] : h < 180 ? [0,c,x] : h < 240 ? [0,x,c] : h < 300 ? [x,0,c] : [c,0,x];
    return rgb.map(channel => Math.round((channel + m) * 255));
  }

  function drawAccentWheel() {
    const size = accentWheel.width, radius = size / 2;
    const pixels = accentContext.createImageData(size, size);
    for (let y = 0; y < size; ++y) for (let x = 0; x < size; ++x) {
      const dx = x - radius, dy = y - radius, saturation = Math.hypot(dx, dy) / (radius - 3);
      if (saturation > 1) continue;
      const hue = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
      const offset = (y * size + x) * 4;
      pixels.data.set([...accentRgb(hue, saturation, accentValue), 255], offset);
    }
    accentContext.putImageData(pixels, 0, 0);
    const angle = accentHue * Math.PI / 180;
    const x = radius + Math.cos(angle) * accentSaturation * (radius - 3);
    const y = radius + Math.sin(angle) * accentSaturation * (radius - 3);
    accentContext.beginPath(); accentContext.arc(x, y, 4, 0, Math.PI * 2);
    accentContext.strokeStyle = '#000'; accentContext.lineWidth = 3; accentContext.stroke();
    accentContext.strokeStyle = '#fff'; accentContext.lineWidth = 1.5; accentContext.stroke();
  }

  function applyAccent(persist = true) {
    const rgb = accentRgb(accentHue, accentSaturation, accentValue);
    const hex = '#' + rgb.map(channel => channel.toString(16).padStart(2, '0')).join('');
    document.documentElement.style.setProperty('--cyan', hex);
    document.documentElement.style.setProperty('--accent-rgb', rgb.join(', '));
    document.documentElement.style.setProperty('--cyan-dark', '#' + rgb.map(channel => Math.round(channel * .65).toString(16).padStart(2, '0')).join(''));
    $('#accentColorValue').value = hex.toUpperCase();
    $('#accentBrightness').value = String(Math.round(accentValue * 100));
    accentWheel.setAttribute('aria-valuenow', String(Math.round(accentHue)));
    accentWheel.setAttribute('aria-valuetext', hex);
    drawAccentWheel();
    if (persist) try { localStorage.setItem(ACCENT_KEY, JSON.stringify({h:accentHue,s:accentSaturation,v:accentValue})); } catch { /* Keep the color for this session. */ }
  }

  try {
    const saved = JSON.parse(localStorage.getItem(ACCENT_KEY));
    if (saved && Number.isFinite(saved.h) && saved.h >= 0 && saved.h < 360 && Number.isFinite(saved.s) && saved.s >= 0 && saved.s <= 1 && Number.isFinite(saved.v) && saved.v >= 0 && saved.v <= 1) {
      accentHue = saved.h; accentSaturation = saved.s; accentValue = saved.v;
    }
  } catch { /* Default blue when the stored appearance is invalid. */ }
  applyAccent(false);
  const selectAccent = (event) => {
    const rect = accentWheel.getBoundingClientRect();
    const dx = (event.clientX - rect.left) / rect.width - .5;
    const dy = (event.clientY - rect.top) / rect.height - .5;
    accentHue = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
    accentSaturation = Math.min(1, Math.hypot(dx, dy) * 2 * accentWheel.width / (accentWheel.width - 6));
    if (accentSaturation < .04) accentSaturation = 0;
    applyAccent();
  };
  accentWheel.addEventListener('pointerdown', event => { accentWheel.setPointerCapture(event.pointerId); selectAccent(event); });
  accentWheel.addEventListener('pointermove', event => { if (accentWheel.hasPointerCapture(event.pointerId)) selectAccent(event); });
  accentWheel.addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') accentHue = (accentHue + (event.key === 'ArrowRight' ? 1 : 359)) % 360;
    else accentSaturation = Math.max(0, Math.min(1, accentSaturation + (event.key === 'ArrowUp' ? .02 : -.02)));
    applyAccent();
  });
  $('#accentBrightness').addEventListener('input', event => { accentValue = Number(event.target.value) / 100; applyAccent(); });
  function applyHexColor() {
    let hex = $('#accentColorValue').value.trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(hex)) hex = hex.split('').map(c => c+c).join('');
    if (!/^[0-9a-f]{6}$/i.test(hex)) { applyAccent(false); showToast('Use uma cor como #FF0000.'); return; }
    const [r,g,b] = [0,2,4].map(i => parseInt(hex.slice(i,i+2),16)/255);
    const max=Math.max(r,g,b), min=Math.min(r,g,b), delta=max-min;
    if (delta) accentHue=((max===r ? (g-b)/delta : max===g ? (b-r)/delta+2 : (r-g)/delta+4)*60+360)%360;
    accentSaturation=max ? delta/max : 0; accentValue=max; applyAccent();
  }
  $('#accentColorValue').addEventListener('change', applyHexColor);
  // Tema claro/escuro: preferencia local da interface, como a cor de destaque (nao entra no perfil).
  const THEME_KEY = 'malth-control-theme-v1';
  function applyTheme(theme, persist = true) {
    document.documentElement.dataset.theme = theme;
    $$('input[name="themeMode"]').forEach((radio) => { radio.checked = radio.value === theme; });
    if (persist) try { localStorage.setItem(THEME_KEY, theme); } catch { /* Mantem o tema nesta sessao. */ }
  }
  let savedTheme = 'light';
  try { const stored = localStorage.getItem(THEME_KEY); if (stored === 'light' || stored === 'dark') savedTheme = stored; } catch { /* Tema padrao. */ }
  applyTheme(savedTheme, false);
  $$('input[name="themeMode"]').forEach((radio) => radio.addEventListener('change', () => { if (radio.checked) applyTheme(radio.value); }));
  $('#accentColorValue').addEventListener('keydown', event => { if(event.key==='Enter'){event.preventDefault();applyHexColor();} });

  const WHEEL_IMAGE_KEY = 'malth-control-wheel-png-v1';
  const WHEEL_PRESET_KEY = 'malth-control-wheel-preset-v1';
  const wheelPresets = {
    default: { src: './steering-wheel.png', label: 'Volante padrão' },
    scania: { src: './assets/steering-scania.png', label: 'Volante Scania' },
    f1: { src: './assets/steering-f1.png', label: 'Volante Fórmula 1' },
  };
  let externalWheelImage = '';
  function displayWheelImage(preset) {
    const image = preset === 'external' ? externalWheelImage : wheelPresets[preset]?.src;
    if (!image) return;
    $('.wheel-illustration').src = image;
    $('#wheelImagePreview').src = image;
    $('#wheelImagePreset').value = preset;
    $('#wheelImagePreset option[value="external"]').disabled = !externalWheelImage;
    $('#wheelImageStatus').textContent = preset === 'external'
      ? 'PNG externo · salvo neste computador'
      : `${wheelPresets[preset].label} · incluído no aplicativo`;
  }
  function selectWheelPreset(preset) {
    try { localStorage.setItem(WHEEL_PRESET_KEY, preset); }
    catch { showToast('Não foi possível salvar o modelo neste computador.'); return; }
    displayWheelImage(preset);
  }
  try {
    const saved = localStorage.getItem(WHEEL_IMAGE_KEY);
    if (saved && saved.startsWith('data:image/png;base64,iVBORw0KGgo')) externalWheelImage = saved;
    const selected = localStorage.getItem(WHEEL_PRESET_KEY);
    const preset = wheelPresets[selected] || (selected === 'external' && externalWheelImage)
      ? selected : externalWheelImage ? 'external' : 'default';
    displayWheelImage(preset);
  } catch { /* Keep the original image. */ }
  $('#wheelImagePreset').addEventListener('change', event => selectWheelPreset(event.target.value));
  $('#chooseWheelImage').addEventListener('click', () => $('#wheelImageFile').click());
  $('#wheelImageFile').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Escolha um PNG de até 2 MB.');
      const bytes = new Uint8Array(await file.slice(0,8).arrayBuffer());
      if (![137,80,78,71,13,10,26,10].every((value,index) => bytes[index] === value)) throw new Error('Escolha uma imagem PNG válida.');
      const data = await new Promise((resolve,reject) => { const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Não foi possível ler a imagem.'));reader.readAsDataURL(file); });
      const png = 'data:image/png;base64,' + String(data).split(',')[1];
      await new Promise((resolve,reject) => { const img=new Image();img.onload=resolve;img.onerror=()=>reject(new Error('Não foi possível abrir esse PNG.'));img.src=png; });
      try { localStorage.setItem(WHEEL_IMAGE_KEY,png); } catch { throw new Error('Não há espaço para salvar esse PNG. Escolha uma imagem menor.'); }
      externalWheelImage = png;
      selectWheelPreset('external');
    } catch (error) { showToast(error.message); }
    finally { event.target.value=''; }
  });
  $('#resetWheelImage').addEventListener('click', () => {
    selectWheelPreset('default');
  });

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3000);
  }

  function markDirty() {
    ++profileRevision;
    dirty = true;
    $('#saveState').textContent = 'Alterações pendentes';
    $('#saveState').classList.add('is-dirty');
  }

  function updateRangeFill(input) {
    if (input.type !== 'range') return;
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const value = Number(input.value || 0);
    const progress = max === min ? 0 : ((value - min) / (max - min)) * 100;
    input.style.setProperty('--range-progress', `${Math.max(0, Math.min(100, progress))}%`);
  }

  function renderGainControls() {
    ['forceEffects', 'filterEffects'].forEach((group) => {
      const root = $(`#${group}`);
      root.replaceChildren();
      effectOptions.filter((effect) => effect.group === group).forEach((effect) => {
        const card = document.createElement('section');
        card.className = 'panel effect-card';
        card.innerHTML = `<div class="effect-head"><span>${effect.name}</span><span><b data-value="${effect.force}"></b>%</span></div><input class="range-input" type="range" min="0" max="100" data-setting="${effect.force}" aria-label="${effect.name}">`;
        if (effect.adjustment) card.innerHTML += `<div class="effect-secondary" title="0% responde na hora. Mais filtro deixa a força mais lisa, com um pouco mais de atraso."><span>${effect.label}</span><span><b data-value="${effect.adjustment}"></b>%</span></div><input class="range-input" type="range" min="0" max="100" data-setting="${effect.adjustment}" aria-label="${effect.label} ${effect.name}">`;
        if (effect.hint) {
          const note = document.createElement('p');
          note.className = 'effect-hint';
          note.textContent = effect.hint;
          card.append(note);
        }
        root.append(card);
      });
    });
  }

  function curvePoint(preset, percent) {
    const x = percent / 100;
    const y = preset === 'smooth' ? x * x * (3 - 2 * x) : preset === 'progressive' ? x * x : x;
    return Math.round(1023 * y);
  }

  function updateCurvePreset() {
    const select = $('#curvePreset');
    const handbrake = curvePedal === 'handbrake';
    select.disabled = handbrake;
    select.value = handbrake ? 'linear' : ['linear', 'progressive', 'smooth'].find(preset =>
      Array.from({ length: 10 }, (_, i) => (i + 1) * 10).every(percent =>
        Number(activeProfile.settings[pointKey(curvePedal, percent)]) === curvePoint(preset, percent))) || 'custom';
  }

  function renderBrakeLinearity() {
    const root = $('#linearityRows');
    root.replaceChildren();
    if (curvePedal === 'handbrake') return;
    for (let percent = 10; percent <= 100; percent += 10) {
      const key = pointKey(curvePedal, percent);
      const row = document.createElement('div');
      row.className = 'linearity-row';
      row.innerHTML = `<span>${percent}%</span><input class="range-input" type="range" min="0" max="1023" step="1" data-setting="${key}" aria-label="Conversão do pedal em ${percent}%"><output data-value="${key}"></output><button class="curve-nudge" type="button" data-nudge="-1" data-target="${key}" aria-label="Diminuir ${percent}%">‹</button><button class="curve-nudge" type="button" data-nudge="1" data-target="${key}" aria-label="Aumentar ${percent}%">›</button>`;
      root.append(row);
    }
  }

  function drawBrakeCurve() {
    const coordinates = [];
    for (let percent = 0; percent <= 100; percent += 10) {
      const setting = curvePedal === "handbrake" ? Math.round(percent * 1023 / 100) : activeProfile.settings[pointKey(curvePedal, percent)];
      const value = percent === 0 ? 0 : Math.round(Math.max(0, Math.min(1023, Number(setting) || 0)));
      const x = 42 + (percent / 100) * 218;
      const y = 210 - (value / 1023) * 195;
      coordinates.push({ x, y, value });
    }
    $('#brakeCurvePath').setAttribute('d', coordinates.map(({ x, y }, index) => `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' '));
    $('#brakeCurvePoints').innerHTML = coordinates.map(({ x, y }) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2"></circle>`).join('');
  }

  function nearestShifterGear(position) {
    if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return null;
    const settings = activeProfile.settings;
    const lowY = Number(settings.yLowCfg), highY = Number(settings.yHighCfg);
    if (position.y > lowY && position.y < highY) return null;
    const column = (x) => x <= Number(settings.xLowCfg) ? 0 : x <= Number(settings.xMidCfg) ? 1 : x <= Number(settings.xHighCfg) ? 2 : 3;
    const liveColumn = column(position.x), bottom = position.y >= highY;
    const distances = [];
    shifterGearList().forEach((gear) => {
      const x = Number(activeProfile.settings[`gear${gear}XCfg`]);
      const y = Number(activeProfile.settings[`gear${gear}YCfg`]);
      if (column(x) !== liveColumn || (bottom ? y < highY : y > lowY)) return;
      const distance = Math.hypot((position.x - x) / 1023, (position.y - y) / 1023);
      distances.push({ gear, distance });
    });
    distances.sort((a, b) => a.distance - b.distance);
    const [nearest, runnerUp] = distances;
    const gear = nearest && !runnerUp ? nearest.gear : null;
    // Prévia local do G27/G29: mesma regra do firmware (6ª + botão = ré).
    return gear === '6' && isG27Mode() && reverseButtonState() === true ? 'R' : gear;
  }

  function updateSequentialGear(position) {
    if (!position || !Number.isFinite(position.y)) return;
    const firstThreshold = Number(activeProfile.settings.yLowCfg);
    const secondThreshold = Number(activeProfile.settings.yHighCfg);
    const lowThreshold = Math.min(firstThreshold, secondThreshold);
    const highThreshold = Math.max(firstThreshold, secondThreshold);
    const direction = position.y <= lowThreshold ? 1 : position.y >= highThreshold ? -1 : 0;
    if (direction === 0) {
      sequentialShiftDirection = 0;
      return;
    }
    if (sequentialShiftDirection) return;
    sequentialShiftDirection = direction;
    sequentialGear = window.MalthShifterMath.step(sequentialGear, direction > 0 ? 1 : 2);
  }

  function renderShifterPosition() {
    const point = $('#shifterPoint');
    const xReadout = $('#shifterXReadout');
    const yReadout = $('#shifterYReadout');
    const gate = $('#shifterGate');
    const settings = activeProfile.settings;
    const showButtons = settings.showMatrixCfg === true;
    const shifterEnabled = settings.enableShifterCfg !== false;
    $('[data-setting="enableShifterCfg"]').checked = shifterEnabled;
    $('.shifter-console-panel').inert = !shifterEnabled && !showButtons;
    $('.shifter-console-panel').classList.toggle('is-disabled', !shifterEnabled && !showButtons);
    $('#calibrateButton').disabled = !shifterEnabled;
    $('.shifter-layout').classList.toggle('is-buttons', showButtons);
    $('[data-setting="shifterModeCfg"]').value = showButtons ? 'buttons' : String(settings.shifterModeCfg);
    if (showButtons) {
      shifterCalibrationMode = false;
      const count = matrixKeys.filter((key) => key.classList.contains('is-pressed')).length;
      $('#currentGear').textContent = matrixButtonMask === null ? '—' : String(count);
      $('#shifterModeHint').textContent = 'Botões pressionados · matriz 4×4';
      return;
    }
    const isG27 = String(settings.shifterModeCfg) === '2';
    const isHShifter = String(settings.shifterModeCfg) === '1' || isG27;
    const isSequential = !isHShifter;
    if (isSequential && shifterCalibrationMode) shifterCalibrationMode = false;
    const consolePanel = $('.shifter-console-panel');
    const modePanel = $('.shifter-mode-panel');
    consolePanel.classList.toggle('is-calibrating', shifterCalibrationMode);
    consolePanel.classList.toggle('is-sequential', isSequential);
    modePanel.classList.toggle('is-sequential', isSequential);
    consolePanel.classList.toggle('is-g27', isG27);
    modePanel.classList.toggle('is-g27', isG27);
    const reverse = reverseButtonState();
    $('#shifterModeHint').textContent = !shifterEnabled ? 'Câmbio desabilitado · salve para aplicar ao Arduino' : isSequential
      ? 'Prévia local · R ↔ N ↔ 1…7 · jogo controla a marcha'
      : isG27 ? `Ré na posição da 6ª · botão da ré: ${reverse === null ? 'sem leitura' : reverse ? 'pressionado' : 'solto'}`
      : 'Movimento X/Y · configure cada marcha';
    $('#mapYTopLabel').textContent = isSequential ? 'Frente' : 'Y max';
    $('#mapYBottomLabel').textContent = isSequential ? 'Trás' : 'Y min';
    gate.setAttribute('aria-label', isSequential ? 'Eixo Y do câmbio sequencial' : 'Mapa X/Y do câmbio');
    const hasLivePosition = shifterEnabled && latestShifterPosition && Number.isFinite(latestShifterPosition.y) &&
      (isSequential || Number.isFinite(latestShifterPosition.x));
    let activeGear = isHShifter
      ? nearestShifterGear(hasLivePosition ? latestShifterPosition : null)
      : sequentialGear === 8 ? 'R' : sequentialGear > 0 ? String(sequentialGear) : null;
    if (nativeDeviceConnected && nativeState && performance.now() - nativeStateTime < 1500 && !dirty) {
      activeGear = nativeState.gear === 8 ? 'R' : nativeState.gear ? String(nativeState.gear) : null;
    }
    if (!shifterEnabled) activeGear = null;
    const guidePositions = {
      xHighGuide: ['left', settings.xHighCfg],
      xMidGuide: ['left', settings.xMidCfg],
      xLowGuide: ['left', settings.xLowCfg],
      yHighGuide: ['top', settings.yHighCfg],
      yLowGuide: ['top', settings.yLowCfg],
    };
    const {x: xRange, y: yRange} = isHShifter ? settings.shifterAxisRangesCfg : {};
    const xPercent = value => window.MalthShifterMath.axisPercent(value, xRange?.min ?? 0, xRange?.max ?? 1023);
    const yPercent = value => window.MalthShifterMath.axisPercent(value, yRange?.max ?? 0, yRange?.min ?? 1023);
    Object.entries(guidePositions).forEach(([id, [axis, value]]) => {
      $(`#${id}`).style[axis] = `${axis === 'left' ? xPercent(value) : yPercent(value)}%`;
    });
    const columns = [0, settings.xLowCfg, settings.xMidCfg, settings.xHighCfg, 1023].map(xPercent);
    const rows = [yPercent(0), yPercent(settings.yLowCfg), yPercent(settings.yHighCfg), yPercent(1023)];
    if (hasLivePosition) {
      point.style.setProperty('--map-x', `${isSequential ? 50 : xPercent(latestShifterPosition.x)}%`);
      point.style.setProperty('--map-y', `${yPercent(latestShifterPosition.y)}%`);
      xReadout.textContent = isSequential ? '—' : String(latestShifterPosition.x);
      yReadout.textContent = String(latestShifterPosition.y);
      point.classList.add('is-live');
      point.title = isSequential
        ? `Eixo Y do câmbio: ${latestShifterPosition.y}`
        : `Sensores: X ${latestShifterPosition.x}, Y ${latestShifterPosition.y}`;
    } else {
      point.style.removeProperty('--map-x');
      point.style.removeProperty('--map-y');
      xReadout.textContent = '—';
      yReadout.textContent = '—';
      point.classList.remove('is-live');
      point.title = isSequential ? 'Aguardando o eixo Y do câmbio' : 'Aguardando os eixos X/Y do câmbio';
    }
    gate.classList.toggle('is-calibrating', shifterCalibrationMode);
    $('#shifterCaptureControls').hidden = !shifterCalibrationMode;
    axisControls.forEach(({button, axis, endpoint, key, output}) => {
      const draft = shifterAxisDraft.get(axis);
      button.hidden = !shifterCalibrationMode;
      button.classList.toggle('is-captured', draft ? Object.hasOwn(draft, endpoint) : capturedShifterAxes.has(axis));
      const display = String(draft?.[endpoint] ?? settings.shifterAxisRangesCfg[axis]?.[endpoint] ??
        (settings.shifterCapturedGears?.length ? settings[key] : '—'));
      if (output.textContent !== display) output.textContent = display;
    });
    $$('#shifterCaptureControls button').forEach(button=>{
      const done=capturedGears.has(button.dataset.gear);
      button.classList.toggle('is-captured',done);button.setAttribute('aria-label',`Registrar marcha ${button.dataset.gear}${done?' · registrada':''}`);
    });
    $$('.gear-cell', gate).forEach((cell) => {
      const gear = cell.dataset.gear;
      cell.textContent = ''; cell.tabIndex = -1;
      const px = Number(settings[`gear${gear}XCfg`]), py = Number(settings[`gear${gear}YCfg`]);
      const column = px <= settings.xLowCfg ? 0 : px <= settings.xMidCfg ? 1 : px <= settings.xHighCfg ? 2 : 3;
      const bottom = py >= settings.yHighCfg;
      // Hit areas and highlights share the adjustable blue XY boundaries.
      const [startY, endY] = bottom ? [rows[2], rows[3]] : [rows[0], rows[1]];
      cell.style.left = `${Math.min(columns[column], columns[column + 1])}%`;
      cell.style.width = `${Math.abs(columns[column + 1] - columns[column])}%`;
      cell.style.top = `${Math.min(startY, endY)}%`;
      cell.style.height = `${Math.abs(endY - startY)}%`;
      const modeDefaults = isG27 ? g27ShifterDefaults : shifterGearDefaults;
      const hasCustomPoint = activeProfile.settings[`gear${gear}XCfg`] !== modeDefaults[`gear${gear}XCfg`] ||
        activeProfile.settings[`gear${gear}YCfg`] !== modeDefaults[`gear${gear}YCfg`];
      // G27/G29: 6ª e ré dividem a mesma célula do mapa.
      cell.classList.toggle('is-active', isHShifter && (gear === activeGear || (isG27 && gear === '6' && activeGear === 'R')));
      if (gear === '6') cell.setAttribute('aria-label', isG27 ? 'Sexta marcha e ré' : 'Sexta marcha');
      cell.classList.toggle('is-captured', shifterCalibrationMode ? capturedGears.has(gear) : settings.shifterCapturedGears?.includes(gear) || hasCustomPoint);
    });
    $('#currentGear').textContent = activeGear || 'N';
    const calibrateButton = $('#calibrateButton');
    calibrateButton.classList.toggle('is-active', shifterCalibrationMode);
    calibrateButton.setAttribute('aria-pressed', String(shifterCalibrationMode));
    calibrateButton.textContent = shifterCalibrationMode ? 'Cancelar calibração' : 'Calibrar';
    const hint = $('#shifterCalibrationHint');
    hint.hidden = !shifterCalibrationMode;
    if (shifterCalibrationError) hint.textContent = shifterCalibrationError;
    else if (shifterAxisDraft.size) hint.textContent = 'Mova a alavanca até o outro extremo e capture-o.';
    else if (capturedShifterAxes.size && !capturedGears.size) hint.textContent = 'Clique em Concluir para salvar o curso ou registre as marchas.';
    else {
      const count = `(${capturedGears.size}/${shifterGearList().length})`;
      hint.textContent = `${capturedGears.size ? 'Registre cada marcha com a alavanca engatada' : 'Capture os extremos X/Y ou registre as marchas'} ${count}.${isG27 ? ' A ré usa a posição da 6ª.' : ''}`;
    }
  }

  function renderSteeringWheel() {
    const wheel = $('.wheel-illustration');
    const readout = $('#steeringReadout');
    if (!wheel || !readout) return;
    const axis = latestSteeringAxis;
    if (!Number.isFinite(axis)) {
      wheel.style.transform = 'rotate(0deg)';
      readout.textContent = '0°';
      return;
    }

    const centeredAxis = Math.max(-1, Math.min(1, axis)) - steeringCenterAxis;
    const availableRange = centeredAxis >= 0 ? 1 - steeringCenterAxis : steeringCenterAxis + 1;
    const normalized = availableRange > 0 ? Math.max(-1, Math.min(1, centeredAxis / availableRange)) : 0;
    const angle = Math.round(normalized * Number(activeProfile.settings.steeringAngleCfg) / 2);
    wheel.style.transform = `rotate(${angle}deg)`;
    readout.textContent = `${angle}°`;
  }

  function createMatrixButtons() {
    const grid = $('#matrixGrid');
    for (let index = 0; index < 16; ++index) {
      const key = document.createElement('div');
      key.className = 'matrix-key is-unavailable';
      key.dataset.matrixButton = String(index + 1);
      key.setAttribute('role', 'img');
      key.setAttribute('aria-label', `Botão ${index + 1}: aguardando leitura`);
      key.innerHTML = `<strong>${index + 1}</strong>`;
      grid.append(key);
      matrixKeys.push(key);
    }
  }

  function renderMatrixButtons(live, gamepad) {
    let mask = null;
    if (live && Number.isInteger(live.buttons)) mask = live.buttons;
    else if (gamepad && /malth/i.test(gamepad.id) && gamepad.buttons.length >= 16) {
      mask = Array.from(gamepad.buttons).slice(0, 16).reduce((bits, button, index) =>
        bits | ((button.pressed || button.value > 0.5) ? 1 << index : 0), 0);
    }
    const available = mask !== null;
    matrixButtonMask = mask;
    const label = available ? 'Conectado' : live ? 'Atualize o firmware do Leonardo' :
      nativeDeviceConnected ? 'Aguardando leitura' : 'Aguardando o volante';
    const rawMatrix = Number.isInteger(live?.buttons);
    const map = activeProfile.settings.buttonMap;
    const reading = `${mask}:${label}:${rawMatrix}:${map.join(',')}`;
    if (reading === lastMatrixReading) return;
    lastMatrixReading = reading;
    matrixKeys.forEach((key, index) => {
      const pressed = available && Boolean(mask & (1 << index));
      const caption = rawMatrix && map[index] !== index + 1 ? `${index + 1} → ${map[index]}` : String(index + 1);
      key.querySelector('strong').textContent = caption;
      key.title = rawMatrix ? `Entrada física ${index+1} · USB no perfil ${map[index]}` : `Botão USB ${index+1}`;
      const state = available ? pressed ? 'Pressionado' : 'Solto' : '—';
      key.classList.toggle('is-pressed', pressed);
      key.classList.toggle('is-unavailable', !available);
      key.setAttribute('aria-label', `${key.title}: ${available ? state.toLowerCase() : 'aguardando leitura'}`);
    });
    if (activeProfile.settings.showMatrixCfg === true) renderShifterPosition();
    $('#matrixConnection').classList.toggle('is-connected', available);
    $('#matrixConnectionLabel').textContent = label;
  }

  function updatePedalMeters() {
    const live = nativeDeviceConnected && performance.now() - nativeStateTime < 1500 ? nativeState : null;
    let gamepad = null;
    if (typeof navigator.getGamepads === 'function') {
      try {
        const connected = Array.from(navigator.getGamepads()).filter((candidate) => candidate?.connected);
        gamepad = connected.find((candidate) => /malth/i.test(candidate.id)) || null;
      } catch {
        gamepad = null;
      }
    }

    const identity = gamepad ? `${gamepad.index}:${gamepad.id}` : '';
    if (identity !== activeGamepadId) {
      activeGamepadId = identity;
      steeringCenterAxis = 0;
    }

    const steeringAxis = live ? live.steering / 32767 : gamepad ? Number(gamepad.axes[0]) : NaN;
    latestSteeringAxis = Number.isFinite(steeringAxis) ? steeringAxis : null;
    renderSteeringWheel();

    $$('[data-pedal-meter]').forEach((meter) => {
      const pedal = meter.dataset.pedalMeter;
      const enabledKey = { accel: 'enableAccelCfg', brake: 'enableBrakeCfg',
        clutch: 'enableClutchCfg', handbrake: 'enableHandbrakeCfg' }[pedal];
      const enabled = Boolean(activeProfile.settings[enabledKey]);
      meter.setAttribute('aria-disabled', String(!enabled));
      if (!enabled) {
        if (pedal === curvePedal) {
          $('#calibrationRange').textContent = 'Pedal desabilitado';
          for (const id of ['curveRawReadout','curveInputReadout','curveConvReadout','curveUsb']) $('#'+id).textContent='—';
          $('#brakeLivePoint').setAttribute('hidden','');
        }
        meter.firstElementChild.style.width = '0%';
        meter.setAttribute('aria-valuenow', '0');
        meter.title = 'Pedal desabilitado';
        return;
      }
      const axisIndex = pedalAxes[pedal];
      const axis = gamepad ? Number(gamepad.axes[axisIndex]) : NaN;
      let rawPercent = 0;
      if (Number.isFinite(axis)) {
        rawPercent = ((axis + 1) / 2) * 100;
      }
      const pedalIndex = ['accel', 'brake', 'clutch', 'handbrake'].indexOf(pedal);
      if (live) rawPercent = live.raw[pedalIndex] * 100 / 1023;
      // O Gamepad ja contem calibracao/curva HID; so telemetria fornece o bruto.
      const calibration = activeProfile.pedalCalibration[pedal];
      const min = Number(calibration.min);
      const max = Number(calibration.max);
      const rest = Math.round(min * 1023 / 100), pressed = Math.round(max * 1023 / 100);
      const start = rest + Math.round((pressed-rest)*activeProfile.settings[pedal+'DzBotCfg']/100);
      const end = pressed - Math.round((pressed-rest)*activeProfile.settings[pedal+'DzTopCfg']/100);
      const input = live ? window.MalthPedalMath.calibrated(live.raw[pedalIndex], start, end) : 0;
      const points = Array.from({length:10}, (_, i) => Math.round(Number(activeProfile.settings[pointKey(pedal, (i+1)*10)])));
      const output = live ? (pedal === 'handbrake' ? input : window.MalthPedalMath.brake(input, points)) : rawPercent * 1023 / 100;
      const fill = output * 100 / 1023;
      if (pedal === curvePedal) {
        const recent = pedalSamples.filter(s => performance.now()-s.time < 350).map(s => s.raw[pedalIndex]);
        $('#calibrationRange').textContent = `Curso ${rest} → ${pressed} · Oscilação: ${live && recent.length >= 3 ? Math.max(...recent)-Math.min(...recent) : '—'}`;
        $('#curveUsb').textContent = Number.isFinite(axis) ? String(Math.round((axis+1)*1023/2)) : '—';
        $('#curveRawReadout').textContent = live ? String(live.raw[pedalIndex]) : '—';
        $('#curveInputReadout').textContent = live ? String(input) : '—';
        $('#curveConvReadout').textContent = live ? String(output) : '—';
        $('#brakeLivePoint').toggleAttribute('hidden', !live);
        if (live) { $('#brakeLivePoint').setAttribute('cx', 42 + input / 1023 * 218); $('#brakeLivePoint').setAttribute('cy', 210 - output / 1023 * 195); }
      }
      meter.firstElementChild.style.width = `${fill}%`;
      meter.setAttribute('aria-valuenow', String(Math.round(fill)));
      meter.title = live ? `Leitura bruta: ${live.raw[pedalIndex]}` : gamepad ? `Eixo ${axisIndex} do controle USB` : 'Aguardando controle USB';
    });

    const xAxis = live ? live.raw[4] / 1023 * 2 - 1 : gamepad ? Number(gamepad.axes[shifterAxes.x]) : NaN;
    const yAxis = live ? live.raw[5] / 1023 * 2 - 1 : gamepad ? Number(gamepad.axes[shifterAxes.y]) : NaN;
    latestShifterPosition = Number.isFinite(xAxis) || Number.isFinite(yAxis)
      ? {
        x: Number.isFinite(xAxis) ? Math.round(((xAxis + 1) / 2) * 1023) : null,
        y: Number.isFinite(yAxis) ? Math.round(((yAxis + 1) / 2) * 1023) : null,
      }
      : null;
    if (activeProfile.settings.enableShifterCfg === false) {
      sequentialGear = 0; sequentialShiftDirection = 0;
    } else if (String(activeProfile.settings.shifterModeCfg) === '0') {
      if (live && !dirty) sequentialGear = live.gear;
      else updateSequentialGear(latestShifterPosition);
    }
    renderShifterPosition();

    renderMatrixButtons(live, gamepad);

    const status = $('#connectionStatus');
    const connected = Boolean(gamepad) || nativeDeviceConnected;
    const label = nativeDeviceConnected ? 'Conectado' : gamepad ? 'Direção USB · conectando FFB' :
      typeof navigator.getGamepads === 'function' ? 'Aguardando controle' : 'Leitura USB indisponível';
    $('#connectButton').classList.toggle('is-connected', nativeDeviceConnected);
    if (label !== lastConnectionLabel) {
      status.textContent = label;
      $('#connectionDetails').textContent = label;
      lastConnectionLabel = label;
    }
    requestAnimationFrame(updatePedalMeters);
  }

  function renderProfiles() {
    const selector = $('#profileSelect');
    selector.replaceChildren();
    profiles.forEach((profile) => {
      const option = document.createElement('option');
      option.value = profile.id;
      option.textContent = profile.name;
      selector.append(option);
    });
    selector.value = activeProfile.id;
    selector.title = activeProfile.name;
    const profileInfo = $('#infoProfile');
    if (profileInfo) profileInfo.textContent = activeProfile.name;
  }

  function renderSteeringAngle() {
    const angle = activeProfile.settings.steeringAngleCfg;
    $('#steeringAngleValue').textContent = `${angle}°`;
    $('#steeringAngleValue').title = `Curso total: ${angle}°. Limite por lado: ${angle / 2}°. Batentes sem antecipação requerem firmware 0.1.4.`;
  }

  function renderSettings() {
    $('#ffbPreset').value = String(activeProfile.settings.ffbPresetCfg || 'Manual');
    // O projeto usa a BTS7960 e encoder A/B, sem indice Z.
    activeProfile.settings.hbridgeCfg = 'BTS7960';
    activeProfile.settings.useIndexCfg = false;
    clampSteeringAngle(activeProfile.settings);
    $('#steeringRange').value = activeProfile.settings.steeringAngleCfg;
    updateRangeFill($('#steeringRange'));

    $$('[data-setting]').forEach((input) => {
      const value = activeProfile.settings[input.dataset.setting];
      if (value === undefined) return;
      if (input.closest('.threshold-slider')) {
        const range = String(activeProfile.settings.shifterModeCfg) === '0'
          ? null : activeProfile.settings.shifterAxisRangesCfg[input.dataset.setting[0]];
        input.min = range ? Math.min(range.min, range.max, Number(value)) : 0;
        input.max = range ? Math.max(range.min, range.max, Number(value)) : 1023;
      }
      if (input.type === 'checkbox') input.checked = Boolean(value);
      else input.value = value;
      updateRangeFill(input);
      if (input.closest('.gain-row')) input.closest('.gain-row').querySelector('output').textContent = `${value}%`;
    });

    $$('[data-capture-pedal]').forEach((button) => {
      const pedal = button.dataset.capturePedal;
      const enabledKey = {accel:'enableAccelCfg',brake:'enableBrakeCfg',clutch:'enableClutchCfg',handbrake:'enableHandbrakeCfg'}[pedal];
      button.disabled = Boolean(enabledKey && !activeProfile.settings[enabledKey]);
    });
    $$('.optional-pedal').forEach((row) => {
      const enabledKey = {accel:'enableAccelCfg',brake:'enableBrakeCfg',clutch:'enableClutchCfg',handbrake:'enableHandbrakeCfg'}[row.dataset.pedal];
      row.classList.toggle('is-enabled', Boolean(activeProfile.settings[enabledKey]));
    });
    $$('[data-value]').forEach((element) => {
      const value = activeProfile.settings[element.dataset.value];
      const rangeWithoutCapture = ['xMinCfg','xMaxCfg','yMinCfg','yMaxCfg'].includes(element.dataset.value) && !(activeProfile.settings.shifterCapturedGears || []).length;
      element.textContent = rangeWithoutCapture || value === undefined || value === '' ? '—' : String(value);
    });
    renderSteeringAngle();
    $('#desktopEffectStatus').textContent = effectTypeLabels[activeProfile.settings.effectTypeCfg] || 'Desligado';
    renderDriveMode();
    $('#deadStart').value = activeProfile.settings[curvePedal+'DzBotCfg'];
    $('#deadEnd').value = activeProfile.settings[curvePedal+'DzTopCfg'];
    $('#undoCapture').disabled = !previousCaptures.has(activeProfile.pedalCalibration[curvePedal]);
    $('#linearityPanel').classList.toggle('handbrake-editor', curvePedal === 'handbrake');
    updateCurvePreset();
    drawBrakeCurve();
    renderShifterPosition();
    $('#deleteProfile').disabled = Boolean(activeProfile.base);
    renderProfiles();
  }

  function renderDriveMode() {
    $('#driveModeNote').textContent = activeProfile.settings.driveModeCfg === '1PWM + 1DIR'
      ? 'D8: habilitação · D9: PWM · D10: direção. Requer firmware 0.1.2.'
      : 'D8: habilitação comum · D9/D10: PWM.';
  }

  function persistProfiles() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
      localStorage.setItem(ACTIVE_PROFILE_KEY, activeProfile.id);
      dirty = false;
      $('#saveState').textContent = '';
      $('#saveState').classList.remove('is-dirty');
      return true;
    } catch {
      showToast('Não foi possível salvar o perfil neste computador.');
      return false;
    }
  }

  function validButtonMap(map) {
    return Array.isArray(map) && map.length === 16 && new Set(map).size === 16 &&
      map.every(n => Number.isInteger(n) && n >= 1 && n <= 16);
  }
  function validCalibration() {
    const settings=activeProfile.settings;
    if (!validButtonMap(settings.buttonMap)) {
      showToast('Mapa de botões inválido.'); return false;
    }
    if (shifterCalibrationMode) {
      if (shifterAxisDraft.size) {
        showToast('Capture o outro extremo do eixo antes de concluir.'); return false;
      }
      if (capturedGears.size ? capturedGears.size !== shifterGearList().length : !capturedShifterAxes.size) {
        showToast('Capture um par Mín/Máx ou conclua o registro de todas as marchas.'); return false;
      }
    }
    if (shifterCalibrationError) { showToast(shifterCalibrationError); return false; }
    for (const [pedal, values] of Object.entries(activeProfile.pedalCalibration)) {
      if (!Number.isFinite(values.min) || !Number.isFinite(values.max) ||
        values.min < 0 || values.min > 100 || values.max < 0 || values.max > 100 || Math.round(values.min * 1023 / 100) === Math.round(values.max * 1023 / 100)) {
        const label = ({ accel: 'acelerador', brake: 'freio', clutch: 'embreagem', handbrake: 'freio de mão' })[pedal];
        showToast(`No ${label}, capture leituras diferentes com o pedal solto e pressionado.`);
        return false;
      }
    }
    for (const pedal of ['accel','brake','clutch','handbrake']) {
      const bottom=settings[pedal+'DzBotCfg'], top=settings[pedal+'DzTopCfg'];
      const calibration=activeProfile.pedalCalibration[pedal];
      const rest=Math.round(calibration.min*1023/100), pressed=Math.round(calibration.max*1023/100);
      if (![bottom,top].every(n=>Number.isInteger(n)&&n>=0) || bottom+top>=100 ||
          rest+Math.round((pressed-rest)*bottom/100)===pressed-Math.round((pressed-rest)*top/100)) {
        showToast('Confira as zonas mortas e o curso do pedal.'); return false;
      }
      if (pedal === 'handbrake') continue;
      let previous = 0;
    for (let percent=10; percent<=100; percent+=10) {
      const point=Number(activeProfile.settings[pointKey(pedal,percent)]);
      if (!Number.isFinite(point) || point<previous || point>1023) {
        showToast('A curva do pedal deve crescer de 0 a 1023, sem pontos em ordem inversa.');
        return false;
      }
      previous=point;
    }
    }
    return true;
  }

  async function sendActiveProfileToDevice(persist = false, profile = activeProfile) {
    const revision = ++profileRevision;
    if (!nativeDeviceConnected || typeof window.malthDesktop?.sendProfile !== 'function') return null;
    try {
    $('#saveState').textContent = 'Enviando ao Arduino…';
    const result = await window.malthDesktop.sendProfile({
      name: profile.name,
      settings: clone(profile.settings),
      pedalCalibration: clone(profile.pedalCalibration),
    }, { persist });
    if (revision === profileRevision && !dirty) {
      $('#saveState').textContent = !result?.applied ? 'Perfil local · não aplicado' :
        result.persisted ? 'Salvo no Arduino' : 'Aplicado ao Arduino';
    }
    return result;
    } catch (error) {
      if (revision === profileRevision && !dirty) $('#saveState').textContent = 'Perfil local · não aplicado';
      showToast(userErrorMessage(error));
      return null;
    }
  }

  $('#aboutAppVersion').textContent = $('#appVersion').textContent.replace(/^v/, '');

  window.malthDesktop?.onDeviceState((event) => {
    const revision = ++profileRevision;
    nativeDeviceConnected = event.state === 'connected';
    $('#detectedFirmware').textContent = nativeDeviceConnected && typeof event.firmware === 'string'
      ? event.firmware : 'Aguardando conexão';
    if (event.lastFailure) {
      $('#connectionFailure').hidden = false;
      $('#connectionFailure').textContent = `Última falha: ${event.lastFailure}`;
    }
    if (event.state === 'connected' && event.ffbAuto === true) {
      if (!dirty) {
        $('#saveState').textContent = 'Perfil da placa em uso';
        if (event.canCheck && window.malthDesktop?.checkProfile) {
          const display = text => {
            if (!dirty && revision === profileRevision) $('#saveState').textContent = text;
          };
          window.malthDesktop.checkProfile(clone(activeProfile)).then(matches =>
            display(matches ? 'Perfil conferido' : 'Perfil diferente na placa')
          ).catch(() => display('Perfil não conferido'));
        }
      }
    } else if (event.state === 'connected') {
      // Reconnect with saved values; keep any unsaved draft visible for editing.
      const saved = profiles.find((profile) => profile.id === activeProfile.id);
      sendActiveProfileToDevice(false, saved || profiles.find((profile) => profile.base) || profiles[0]);
    }
    if (!nativeDeviceConnected) {
      nativeState = null; pedalSamples.length = 0;
      renderCenterWarning(false);
      if (!dirty) $('#saveState').textContent = 'Sem conexão';
    }
    renderMotorState();
    if (event.state === 'error') showToast(`USB: ${event.detail || 'não foi possível comunicar com o Arduino.'}`);
  });

  // A placa reiniciou em uso: a força fica desligada até alguém confirmar o centro.
  // A espera ignora o instante normal entre trocar o CPR e recentralizar.
  let centerMissingSince = 0, centerWarning = false;
  function renderCenterWarning(missing) {
    centerMissingSince = missing ? centerMissingSince || performance.now() : 0;
    const warn = missing && performance.now() - centerMissingSince > 1500;
    if (warn === centerWarning) return;
    centerWarning = warn;
    $('#centerButton').classList.toggle('needs-center', warn);
    $('#centerButton').textContent = warn ? 'Centralizar para religar a força' : 'Centralizar';
    if (warn) showToast('A placa reiniciou e a força está desligada. Deixe o volante reto e clique em Centralizar.');
  }

  function renderMotorState() {
    $('#motorState').textContent = !nativeDeviceConnected ? 'Aguardando conexão' :
      !nativeState ? 'Aguardando estado do Arduino' :
      !nativeState.centered ? 'Centralização necessária' :
      nativeState.armed ? 'Permissão local ativa · jogo pode pausar' :
      'Force Feedback bloqueado localmente';
  }
  window.malthDesktop?.onDeviceMessage((message) => {
    if (message.type !== 'state' || !Array.isArray(message.raw) || message.raw.length !== 6 ||
        message.raw.some((value) => !Number.isInteger(value) || value < 0 || value > 1023) ||
        !Number.isInteger(message.steering) || Math.abs(message.steering) > 32767 ||
        !Number.isInteger(message.gear) || message.gear < 0 || message.gear > 8 ||
        (message.buttons !== undefined && (!Number.isInteger(message.buttons) || message.buttons < 0 || message.buttons > 65535)) ||
        (message.rev !== undefined && message.rev !== 0 && message.rev !== 1)) return;
    nativeState = message; nativeStateTime = performance.now();
    pedalSamples.push({time:nativeStateTime, raw:message.raw.slice(0,4)});
    if (pedalSamples.length > 5) pedalSamples.shift();
    steeringCenterAxis = 0;
    renderMotorState();
    renderCenterWarning(message.centered === 0);
  });

  async function saveCurrentProfile() {
    if (!validCalibration()) return false;
    const current = profiles.find((profile) => profile.id === activeProfile.id);
    if (current) {
      current.name = activeProfile.name;
      current.settings = clone(activeProfile.settings);
      current.pedalCalibration = clone(activeProfile.pedalCalibration);
    }
    if (persistProfiles()) {
      clearShifterCalibration();
      const result = await sendActiveProfileToDevice(true);
      if (dirty) return false;
      if (!result?.persisted) {
        $('#saveState').textContent = 'Salvo só no computador';
        if (nativeDeviceConnected) { renderSettings(); return false; }
        showToast('Salvo só no computador');
      } else showToast('Salvo no Arduino');
    }
    renderSettings();
    return !dirty;
  }

  function switchProfile(profile) {
    if (dirty && !window.confirm('Há alterações sem salvar. Descartá-las?')) {
      renderProfiles();
      return;
    }
    activeProfile = clone(profile);
    try { localStorage.setItem(ACTIVE_PROFILE_KEY, activeProfile.id); } catch { /* Selection remains valid in memory. */ }
    clearShifterCalibration();
    dirty = false;
    $('#saveState').textContent = '';
    $('#saveState').classList.remove('is-dirty');
    renderSettings();
    sendActiveProfileToDevice();
  }

  function activateTab(tabName) {
    $$('.tab').forEach((tab) => {
      const active = tab.dataset.tab === tabName;
      tab.classList.toggle('is-active', active);
      if (active) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
    $$('.page').forEach((page) => page.classList.toggle('is-active', page.id === `page-${tabName}`));
  }

  function capturePedalEndpoint(button) {
    const { capturePedal: pedal, endpoint } = button.dataset;
    const axis = ['accel','brake','clutch','handbrake'].indexOf(pedal);
    const samples = pedalSamples.filter(sample => performance.now()-sample.time < 350)
      .map(sample => sample.raw[axis]).sort((a,b) => a-b);
    if (samples.length < 3 || samples[samples.length-1]-samples[0] > 8) {
      showToast('Mantenha o pedal parado no extremo e capture novamente.'); return;
    }
    const value = Math.round(samples[Math.floor(samples.length/2)] * 10000 / 1023) / 100;
    const calibration = activeProfile.pedalCalibration[pedal];
    const other = endpoint === 'min' ? calibration.max : calibration.min;
    const valid = Math.round(value * 1023 / 100) !== Math.round(other * 1023 / 100);
    if (!valid) { showToast('Os dois extremos coincidem.'); return; }
    previousCaptures.set(calibration, {...calibration});
    calibration[endpoint] = value;
    renderSettings();
    markDirty();
  }

  function captureShifterGear(cell) {
    if (!shifterCalibrationMode) {
      showToast('Clique em Calibrar antes de registrar as posições das marchas.');
      return;
    }
    if (!['1', '2'].includes(String(activeProfile.settings.shifterModeCfg))) {
      showToast('Selecione H-Shifter ou G27/G29 para calibrar as posições.');
      return;
    }
    if (!latestShifterPosition || !Number.isFinite(latestShifterPosition.x) || !Number.isFinite(latestShifterPosition.y)) {
      showToast('Os eixos X/Y do câmbio não estão disponíveis no controle conectado.');
      return;
    }
    const gear = cell.dataset.gear;
    if (!shifterGearList().includes(gear)) return; // G27/G29: 7 e R não têm posição própria.
    if (!capturedGears.size) activeProfile.settings.shifterCapturedGears = [];
    activeProfile.settings[`gear${gear}XCfg`] = latestShifterPosition.x;
    activeProfile.settings[`gear${gear}YCfg`] = latestShifterPosition.y;
    capturedGears.add(gear);
    activeProfile.settings.shifterCapturedGears = [...new Set([...(activeProfile.settings.shifterCapturedGears || []),gear])];
    const points = activeProfile.settings.shifterCapturedGears.map(g=>({x:activeProfile.settings[`gear${g}XCfg`],y:activeProfile.settings[`gear${g}YCfg`]}));
    Object.assign(activeProfile.settings,{xMinCfg:Math.min(...points.map(p=>p.x)),xMaxCfg:Math.max(...points.map(p=>p.x)),yMinCfg:Math.min(...points.map(p=>p.y)),yMaxCfg:Math.max(...points.map(p=>p.y))});
    shifterCalibrationError = '';
    const total = shifterGearList().length;
    if (points.length === total) {
      const calibrate = isG27Mode() ? window.MalthShifterMath.calibrateG27 : window.MalthShifterMath.calibrate;
      try { Object.assign(activeProfile.settings, calibrate(activeProfile.settings)); }
      catch(error) { shifterCalibrationError=error.message; }
    }
    renderSettings();
    markDirty();
    showToast(shifterCalibrationError || (points.length === total ? `${total}/${total} registradas. Linhas X/Y ajustadas. Clique em Concluir para salvar.` : `Marcha ${gear}: X ${latestShifterPosition.x}, Y ${latestShifterPosition.y}.`));
  }

  function clearShifterCalibration() {
    shifterCalibrationMode = false;
    shifterCalibrationError = '';
    shifterCalibrationBackup = null;
    capturedGears.clear();
    shifterAxisDraft.clear();
    capturedShifterAxes.clear();
  }

  function captureShifterAxis(button) {
    if (!shifterCalibrationMode || activeProfile.settings.enableShifterCfg === false) return;
    const { captureAxis: axis, endpoint } = button.dataset;
    const value = latestShifterPosition?.[axis];
    if (!Number.isInteger(value) || value < 0 || value > 1023) {
      showToast(`Aguardando a leitura do eixo ${axis.toUpperCase()} do câmbio.`);
      return;
    }
    const range = { ...shifterAxisDraft.get(axis), [endpoint]: value };
    shifterAxisDraft.set(axis, range);
    if (range.min === undefined || range.max === undefined) {
      renderShifterPosition();
      showToast(`Eixo ${axis.toUpperCase()}: capture agora o outro extremo.`);
      return;
    }
    const math = window.MalthShifterMath;
    if (!math.validAxisRange(range)) {
      renderShifterPosition();
      showToast(`Eixo ${axis.toUpperCase()}: capture dois extremos separados por pelo menos ${math.minAxisSpan} contagens.`);
      return;
    }
    const settings = activeProfile.settings;
    const previousRange = settings.shifterAxisRangesCfg[axis];
    const initial = previousRange ? math.fitAxis(axis, previousRange, isG27Mode()) : (isG27Mode() ? g27ShifterDefaults : hShifterDefaults);
    const fitted = math.fitAxis(axis, range, isG27Mode());
    // Zonas personalizadas e marchas registradas continuam nos valores brutos do sensor.
    if (!settings.shifterCapturedGears?.length && Object.keys(fitted).every(key => Number(settings[key]) === initial[key])) {
      Object.assign(settings, fitted);
    }
    settings.shifterAxisRangesCfg[axis] = range;
    shifterAxisDraft.delete(axis);
    capturedShifterAxes.add(axis);
    markDirty();
    renderSettings();
    showToast(`Eixo ${axis.toUpperCase()} calibrado. Clique em Concluir para salvar.`);
  }

  function createProfile() {
    const profile = {
      id: `pro-${Math.random().toString(36).slice(2)}`,
      name: `Perfil ${profiles.length + 1}`,
      variant: 'pro',
      settings: clone(activeProfile.settings),
      pedalCalibration: clone(activeProfile.pedalCalibration),
      base: false,
    };
    profiles.push(profile);
    activeProfile = clone(profile);
    capturedGears.clear();
    renderSettings();
    markDirty();
    showToast(`Perfil ${profile.name} criado.`);
  }

  function openProfileNameDialog() {
    const input = $('#profileNameInput');
    input.value = activeProfile.name;
    input.removeAttribute('aria-invalid');
    $('#profileNameError').hidden = true;
    $('#profileNameDialog').showModal();
    input.focus();
    input.select();
  }

  function saveProfileName(event) {
    event.preventDefault();
    const input = $('#profileNameInput');
    const name = input.value.trim();
    const error = $('#profileNameError');
    const fail = (message) => {
      error.textContent = message;
      error.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    };
    if (!name || name.length > 48) {
      fail('Digite um nome de 1 a 48 caracteres.');
      return;
    }
    // Renomear e uma operacao local. Preservar configuracoes ainda nao salvas,
    // o estado dirty e a sessao do motor, sem reenviar o perfil ao Arduino.
    const renamed = profiles.map((profile) => profile.id === activeProfile.id ? { ...profile, name } : profile);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(renamed)); }
    catch { fail('Não foi possível salvar o nome neste computador.'); return; }
    profiles = renamed;
    activeProfile.name = name;
    renderProfiles();
    $('#profileNameDialog').close();
    showToast('Salvo');
  }

  function deleteProfile() {
    if (activeProfile.base) return;
    if (!window.confirm(`Excluir o perfil "${activeProfile.name}"? As calibrações dele também serão apagadas.`)) return;
    profiles = profiles.filter((profile) => profile.id !== activeProfile.id);
    activeProfile = clone(profiles.find((profile) => profile.base) || profiles[0]);
    capturedGears.clear();
    dirty = false;
    const saved = persistProfiles();
    renderSettings();
    if (saved) showToast('Perfil removido.');
  }

  function exportProfile() {
    if (!validCalibration()) return;
    const payload = {
      schemaVersion: 2,
      product: 'Malth Pro',
      exportedAt: new Date().toISOString(),
      profile: {
        name: activeProfile.name,
        settings: activeProfile.settings,
        pedalCalibration: activeProfile.pedalCalibration,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeProfile.name.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}-pro.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Perfil exportado em JSON.');
  }

  function importProfile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const payload = JSON.parse(String(reader.result));
        const candidate = payload.profile || payload;
        if (!candidate || !candidate.settings || typeof candidate.settings !== 'object' ||
          (candidate.variant && !['pro', 'm3'].includes(candidate.variant)) ||
          (payload.product && payload.product !== 'Malth Pro')) throw new Error('Formato incompatível');
        const settings = clone(defaults);
        Object.keys(settings).forEach((key) => {
          if (Object.hasOwn(candidate.settings, key)) settings[key] = candidate.settings[key];
        });
        clampSteeringAngle(settings);
        if (!validButtonMap(settings.buttonMap)) throw new Error('Mapa de botões inválido');
        sanitizeShifterCalibrations(settings);
        const calibration = calibrationDefaults();
        Object.keys(calibration).forEach((pedal) => {
          const saved = candidate.pedalCalibration?.[pedal];
          if (saved && Number.isFinite(Number(saved.min)) && Number.isFinite(Number(saved.max))) {
            calibration[pedal] = { min: Number(saved.min), max: Number(saved.max) };
          }
        });
        const profile = {
          id: `pro-${Math.random().toString(36).slice(2)}`,
          name: String(candidate.name || 'Perfil importado').slice(0, 48),
          variant: 'pro',
          settings,
          pedalCalibration: calibration,
          base: false,
        };
        profiles.push(profile);
        activeProfile = clone(profile);
        capturedGears.clear();
        renderSettings();
        markDirty();
        showToast(`Perfil ${profile.name} importado. Salve para guardá-lo.`);
      } catch {
        showToast('JSON inválido ou incompatível com a versão Pro.');
      }
    };
    reader.readAsText(file);
  }

  renderGainControls();
  renderBrakeLinearity();
  createMatrixButtons();
  renderMatrixButtons(null, null);
  renderSettings();
  requestAnimationFrame(updatePedalMeters);
  $$('.tab').forEach((tab) => tab.addEventListener('click', () => activateTab(tab.dataset.tab)));
  $$('[data-tab-jump]').forEach((button) => button.addEventListener('click', () => activateTab(button.dataset.tabJump)));

  $('#profileSelect').addEventListener('change', (event) => {
    const profile = profiles.find((item) => item.id === event.target.value);
    if (profile) switchProfile(profile);
  });

  // Guarda a calibração do modo que sai e carrega a do modo que entra (H/sequencial ou G27/G29).
  // Nenhuma das duas é apagada: ambas ficam no perfil em shifterCalibrations.
  function swapShifterCalibration(from, to) {
    const settings = activeProfile.settings;
    const fromBucket = shifterBucket(from), toBucket = shifterBucket(to);
    if (fromBucket === toBucket) return;
    const saved = settings.shifterCalibrations = { ...(settings.shifterCalibrations || {}) };
    saved[fromBucket] = Object.fromEntries(shifterCalibrationKeys.filter((key) => key in settings).map((key) => [key, clone(settings[key])]));
    Object.assign(settings, clone({ ...(toBucket === 'g27' ? g27ShifterDefaults : hShifterDefaults), shifterAxisRangesCfg: {}, ...(saved[toBucket] || {}) }));
  }

  function selectShifterView(value) {
    if (!['0', '1', '2', 'buttons'].includes(value)) return;
    if (shifterCalibrationMode && value !== String(activeProfile.settings.shifterModeCfg)) $('#calibrateButton').click();
    const showButtons = value === 'buttons';
    const changed = (activeProfile.settings.showMatrixCfg === true) !== showButtons ||
      (!showButtons && String(activeProfile.settings.shifterModeCfg) !== value);
    activeProfile.settings.showMatrixCfg = showButtons;
    // Botoes e uma visualizacao da matriz ja habilitada. O modo fisico do
    // cambio continua 0/1 para preservar seu funcionamento e o protocolo.
    if (!showButtons) {
      swapShifterCalibration(activeProfile.settings.shifterModeCfg, value);
      activeProfile.settings.shifterModeCfg = Number(value);
    }
    if (changed) {
      markDirty();
      renderSettings();
    }
  }

  document.addEventListener('input', (event) => {
    const input = event.target;
    if (input.matches('[data-setting="shifterModeCfg"]')) {
      selectShifterView(input.value);
      return;
    }
    if (input.matches('[data-setting]')) {
      if (input.dataset.setting === 'enableShifterCfg' && shifterCalibrationMode) $('#calibrateButton').click();
      let value = input.type === 'checkbox' ? input.checked :
        (input.type === 'number' || input.type === 'range') ? (input.value === '' ? '' : Number(input.value)) : input.value;
      if ((input.closest('#linearityRows') && input.type === 'range')) {
        const percent = Number(input.dataset.setting.match(/\d+/)[0]);
        const low = percent === 10 ? 0 : Number(activeProfile.settings[pointKey(curvePedal,percent-10)]);
        const high = percent === 100 ? 1023 : Number(activeProfile.settings[pointKey(curvePedal,percent+10)]);
        value = Math.max(low, Math.min(high, Number(value)));
        input.value = value;
      }
      activeProfile.settings[input.dataset.setting] = value;
      if (Object.hasOwn(gainDefaults, input.dataset.setting) || ['hardLockCfg','softLockCfg','minforceCfg','maxForceCfg'].includes(input.dataset.setting)) {
        activeProfile.settings.ffbPresetCfg = 'Manual'; $('#ffbPreset').value = 'Manual';
      }
      markDirty();
      updateRangeFill(input);
      $$(`[data-value="${input.dataset.setting}"]`).forEach((element) => {
        element.textContent = value === '' ? '—' : String(value);
      });
      if (input.id === 'steeringRange') renderSteeringAngle();
      if (input.dataset.setting === 'effectTypeCfg') $('#desktopEffectStatus').textContent = effectTypeLabels[value] || 'Desligado';
      if (input.dataset.setting === 'driveModeCfg') renderDriveMode();
      if (input.closest('#linearityRows') && input.type === 'range') {
        drawBrakeCurve();
        updateCurvePreset();
      }
      if (['enableShifterCfg', 'shifterModeCfg', 'yHighCfg', 'yLowCfg', 'xHighCfg', 'xMidCfg', 'xLowCfg'].includes(input.dataset.setting)) {
        renderShifterPosition();
      }
      if (['enableAccelCfg','enableBrakeCfg','enableClutchCfg','enableHandbrakeCfg'].includes(input.dataset.setting)) {
        const pedal = {enableAccelCfg:'accel',enableBrakeCfg:'brake',enableClutchCfg:'clutch',enableHandbrakeCfg:'handbrake'}[input.dataset.setting];
        const row = $(`.optional-pedal[data-pedal="${pedal}"]`);
        row.classList.toggle('is-enabled', Boolean(value));
        row.querySelectorAll('[data-capture-pedal]').forEach((button) => { button.disabled = !value; });
      }
    }
  });

  document.addEventListener('change', (event) => {
    const input = event.target;
    if (!input.matches('[data-setting="shifterModeCfg"]')) return;
    selectShifterView(input.value);
  });

  $('#ffbPreset').addEventListener('change', event => {
    const preset = event.target.value;
    if (preset === 'Manual') { activeProfile.settings.ffbPresetCfg = 'Manual'; markDirty(); return; }
    const level = Number(preset);
    if (!Number.isInteger(level) || level < 10 || level > 100 || level % 10) return;
    for (const key of ['hardLockCfg','softLockCfg','gainConstantCfg','gainSpringCfg','gainSineCfg','gainDamperCfg','gainFrictionCfg','gainInertiaCfg']) activeProfile.settings[key] = level;
    activeProfile.settings.ffbPresetCfg = preset;
    renderSettings(); markDirty();
  });

  function openAdvanced(title) {
    $('#advancedTitle').textContent = title;
    $('#advancedFields').replaceChildren();
    $('#advancedDialog').showModal();
    return $('#advancedFields');
  }
  $('#advancedDone').onclick = () => $('#advancedDialog').close();
  $('#mapButtons').onclick = () => {
    const root = openAdvanced('Botão físico → botão USB');
    const map = activeProfile.settings.buttonMap;
    const selectors = [];
    map.forEach((target, index) => {
      const label=document.createElement('label'); label.textContent='Entrada '+(index+1);
      const select=document.createElement('select');
      for(let n=1;n<=16;n++) select.add(new Option('USB '+n,String(n)));
      select.value=target; selectors.push(select); label.append(select); root.append(label);
      select.onchange=() => {
        const next=Number(select.value), previous=map[index], swap=map.indexOf(next);
        map[index]=next; map[swap]=previous; selectors[swap].value=previous; markDirty();
      };
    });
  };
  $('#newProfile').addEventListener('click', createProfile);
  $('#renameProfile').addEventListener('click', openProfileNameDialog);
  $('#profileNameForm').addEventListener('submit', saveProfileName);
  $('#closeProfileName').addEventListener('click', () => $('#profileNameDialog').close());
  $('#cancelProfileName').addEventListener('click', () => $('#profileNameDialog').close());
  $('#deleteProfile').addEventListener('click', deleteProfile);
  $('#saveProfile').addEventListener('click', saveCurrentProfile);
  $('#exportProfile').addEventListener('click', exportProfile);
  $('#importProfile').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', (event) => {
    if (event.target.files?.[0]) importProfile(event.target.files[0]);
    event.target.value = '';
  });
  $('#resetGains')?.addEventListener('click', () => {
    activeProfile.settings.ffbPresetCfg = 'Manual';
    Object.entries(gainDefaults).forEach(([key, value]) => { activeProfile.settings[key] = value; });
    renderSettings();
    markDirty();
  });
  $('#connectButton').addEventListener('click', () => $('#connectDialog').showModal());
  // Medidor da aba Force Feedback: só consulta a placa com a aba aberta.
  let lastCycles = null, forceBusy = false;
  setInterval(async () => {
    const visible = nativeDeviceConnected && $('#page-output').classList.contains('is-active');
    if (!visible) { lastCycles = null; $('#forceNow').textContent = $('#forceClip').textContent = '—'; $('#forceBar').style.width = '0'; return; }
    if (forceBusy) return;
    forceBusy = true;
    try {
      const d = await window.malthDesktop?.readDiagnostics();
      if (!d) return;
      const force = Math.min(100, Math.abs(d.forcePercent));
      $('#forceNow').textContent = `${Math.round(force)}%`;
      $('#forceBar').style.width = `${force}%`;
      if (d.cycles === undefined) return; // firmware anterior ao 0.3.0
      // Contadores de 16 bits: a máscara resolve a virada.
      if (lastCycles) {
        const cycles = (d.cycles - lastCycles.cycles) & 0xffff, limited = (d.limitedCycles - lastCycles.limited) & 0xffff;
        const percent = cycles ? Math.min(100, Math.round(limited * 100 / cycles)) : 0;
        $('#forceClip').textContent = `${percent}%`;
        $('#forceLive').classList.toggle('is-clipping', percent >= 5);
      }
      lastCycles = { cycles: d.cycles, limited: d.limitedCycles };
    } catch { lastCycles = null; } finally { forceBusy = false; }
  }, 250);

  const diagnosticPanel = $('#diagPanel');
  let diagnosticSession = 0, diagnosticTimer;
  const diagnosticSamples = [];
  $('#exportDiagnostics').onclick = () => {
    const blob = new Blob([JSON.stringify(diagnosticSamples,null,2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'MalthPro-diagnostico.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  };
  diagnosticPanel.addEventListener('toggle', () => {
    const session = ++diagnosticSession;
    clearTimeout(diagnosticTimer);
    if (!diagnosticPanel.open) return;
    diagnosticSamples.length = 0;
    $('#exportDiagnostics').disabled = true;
    const refresh = async () => {
      const output = $('#diagReadout');
      try {
        const d = await window.malthDesktop?.readDiagnostics();
        if (session !== diagnosticSession) return;
        if (d) {
          diagnosticSamples.push({hora: new Date().toISOString(), ...d});
          if (diagnosticSamples.length > 60) diagnosticSamples.shift();
          $('#exportDiagnostics').disabled = false;
        }
        output.textContent = d ? [
          `Placa ligada há ${d.uptime} s · Ciclos atrasados: ${d.overruns}`,
          `Relatórios do jogo: ${d.received} recebidos · ${d.rejected} rejeitados`,
          `Efeitos: ${d.created} criados · ${d.playing} em execução`,
          `Atuadores: ${d.enabled ? 'habilitados' : 'desabilitados'} · Jogo: ${d.paused ? 'pausado' : 'sem pausa PID'}`,
          ...(d.restarts === undefined ? [] : [
            `Reinícios em uso: ${d.restarts}${d.restarts ? ` · último: ${d.restartCause === 1 ? 'programa travado (watchdog)' : 'queda de tensão ou botão de reset'}` : ''}`,
            `Folga de memória: ${d.stackMargin === 255 ? '255 ou mais' : d.stackMargin} bytes`,
          ]),
          `Força calculada: ${d.forcePercent.toLocaleString('pt-BR')}% · Saída D8: ${d.bridgeEnabled ? 'ligada' : 'desligada'}`,
        ].join('\n') : 'Aguardando conexão com a placa';
      } catch {
        if (session === diagnosticSession) output.textContent = 'Leitura de diagnóstico indisponível';
      }
      if (session === diagnosticSession && diagnosticPanel.open) diagnosticTimer = setTimeout(refresh, 500);
    };
    refresh();
  });
  $('#connectDialog').addEventListener('close', () => { diagnosticPanel.open = false; });
  $('#centerButton').addEventListener('click', async () => {
    if (nativeDeviceConnected) {
      try {
        const result = await window.malthDesktop.deviceCommand('CENTER');
        steeringCenterAxis = 0;
        showToast(result.forceEnabled ? 'Centro definido · Force Feedback habilitado.' : 'Centro definido para esta sessão.');
      } catch (error) { showToast(userErrorMessage(error)); }
      return;
    }
    if (!Number.isFinite(latestSteeringAxis)) {
      showToast('Conecte o volante USB para definir o centro.');
      return;
    }
    steeringCenterAxis = Math.max(-1, Math.min(1, latestSteeringAxis));
    renderSteeringWheel();
    showToast('Centro do volante definido pela posição atual.');
  });
  $('#brakeLinearity').addEventListener('click', () => $('#inputLayout').classList.add('is-linearity'));
  $('#curvePedal').addEventListener('change', event => {
    curvePedal = event.target.value; renderBrakeLinearity(); renderSettings();
  });
  $('#curvePreset').addEventListener('change', event => {
    const preset = event.target.value;
    if (!preset || curvePedal === 'handbrake') return;
    for (let p=10; p<=100; p+=10) {
      activeProfile.settings[pointKey(curvePedal,p)] = curvePoint(preset,p);
    }
    renderSettings(); markDirty();
  });
  for (const [id,key,other] of [['deadStart','DzBotCfg','DzTopCfg'],['deadEnd','DzTopCfg','DzBotCfg']]) {
    $('#'+id).addEventListener('change', event => {
      const settings=activeProfile.settings;
      settings[curvePedal+key]=Math.max(0,Math.min(99-settings[curvePedal+other],Math.round(Number(event.target.value)||0)));
      renderSettings(); markDirty();
    });
  }
  $('#linearityDone').addEventListener('click', () => $('#inputLayout').classList.remove('is-linearity'));
  $('#undoCapture').onclick = () => {
    const calibration = activeProfile.pedalCalibration[curvePedal];
    if (!previousCaptures.has(calibration)) return;
    Object.assign(calibration, previousCaptures.get(calibration));
    previousCaptures.delete(calibration); renderSettings(); markDirty();
  };
  $('#linearityReset').addEventListener('click', () => {
    for (let p=10; p<=100 && curvePedal !== 'handbrake'; p+=10) activeProfile.settings[pointKey(curvePedal,p)] = Math.round(p*1023/100);
    activeProfile.settings[curvePedal+'DzTopCfg'] = activeProfile.settings[curvePedal+'DzBotCfg'] = 0;
    renderSettings();
    markDirty();
  });
  $('#linearityRows').addEventListener('click', (event) => {
    const button = event.target.closest('[data-nudge]');
    if (!button) return;
    const key = button.dataset.target;
    const input = $(`[data-setting="${key}"]`);
    input.value = Number(activeProfile.settings[key]) + Number(button.dataset.nudge);
    input.dispatchEvent(new Event('input', { bubbles:true }));
  });
  $('#calibrateButton').addEventListener('click', () => {
    if (shifterCalibrationMode) {
      const before=shifterCalibrationBackup;
      if(before){for(const key of shifterCalibrationKeys){
        if(key in before.settings)activeProfile.settings[key]=clone(before.settings[key]);else delete activeProfile.settings[key];
      }}
      clearShifterCalibration();
      if(before&&!before.dirty&&JSON.stringify(before.settings)===JSON.stringify(activeProfile.settings)){
        dirty=false;$('#saveState').textContent='';$('#saveState').classList.remove('is-dirty');
      }else markDirty();
      renderSettings();showToast('Capturas canceladas; calibração anterior restaurada.');return;
    }
    shifterCalibrationBackup={settings:clone(activeProfile.settings),dirty};
    shifterCalibrationMode = true;
    renderShifterPosition();
  });
  $('#closeConnect').addEventListener('click', () => $('#connectDialog').close());
  $('#closeConnectDone').addEventListener('click', () => $('#connectDialog').close());
  $('#saveShifter').addEventListener('click', saveCurrentProfile);
  $('#okShifter').addEventListener('click', async () => {
    if (!await saveCurrentProfile()) return;
    showToast('Calibração salva no perfil' + (nativeDeviceConnected ? ' e enviada ao Arduino.' : '. Conecte o Arduino para aplicar.'));
  });
  axisControls.forEach(({button}) => button.addEventListener('click', () => captureShifterAxis(button)));
  $('#shifterCaptureControls').addEventListener('click', (event) => {
    const cell = event.target.closest('[data-gear]');
    if (cell) captureShifterGear(cell);
  });
  $('#resetShifter').addEventListener('click', () => {
    // Restaura só a calibração do modo ativo; a do outro modo continua guardada no perfil.
    Object.assign(activeProfile.settings, clone(isG27Mode() ? g27ShifterDefaults : hShifterDefaults), { shifterAxisRangesCfg: {} });
    clearShifterCalibration();
    renderSettings();
    markDirty();
  });
  $$('[data-capture-pedal]').forEach((button) => {
    button.addEventListener('click', () => capturePedalEndpoint(button));
  });
  [$('#connectDialog')].forEach((dialog) => {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  });
})();
