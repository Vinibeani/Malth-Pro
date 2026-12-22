(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MalthShifterMath=api;})(globalThis,()=>{
 const gears=['1','2','3','4','5','6','7','R'];
 function minimumGap(settings, axis, fullGap, minimum, divisor) {
  const range = settings.shifterAxisRangesCfg?.[axis];
  return validAxisRange(range) ? Math.min(fullGap, Math.max(minimum, Math.floor(Math.abs(range.max - range.min) / divisor))) : fullGap;
 }
 function columnBoundary(left, right) {
  return Math.min(right.min - 1, Math.round((left.max + right.min) / 2));
 }
 function step(gear,direction){
  if(direction===1)return gear===8?0:Math.min(7,gear+1);
  if(direction===2)return gear===8?8:gear===0?8:gear-1;
  return gear;
 }
 function calibrate(settings){
  const points=gears.map(g=>({x:Number(settings[`gear${g}XCfg`]),y:Number(settings[`gear${g}YCfg`])}));
  if(points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1023||p.y<0||p.y>1023))throw Error('Capture X/Y válidos para todas as marchas.');
  const columns=[0,2,4,6].map(i=>({min:Math.min(points[i].x,points[i+1].x),max:Math.max(points[i].x,points[i+1].x)})).sort((a,b)=>a.min-b.min);
  const xGap = minimumGap(settings, 'x', 8, 1, 32);
  if(columns.some((c,i)=>i&&c.min-columns[i-1].max<xGap))throw Error('As colunas X se sobrepõem. Confira as posições das oito marchas.');
  const top=Math.max(...[0,2,4,6].map(i=>Math.min(points[i].y,points[i+1].y)));
  const bottom=Math.min(...[0,2,4,6].map(i=>Math.max(points[i].y,points[i+1].y)));
  if(bottom-top<minimumGap(settings, 'y', 16, minAxisSpan, 16))throw Error('As fileiras Y se sobrepõem. Capture cada marcha com a alavanca engatada.');
  return {xLowCfg:columnBoundary(columns[0],columns[1]),xMidCfg:columnBoundary(columns[1],columns[2]),xHighCfg:columnBoundary(columns[2],columns[3]),
   yLowCfg:Math.round(top+(bottom-top)/3),yHighCfg:Math.round(bottom-(bottom-top)/3),
   xMinCfg:Math.min(...points.map(p=>p.x)),xMaxCfg:Math.max(...points.map(p=>p.x)),yMinCfg:Math.min(...points.map(p=>p.y)),yMaxCfg:Math.max(...points.map(p=>p.y))};
 }
 // G27/G29: 6 posições em 3 colunas (1/2, 3/4, 5/6). A ré usa a posição da 6ª,
 // diferenciada pelo botão em D2, então não tem calibração própria. Sem a 4ª coluna,
 // o X superior vai para o fim do curso e só X inferior e X central dividem as colunas.
 const g27Gears=['1','2','3','4','5','6'];
 const minAxisSpan = 4;
 function validAxisRange(range) {
  const reading = value => Number.isInteger(value) && value >= 0 && value <= 1023;
  return Boolean(range && reading(range.min) && reading(range.max) && Math.abs(range.max - range.min) >= minAxisSpan);
 }
 function axisPercent(value, start, end) {
  return Math.max(0, Math.min(1, (value - start) / (end - start))) * 100;
 }
 // O firmware classifica em coordenadas brutas. Ajustar os padrões no app
 // permite usar o curso curto também nos botões HID, sem mudar o protocolo.
 function fitAxis(axis, range, isG27) {
  const low = Math.min(range.min, range.max);
  const high = Math.max(range.min, range.max);
  const split = portion => Math.round(low + (high - low) * portion);
  const labels = isG27 ? g27Gears : gears;
  if (axis === 'y') {
   return {
    yLowCfg: split(1 / 4), yHighCfg: split(3 / 4),
    ...Object.fromEntries(labels.map((gear, index) => [`gear${gear}YCfg`, index % 2 ? range.min : range.max])),
   };
  }
  const count = labels.length / 2;
  const xLowCfg = split(1 / count), xMidCfg = split(2 / count);
  const xHighCfg = isG27 ? 1023 : split(3 / count);
  const edges = isG27 ? [low, xLowCfg + 1, xMidCfg + 1, high + 1]
   : [low, xLowCfg + 1, xMidCfg + 1, xHighCfg + 1, high + 1];
  const centers = edges.slice(0, -1).map((start, index) => Math.floor((start + edges[index + 1] - 1) / 2));
  if (range.min > range.max) centers.reverse();
  return {
   xLowCfg, xMidCfg, xHighCfg,
   ...Object.fromEntries(labels.map((gear, index) => [`gear${gear}XCfg`, centers[Math.floor(index / 2)]])),
  };
 }
 function calibrateG27(settings){
  const points=g27Gears.map(g=>({x:Number(settings[`gear${g}XCfg`]),y:Number(settings[`gear${g}YCfg`])}));
  if(points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1023||p.y<0||p.y>1023))throw Error('Capture X/Y válidos para as seis marchas.');
  const columns=[0,2,4].map(i=>({min:Math.min(points[i].x,points[i+1].x),max:Math.max(points[i].x,points[i+1].x)})).sort((a,b)=>a.min-b.min);
  const xGap = minimumGap(settings, 'x', 8, 1, 32);
  if(columns.some((c,i)=>i&&c.min-columns[i-1].max<xGap))throw Error('As colunas X se sobrepõem. Confira as posições das seis marchas.');
  const top=Math.max(...[0,2,4].map(i=>Math.min(points[i].y,points[i+1].y)));
  const bottom=Math.min(...[0,2,4].map(i=>Math.max(points[i].y,points[i+1].y)));
  if(bottom-top<minimumGap(settings, 'y', 16, minAxisSpan, 16))throw Error('As fileiras Y se sobrepõem. Capture cada marcha com a alavanca engatada.');
  return {xLowCfg:columnBoundary(columns[0],columns[1]),xMidCfg:columnBoundary(columns[1],columns[2]),xHighCfg:1023,
   yLowCfg:Math.round(top+(bottom-top)/3),yHighCfg:Math.round(bottom-(bottom-top)/3),
   xMinCfg:Math.min(...points.map(p=>p.x)),xMaxCfg:Math.max(...points.map(p=>p.x)),yMinCfg:Math.min(...points.map(p=>p.y)),yMaxCfg:Math.max(...points.map(p=>p.y))};
 }
 return {gears,step,calibrate,g27Gears,calibrateG27,minAxisSpan,validAxisRange,axisPercent,fitAxis};
});
