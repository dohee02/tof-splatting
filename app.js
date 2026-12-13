(() => {
  'use strict';
  const D = window.RESULTS_DATA;
  if (!D) return;
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const fmt = (v, n=3) => Number(v).toFixed(n);
  const labels = ['Empty DoD', 'DoD + DA V2', 'Raw ToF + DA V2', 'Filtered ToF + DA V2'];
  const descriptions = ['깊이 hint 없이 RGB pair와 상대 pose 사용', 'D₀에 보정한 DA V2를 256개 hint로 사용', '원본 ToF와, ToF에 보정한 DA V2 hint 사용', '최대 한 점 제거 후 DA V2 재보정'];
  const defaultFrameIndex = scene => Math.max(0,D.scenes[scene].examples.findIndex(e=>e.frame===({office2:742,sofa:610})[scene]));
  const state = {scene:'sofa', frameIndex:defaultFrameIndex('sofa'), condition:3, mode:'depth', showTof:false, filterIndex:0, metricScene:'office2', unit:'cm'};
  const palette = D.palette || D.turbo;
  const turbo = t => `rgb(${palette[Math.max(0,Math.min(255,Math.floor(t*255)))].join(',')})`;
  const factor = () => state.unit === 'cm' ? 100 : 1;
  const precision = metresPlaces => state.unit === 'cm' ? Math.max(1,metresPlaces-2) : metresPlaces;
  const distance = (m,n=3) => `${fmt(m*factor(),precision(n))} ${state.unit}`;
  const metricDistance = m => `${fmt(m*factor(),2)} ${state.unit}`;
  function pressed(selector, attribute, value) { $$(selector+' button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset[attribute]===String(value)))); }
  function scaleHTML(kind,mini=false) {
    const error = kind === 'error', low = error ? 0 : .5, high = error ? .6 : 4;
    const position = z => z <= 2.7 ? (z-.5)/2.2*.85 : .85+(z-2.7)/1.3*.15;
    const stops=Array.from({length:101},(_,i)=>`${turbo(error ? i/100 : position(low+(high-low)*i/100))} ${i}%`).join(',');
    const ticks=error ? (mini?[0,.3,.6]:[0,.15,.3,.45,.6]) : (mini?[.5,2.7,4]:[.5,1,1.5,2,2.7,3,4]);
    const title=mini ? `${error?'Abs. error':'Depth'} (${state.unit})` : `${error?'Absolute depth error':'Depth z'} (${state.unit}) · ${error?'Turbo, linear':'Turbo F, nonlinear'}`;
    const tickLabel=v=>{const scaled=v*factor();return state.unit==='cm'?String(Math.round(scaled)):error?fmt(scaled,2):String(scaled);};
    return `<p class="scale-title">${title}</p><div class="color-ramp" style="background:linear-gradient(to right,${stops})"></div><div class="scale-ticks">${ticks.map(v=>`<span style="left:${(v-low)/(high-low)*100}%">${tickLabel(v)}</span>`).join('')}</div>`;
  }
  function refreshScales() { $$('[data-scale]').forEach(n=>n.innerHTML=scaleHTML(n.dataset.scale,n.dataset.mini==='true')); }
  let modalKind=null;
  function modal(src,caption,kind) {
    modalKind=kind;$('#dialog-image').src=src;$('#dialog-image').alt=caption;$('#dialog-caption').textContent=caption;
    $('#dialog-scale').hidden=!kind;$('#dialog-scale').innerHTML=kind?scaleHTML(kind):'';$('#image-dialog').showModal();
  }
  $('#close-dialog').addEventListener('click',()=>$('#image-dialog').close());
  $('#image-dialog').addEventListener('click',e=>{if(e.target===$('#image-dialog'))e.target.close();});

  let pixelBuffer=null, loadVersion=0, lastPixel=null;
  const pixelCache=new Map();
  async function getPixels(example) {
    const source=example.pixelData.src;if(pixelCache.has(source))return pixelCache.get(source);
    const image=new Image();image.src=source;await image.decode();
    const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
    const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(image,0,0);
    const result=context.getImageData(0,0,image.width,image.height).data;pixelCache.set(source,result);return result;
  }
  function currentExample(){return D.scenes[state.scene].examples[state.frameIndex];}
  function renderConditionCards() {
    const e=currentExample();
    $('#condition-thumbnails').innerHTML=labels.map((label,c)=>`<article class="condition-thumb" data-c="${c}" data-selected="${c===state.condition}"><button class="thumb-select" data-select-cond="${c}" aria-pressed="${c===state.condition}"><span class="condition-number c${c}">${c}</span><span>${label}</span></button><button class="condition-image" data-c="${c}" data-kind="depth" aria-pressed="${c===state.condition&&state.mode==='depth'}" aria-label="조건 ${c} depth 선택"><span class="mini-image-title">Depth</span><img loading="lazy" src="${e.images[`condition_${c}_depth`]}" width="640" height="480" alt="Condition ${c} depth"></button><div class="mini-scale" data-scale="depth" data-mini="true">${scaleHTML('depth',true)}</div><button class="condition-image" data-c="${c}" data-kind="error" aria-pressed="${c===state.condition&&state.mode==='error'}" aria-label="조건 ${c} error 선택"><span class="mini-image-title">Absolute error</span><img loading="lazy" src="${e.images[`condition_${c}_error`]}" width="640" height="480" alt="Condition ${c} absolute depth error"></button><div class="mini-scale" data-scale="error" data-mini="true">${scaleHTML('error',true)}</div><p class="thumb-metric" data-card-mae="${c}">MAE ${metricDistance(e.scores[c].mae_m)}</p></article>`).join('');
  }
  async function updateExplorer() {
    const scene=D.scenes[state.scene],e=currentExample(),version=++loadVersion;pixelBuffer=null;lastPixel=null;
    pressed('#depth-scenes','scene',state.scene);
    $('#example-frame').innerHTML=scene.examples.map((f,i)=>`<option value="${i}" ${i===state.frameIndex?'selected':''}>${String(f.frame).padStart(4,'0')}</option>`).join('');
    $('#example-counter').textContent=`${state.frameIndex+1} / ${scene.examples.length}`;
    $('#previous-frame').disabled=state.frameIndex===0;$('#next-frame').disabled=state.frameIndex===scene.examples.length-1;
    $('#source-rgb').src=e.images.source_rgb;$('#source-caption').textContent=`Source ${String(e.source).padStart(4,'0')}`;
    updateContextImage();$('#input-summary').innerHTML=`<span>관측 ToF <strong>${e.rawTof} → ${e.keptTof}</strong></span><span>DA V2 <strong>256 hints</strong></span>`;
    renderConditionCards();updateSelectedCondition();
    $('#pixel-readout').textContent='이미지 위에 마우스를 올리면 같은 픽셀의 깊이를 읽습니다.';
    try{const buffer=await getPixels(e);if(version===loadVersion)pixelBuffer=buffer;}
    catch{if(version===loadVersion)$('#pixel-readout').textContent='이미지 비교와 수치 탐색은 HTTP 페이지에서 사용할 수 있습니다.';}
  }
  function updateContextImage() {const e=currentExample();$('#target-rgb').src=e.images[state.showTof?'tof_overlay':'target_rgb'];$('#target-caption').textContent=`Target ${String(e.frame).padStart(4,'0')}${state.showTof?' · kept / rejected':''}`;$('#toggle-tof').setAttribute('aria-pressed',String(state.showTof));}
  function updateSelectedCondition() {
    const e=currentExample(),c=state.condition,error=state.mode==='error';
    $('#current-condition').textContent=`${c} · ${labels[c]}`;$('#condition-description').textContent=descriptions[c];
    $('#prediction-image').src=e.images[`condition_${c}_${error?'error':'depth'}`];$('#prediction-image').alt=`${D.scenes[state.scene].label} frame ${e.frame}, condition ${c} ${state.mode}`;
    $('#reference-image').src=e.images.gt_depth;$('#reference-label').textContent='GT';$('#prediction-label').textContent=`Condition ${c}${error?' · abs. error':''}`;
    $('#prediction-layer').style.clipPath=error?'inset(0)':`inset(0 0 0 ${$('#compare-slider').value}%)`;
    $('#reference-label').hidden=error;$('#wipe-line').hidden=error;$('#compare-slider').hidden=error;
    $$('.condition-thumb').forEach(n=>n.dataset.selected=String(+n.dataset.c===c));
    $$('[data-select-cond]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.selectCond===c)));
    $$('.condition-image').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.c===c&&b.dataset.kind===state.mode)));
    pressed('#depth-modes','mode',state.mode);$('#depth-scale').innerHTML=scaleHTML(error?'error':'depth');
    if(lastPixel)updatePixelReadout();
  }
  $('#condition-thumbnails').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.selectCond!==undefined)state.condition=+b.dataset.selectCond;else if(b.dataset.kind){state.condition=+b.dataset.c;state.mode=b.dataset.kind;}updateSelectedCondition();});
  $('#depth-scenes').addEventListener('click',e=>{const b=e.target.closest('[data-scene]');if(b){state.scene=b.dataset.scene;state.frameIndex=defaultFrameIndex(state.scene);updateExplorer();}});
  $('#example-frame').addEventListener('change',e=>{state.frameIndex=+e.target.value;updateExplorer();});
  $('#previous-frame').addEventListener('click',()=>{state.frameIndex--;updateExplorer();});$('#next-frame').addEventListener('click',()=>{state.frameIndex++;updateExplorer();});
  $('#toggle-tof').addEventListener('click',()=>{state.showTof=!state.showTof;updateContextImage();});
  $('#depth-modes').addEventListener('click',e=>{const b=e.target.closest('[data-mode]');if(b){state.mode=b.dataset.mode;updateSelectedCondition();}});
  $('#compare-slider').addEventListener('input',e=>{const value=e.target.value;$('#prediction-layer').style.clipPath=`inset(0 0 0 ${value}%)`;$('#wipe-line').style.left=`${value}%`;});
  function readDepth(map,x,y){const i=((y+480*map)*640+x)*4;return{value:(pixelBuffer[i]+256*pixelBuffer[i+1])/1000,valid:!!(pixelBuffer[i+2]&1),eval:!!(pixelBuffer[i+2]&2)};}
  function updatePixelReadout(){if(!pixelBuffer||!lastPixel)return;const[x,y]=lastPixel,gt=readDepth(0,x,y),p=readDepth(state.condition+1,x,y);$('#pixel-readout').innerHTML=`Pixel (${x}, ${y})　GT <b>${gt.valid?distance(gt.value):'없음'}</b>　C${state.condition} <b>${p.valid?distance(p.value):'없음'}</b>　|error| <b>${gt.valid&&p.valid?distance(Math.abs(p.value-gt.value)):'—'}</b>${gt.eval?'':'　· 평가 제외'}`;}
  $('#compare-viewer').addEventListener('pointermove',e=>{const r=e.currentTarget.getBoundingClientRect(),x=Math.max(0,Math.min(639,Math.floor((e.clientX-r.left)/r.width*640))),y=Math.max(0,Math.min(479,Math.floor((e.clientY-r.top)/r.height*480)));lastPixel=[x,y];const cross=$('#pixel-crosshair');cross.hidden=false;cross.style.left=`${(x+.5)/640*100}%`;cross.style.top=`${(y+.5)/480*100}%`;updatePixelReadout();});
  $('#compare-viewer').addEventListener('pointerleave',()=>$('#pixel-crosshair').hidden=true);
  $('#compare-viewer').addEventListener('dblclick',()=>{const e=currentExample();modal(e.images[`condition_${state.condition}_${state.mode==='depth'?'depth':'error'}`],`${D.scenes[state.scene].label} ${e.frame} · Condition ${state.condition}`,state.mode);});

  function renderDepthMetrics(sceneId) {
    state.metricScene=sceneId;pressed('#metric-scenes','scene',sceneId);
    const scene=D.scenes[sceneId],keys=['mae_m','rmse_m','abs_rel','sq_rel_m','sigma_lt_1_05'];
    const best=keys.map((k,i)=>(i===4?Math.max:Math.min)(...scene.depthMetrics.map(r=>r.metrics[k])));
    $('#depth-metrics tbody').innerHTML=scene.depthMetrics.map(row=>`<tr><th scope="row"><div class="table-condition"><span class="condition-number c${row.id}">${row.id}</span>${labels[row.id]}</div></th>${keys.map((k,i)=>{const dimensional=[0,1,3].includes(i);return`<td class="${row.metrics[k]===best[i]?'best':''}" data-metric="${k}" data-original="${row.metrics[k]}">${fmt(row.metrics[k]*(dimensional?factor():1),dimensional?2:3)}</td>`;}).join('')}</tr>`).join('');
    $$('[data-length-unit]').forEach(n=>n.textContent=state.unit);
    const m2=scene.depthMetrics[2].metrics.mae_m,m3=scene.depthMetrics[3].metrics.mae_m;
    $('#depth-metric-note').textContent=`${scene.label} ${scene.evaluationFrames}프레임 전체 평가 · 조건 2→3 평균 MAE 감소 ${metricDistance(m2-m3)}. σ는 0–1 비율입니다. 선택한 10개 예시의 평균이 아닙니다.`;
  }
  $('#metric-scenes').addEventListener('click',e=>{const b=e.target.closest('[data-scene]');if(b)renderDepthMetrics(b.dataset.scene);});

  const diagnosticCases=D.diagnostics.cases.filter(c=>c.scene==='sofa'&&c.frame===766);let activeObservation=null;
  $('#filter-cases').innerHTML=diagnosticCases.map((c,i)=>`<button data-case="${i}" aria-pressed="${i===0}">${c.label} ${String(c.frame).padStart(4,'0')}</button>`).join('');
  function observation(candidate) {
    activeObservation=candidate;const c=diagnosticCases[state.filterIndex],b=candidate.box;
    $('#filter-overlay').innerHTML=`<rect x="${b[0]}" y="${b[1]}" width="${b[2]-b[0]}" height="${b[3]-b[1]}" fill="#f43f8e12" stroke="#f6379e" stroke-width="3"/><circle cx="${candidate.pixel_x}" cy="${candidate.pixel_y}" r="7" fill="none" stroke="white" stroke-width="4"/><circle cx="${candidate.pixel_x}" cy="${candidate.pixel_y}" r="7" fill="none" stroke="#f6379e" stroke-width="2"/>`;
    const residual=candidate.loo_relative_residual_pct??candidate.loo_relative_residual*100;
    $('#filter-readout').innerHTML=`<div class="readout-title"><b>${candidate.zone_label} · rank ${candidate.residual_rank}</b><span class="${candidate.removed?'removed-tag':'muted'}">${candidate.removed?'제거':'유지'}</span></div><dl><div><dt>ToF</dt><dd>${distance(candidate.tof_m)}</dd></div><div><dt>LOO estimate</dt><dd>${distance(candidate.loo_estimate_m)}</dd></div><div><dt>Relative residual</dt><dd>${fmt(residual,2)}%</dd></div><div><dt>MAD threshold</dt><dd>${fmt(c.threshold*100,2)}%</dd></div></dl>`;
    updateSofaObservation(candidate);
  }
  function renderFilterConclusion(){const c=diagnosticCases[state.filterIndex];$('#filter-conclusion').innerHTML=`<b>${c.selected.zone_label}</b>의 residual이 1위이면서 threshold를 넘었습니다. ToF ${c.rawTof}→${c.keptTof}개 · depth MAE <b>${metricDistance(c.mae2)}→${metricDistance(c.mae3)}</b> (감소 ${metricDistance(c.reduction)})`;}
  const isSofaDetail = () => {const c=diagnosticCases[state.filterIndex];return c.scene==='sofa'&&c.frame===766;};
  function renderSofaDetail() {
    const section=$('#sofa-detail');section.hidden=!isSofaDetail();
    if(!isSofaDetail()){section.innerHTML='';return;}
    const c=diagnosticCases[state.filterIndex];
    section.innerHTML=`<div class="sofa-detail-heading"><div><p class="eyebrow">Sofa · 0766 / source 0728</p></div><p class="interaction-hint"><span class="hint-icon" aria-hidden="true">☝</span><span><b>막대나 관측점</b>을 선택하면 아래 <b>모든 map의 같은 위치</b>가 강조됩니다.</span></p></div><div class="sofa-analysis"><div><h4>ToF observations & LOO estimates</h4><div id="estimate-chart"></div><div class="chart-key"><span><i class="dot" style="--key:#384955"></i>Observed ToF</span><span><i class="diamond" style="--key:#377db4"></i>LOO estimate</span><span><i style="--key:#cf4e4b"></i>제거된 Z30</span></div><p class="small muted">가로축은 원본 h5의 ToF zone index(Z00–Z63)입니다. LOO estimate는 해당 관측 하나를 빼고 D₁을 나머지 ToF에 정합한 예측입니다.</p></div><aside class="sofa-change"><h4>Depth MAE · 조건 2 → 3</h4><div id="sofa-mae-bars"></div><p class="small muted">ToF ${c.rawTof} → ${c.keptTof}개 · ${fmt(c.reduction/c.mae2*100,1)}% 감소</p><p class="small muted">threshold를 넘은 ${c.aboveThreshold}개 중 residual 1위만 제거합니다. 1/${c.rawTof} &lt; 0.10 count gate도 통과합니다.</p></aside></div><div id="sofa-observation" class="sofa-observation" aria-live="polite"></div><p class="note">분홍 테두리는 선택한 ToF zone, 원은 관측 중심입니다. GT는 사후 확인에만 사용하며 필터 판정에는 사용하지 않습니다. 조건 3은 한 점 제거 후 DA V2도 재보정하므로 MAE 변화에는 두 과정이 함께 포함됩니다.</p>`;
    renderEstimateChart();renderSofaMae();
  }
  function renderSofaMae() {
    if(!isSofaDetail())return;const c=diagnosticCases[state.filterIndex];
    $('#sofa-mae-bars').innerHTML=[[2,c.mae2],[3,c.mae3]].map(([id,value])=>`<div class="mae-bar-row"><div><span>Condition ${id}</span><b>${metricDistance(value)}</b></div><div class="mae-bar-track"><span class="mae-bar c${id}" style="width:${value/c.mae2*100}%"></span></div></div>`).join('');
  }
  function renderEstimateChart() {
    if(!isSofaDetail())return;
    const c=diagnosticCases[state.filterIndex],points=c.candidates.filter(x=>x.valid_fit).sort((a,b)=>a.zone_id-b.zone_id);
    const w=640,h=300,p={left:60,right:18,top:32,bottom:65},iw=w-p.left-p.right,ih=h-p.top-p.bottom;
    const lo=Math.min(...points.map(x=>x.zone_id))-2,hi=Math.max(...points.map(x=>x.zone_id))+2;
    const max=Math.ceil(Math.max(...points.flatMap(x=>[x.tof_m,x.loo_estimate_m]))*1.15*2)/2;
    const sx=id=>p.left+(id-lo)/(hi-lo)*iw,sy=z=>p.top+ih*(1-z/max);
    let svg=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Sofa 0766 observed ToF and leave-one-out depth estimates"><text x="${p.left}" y="18" fill="#536872" font-size="14">Depth (${state.unit})</text>`;
    for(let i=0;i<=4;i++){const value=max*i/4,y=sy(value);svg+=`<line x1="${p.left}" x2="${w-p.right}" y1="${y}" y2="${y}" stroke="#e7ecef"/><text x="${p.left-9}" y="${y+5}" text-anchor="end" fill="#60717a" font-size="14">${fmt(value*factor(),state.unit==='cm'?0:2)}</text>`;}
    for(let id=Math.ceil(lo/8)*8;id<=hi;id+=8)svg+=`<text x="${sx(id)}" y="${h-p.bottom+24}" text-anchor="middle" fill="#536872" font-size="14">Z${String(id).padStart(2,'0')}</text>`;
    svg+=points.map((point,i)=>{const x=sx(point.zone_id),a=sy(point.tof_m),b=sy(point.loo_estimate_m),color=point.removed?'#cf4e4b':'#384955';return`<g data-estimate="${i}" data-zone="${point.zone_id}" role="button" tabindex="0" aria-label="${point.zone_label}, ToF ${distance(point.tof_m)}, LOO ${distance(point.loo_estimate_m)}"><rect class="estimate-selection" x="${x-7}" y="${p.top}" width="14" height="${ih}" fill="#f6379e" opacity="0"/><line x1="${x}" x2="${x}" y1="${a}" y2="${b}" stroke="${point.removed?'#cf4e4b':'#c3cdd4'}" stroke-width="2"/><circle cx="${x}" cy="${a}" r="5" fill="${color}"/><path d="M ${x} ${b-6} L ${x+6} ${b} L ${x} ${b+6} L ${x-6} ${b} Z" fill="white" stroke="${point.removed?'#cf4e4b':'#377db4'}" stroke-width="2"/><rect x="${x-7}" y="${p.top}" width="14" height="${ih}" fill="transparent"/></g>`;}).join('');
    svg+=`<text x="${p.left+iw/2}" y="${h-7}" text-anchor="middle" fill="#536872" font-size="14">Original ToF zone index</text></svg>`;
    $('#estimate-chart').innerHTML=svg;
    $$('#estimate-chart [data-estimate]').forEach(g=>{const show=()=>observation(points[+g.dataset.estimate]);g.addEventListener('pointerenter',show);g.addEventListener('focus',show);g.addEventListener('click',show);g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();show();}});});
  }
  function updateSofaObservation(point) {
    if(!isSofaDetail()||!$('#sofa-observation'))return;
    $$('.sofa-map-overlay').forEach(svg=>{svg.innerHTML=$('#filter-overlay').innerHTML;svg.dataset.zone=point.zone_label;});
    $$('#estimate-chart [data-zone]').forEach(g=>{const selected=+g.dataset.zone===point.zone_id;g.querySelector('.estimate-selection').setAttribute('opacity',selected?'.12':'0');g.setAttribute('aria-pressed',String(selected));});
    const values=[['Observed ToF',point.tof_m],['D₁ · before alignment',point.prior_depth_1_m],['LOO estimate',point.loo_estimate_m],['GT · center',point.gt_center_m]];
    $('#sofa-observation').innerHTML=`<div class="sofa-observation-title"><b>${point.zone_label} · rank ${point.residual_rank} · ${point.removed?'제거':'유지'}</b><span>Pixel (${point.pixel_x}, ${point.pixel_y}) · residual ${fmt(point.loo_relative_residual_pct,2)}% / threshold ${fmt(diagnosticCases[state.filterIndex].threshold*100,2)}%</span></div><dl>${values.map(([title,value])=>`<div><dt>${title}</dt><dd>${Number.isFinite(value)?distance(value):'유효값 없음'}</dd></div>`).join('')}</dl><p class="small muted">|ToF − GT center| ${distance(point.tof_gt_center_abs_error_m)} · GT zone의 유효 픽셀 ${fmt(point.gt_zone_valid_fraction*100,1)}% · 중앙값 ${distance(point.gt_zone_median_m)} · P10–P90 ${distance(point.gt_zone_p10_m)}–${distance(point.gt_zone_p90_m)}. 중심의 GT와 zone 전체의 분포를 함께 확인합니다.</p>`;
    $$('#residual-chart [data-zone]').forEach(g=>g.setAttribute('aria-pressed',String(+g.dataset.zone===point.zone_id)));
  }
  function renderFilter(index) {
    state.filterIndex=index;pressed('#filter-cases','case',index);
    const c=diagnosticCases[index],candidates=c.candidates.filter(x=>x.valid_fit).sort((a,b)=>a.residual_rank-b.residual_rank);
    const w=760,h=350,p={left:52,right:15,top:42,bottom:72},max=Math.max(...candidates.map(x=>x.loo_relative_residual_pct))*1.15;
    const iw=w-p.left-p.right,ih=h-p.top-p.bottom,scale=v=>p.top+ih*(1-v/max),bw=iw/candidates.length;
    let svg=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${c.label} frame ${c.frame}, LOO relative residual rank. Removed ${c.selected.zone_label}."><text x="${p.left}" y="20" fill="#536872" font-size="14">LOO relative residual (%)</text>`;
    for(let i=0;i<=4;i++){const v=max*i/4,y=scale(v);svg+=`<line x1="${p.left}" x2="${w-p.right}" y1="${y}" y2="${y}" stroke="#e7ecef"/><text x="${p.left-8}" y="${y+5}" text-anchor="end" fill="#60717a" font-size="14">${Math.round(v)}</text>`;}
    svg+=candidates.map((x,i)=>{const value=x.loo_relative_residual_pct,px=p.left+i*bw,py=scale(value),color=x.removed?'#cf4e4b':value>c.threshold*100?'#d2a05e':'#8ba4b8';return`<g data-observation="${i}" data-zone="${x.zone_id}" tabindex="0" role="button" aria-label="${x.zone_label}, residual ${fmt(value,2)} percent, ${x.removed?'removed':'kept'}"><rect x="${px+1}" y="${py}" width="${Math.max(2,bw-2)}" height="${p.top+ih-py}" fill="${color}"/><text transform="translate(${px+bw*.6},${p.top+ih+10}) rotate(-90)" text-anchor="end" fill="#536872" font-size="14">${x.zone_label}</text></g>`;}).join('');
    svg+=`<line x1="${p.left}" x2="${w-p.right}" y1="${scale(c.threshold*100)}" y2="${scale(c.threshold*100)}" stroke="#263c46" stroke-dasharray="6 4" stroke-width="1.5"/><text x="${w-p.right}" y="20" text-anchor="end" fill="#536872" font-size="14">threshold ${fmt(c.threshold*100,2)}% · N=${c.rawTof}</text></svg>`;
    $('#residual-chart').innerHTML=svg;$('#filter-rgb').src=c.images.rgb;
    $$('#residual-chart [data-observation]').forEach(g=>{const show=()=>observation(candidates[+g.dataset.observation]);g.addEventListener('pointerenter',show);g.addEventListener('focus',show);g.addEventListener('click',show);g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();show();}});});
    renderFilterConclusion();renderSofaDetail();
    const gallery=[['gt_depth','GT depth','depth'],['condition_2_depth','Condition 2 depth','depth'],['condition_3_depth','Condition 3 depth','depth'],['rgb','RGB',null],['condition_2_abs_error','Condition 2 |error|','error'],['condition_3_abs_error','Condition 3 |error|','error']];
    $('#diagnostic-images').open=isSofaDetail();
    $('#diagnostic-gallery').innerHTML=gallery.map(([key,title,kind])=>`<figure><div class="diagnostic-map"><img src="${c.images[key]}" width="640" height="480" loading="lazy" alt="${c.label} frame ${c.frame}, ${title}" tabindex="0" role="button" data-caption="${title}" data-kind="${kind||''}">${isSofaDetail()?'<svg class="sofa-map-overlay" viewBox="0 0 640 480" aria-hidden="true"></svg>':''}</div><figcaption>${title}</figcaption>${kind?`<div class="mini-scale" data-scale="${kind}" data-mini="true">${scaleHTML(kind,true)}</div>`:''}</figure>`).join('');
    observation(c.selected);
    $$('#diagnostic-gallery img').forEach(image=>{const open=()=>modal(image.src,`${c.label} ${String(c.frame).padStart(4,'0')} · ${image.dataset.caption}`,image.dataset.kind||null);image.addEventListener('click',open);image.addEventListener('keydown',e=>{if(e.key==='Enter')open();});});
  }
  $('#filter-cases').addEventListener('click',e=>{const b=e.target.closest('[data-case]');if(b)renderFilter(+b.dataset.case);});
  function setUnit(unit){if(!['m','cm'].includes(unit))return;state.unit=unit;$$('.unit-switch [data-unit]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.unit===unit)));renderDepthMetrics(state.metricScene);refreshScales();updateSelectedCondition();$$('[data-card-mae]').forEach(n=>n.textContent=`MAE ${metricDistance(currentExample().scores[n.dataset.cardMae].mae_m)}`);renderEstimateChart();renderSofaMae();if(activeObservation)observation(activeObservation);renderFilterConclusion();$$('.length-value[data-metres]').forEach(n=>n.textContent=metricDistance(+n.dataset.metres));if($('#image-dialog').open&&modalKind)$('#dialog-scale').innerHTML=scaleHTML(modalKind);updatePixelReadout();}
  $$('.unit-switch [data-unit]').forEach(b=>b.addEventListener('click',()=>setUnit(b.dataset.unit)));
  const video=$('#result-video');video.poster=D.video.poster;video.src=D.video.src;
  $('#paper-meshes').innerHTML=['office','sofa'].map(scene=>`<figure><img loading="lazy" src="${D.paperAssets[scene]}" width="1218" height="698" alt="ToF-Splatting 저자의 ${scene==='office'?'Office':'Sofa'} mesh, 원논문 Figure 3"><figcaption><b>${scene==='office'?'Office':'Sofa'}</b>ToF-Splatting 저자 결과 · Figure 3</figcaption></figure>`).join('');
  $('#download-links').innerHTML=`<a href="${D.downloads.depthMetrics}" download>깊이 지표 JSON</a><a href="${D.downloads.filterDeltas}" download>필터 전후 MAE CSV</a>`;
  const observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting)$$('nav a').forEach(a=>a.classList.toggle('active',a.hash===`#${e.target.id}`));},{rootMargin:'-100px 0px -65% 0px'});$$('section[id]').forEach(s=>observer.observe(s));
  renderDepthMetrics('office2');renderFilter(0);updateExplorer();setUnit('cm');
  window.RESULTS_UI={state,updateExplorer,renderFilter,setUnit,scaleHTML};
})();
