"use strict";

/* ============================================================
   ЗВУК: современный WebAudio-движок (v3).
   - Мастер-шина: компрессор-лимитер (склейка + защита от клиппинга)
   - Реверберация цеха: свёрточный реверб с процедурной impulse response
   - Пространственный звук: HRTF-панорамы PannerNode — источники
     позиционируются по координатам канваса сварочного стола (960×470),
     а атмосферы — в мире с настоящей глубиной (makeAmbPanner)
   - Всё синтезируется на лету (без файлов), громкость из save.volume
   Публичный API (старый): playTone/playClick/playBuy/playError/
   playMaskClank/playMaskLift — вызовы в экранах менять не нужно.
   v3: меню — масштабная композиция «живой цех» (рокот, вентиляция,
   два сварочных поста, прессы, болгарка, кузня, лязги, кран,
   погрузчик, крики); пролог — кинематический билд audioHum +
   акценты audioPulseR/audioSwell; кабинет Михалыча — глухой цех
   за стеной + часы + скрип кресла.
   API: arcStart/arcUpdate/arcStop, playStuck, playUnstick,
   playBurnthrough, playHammerHit, brushScrub/brushStop, playFlashZap,
   playVerdict, ambienceStart/Stop, menuAmbienceStart/Stop,
   officeAmbienceStart/Stop, audioHum/audioWhoosh/audioDing,
   audioPulseR/audioSwell, setAudioVolume, ensureCtx/onAudioReady.
   ============================================================ */

/* ---------- координаты сварочного стола для панорамы ---------- */
const AUD_CVW = 960, AUD_CVH = 470;   // внутреннее разрешение канваса стола
const AUD_SPREAD_X = 3.6, AUD_SPREAD_Y = 1.8, AUD_DEPTH = -1.15;

let audioCtx = null;
let masterGain = null;      // общая громкость (после неё — компрессор)
let reverbBus = null;       // вход реверб-шины
let whiteBuf = null;        // кэш белого шума
let brownBuf = null;        // кэш коричневого шума
const readyCbs = [];        // колбэки «контекст готов» (preload)

/* ============================================================
   КОНТЕКСТ И МASTER-Шина
   ============================================================ */
function ensureCtx(){
  if(audioCtx){
    if(audioCtx.state === "suspended"){ try{ audioCtx.resume(); }catch(e){} }
    return audioCtx;
  }
  try{
    const AC = window.AudioContext || window.webkitAudioContext;
    if(!AC) return null;
    audioCtx = new AC();
    buildGraph();
    for(const cb of readyCbs){ try{ cb(audioCtx); }catch(e){} }
    readyCbs.length = 0;
    return audioCtx;
  }catch(e){ audioCtx = null; return null; }
}

function onAudioReady(cb){
  if(audioCtx){ try{ cb(audioCtx); }catch(e){} return; }
  readyCbs.push(cb);
}

/* Контекст создаётся лениво (браузерная политика жеста), но подхватываем
   любой первый жест и просыпаемся после переключения вкладок */
["pointerdown", "keydown"].forEach(ev => {
  window.addEventListener(ev, () => ensureCtx(), true);
});

function volOf(){
  try{ return (typeof save !== "undefined" && save && typeof save.volume === "number") ? save.volume : 50; }
  catch(e){ return 50; }
}
function volumeCurve(v){
  v = Math.max(0, Math.min(100, v)) / 100;
  return Math.pow(v, 1.6) * 0.9;      // перцептивная кривая + запас под лимитер
}

/* Якорное событие перед автоматизацией: Chrome не запускает ramp/target,
   если у параметра нет предшествующего setValueAtTime — без него звук
   застывает на начальной громкости */
function anchorParam(param, t){
  try{ param.setValueAtTime(param.value, t); }catch(e){}
}

function buildGraph(){
  const ctx = audioCtx;
  /* Лимитер: мягко склеивает плотные миксы и не даёт клиппинга */
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 10;
  comp.ratio.value = 5;
  comp.attack.value = 0.004;
  comp.release.value = 0.22;
  comp.connect(ctx.destination);

  masterGain = ctx.createGain();
  masterGain.gain.value = volumeCurve(volOf());
  masterGain.connect(comp);

  /* Реверб цеха: процедурная impulse response (короткий металлический зал) */
  try{
    const conv = ctx.createConvolver();
    conv.buffer = makeWorkshopIR(1.15, 2.7);
    reverbBus = ctx.createGain();
    reverbBus.gain.value = 0.9;
    reverbBus.connect(conv);
    conv.connect(masterGain);
  }catch(e){ reverbBus = null; }

  /* Слушатель: в центре, смотрит вдоль -Z (как спрятан в PannerNode-координатах) */
  try{
    const l = ctx.listener;
    if(l.positionX){
      l.positionX.value = 0; l.positionY.value = 0; l.positionZ.value = 0;
      l.forwardX.value = 0; l.forwardY.value = 0; l.forwardZ.value = -1;
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    }else if(l.setPosition){
      l.setPosition(0, 0, 0);
      l.setOrientation(0, 0, -1, 0, 1, 0);
    }
  }catch(e){}

  whiteBuf = makeNoiseBuffer("white", 2.0);
  brownBuf = makeNoiseBuffer("brown", 2.0);
}

/* Громкость в реальном времени (слайдер настроек) */
function setAudioVolume(v){
  try{
    if(!masterGain) return;
    const t = audioCtx.currentTime;
    masterGain.gain.cancelScheduledValues(t);
    anchorParam(masterGain.gain, t);
    masterGain.gain.linearRampToValueAtTime(volumeCurve(v), t + 0.06);
  }catch(e){}
}

/* ============================================================
   БУФЕРЫ ШУМА И REVERB-IR
   ============================================================ */
function makeNoiseBuffer(kind, seconds){
  const ctx = audioCtx;
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for(let ch = 0; ch < 2; ch++){
    const d = buf.getChannelData(ch);
    if(kind === "brown"){
      let last = 0;
      for(let i = 0; i < len; i++){
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.2;               // нормировка после интеграции
      }
    }else{
      for(let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
  }
  return buf;
}

/* Impulse response «металлического цеха»: экспоненциальный шумовой хвост,
   горсть ранних отражений и однополюсный ФНЧ для темноты стен */
function makeWorkshopIR(seconds, decayPow){
  const ctx = audioCtx;
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  const reflections = [[0.007, .5], [0.013, .42], [0.023, .34], [0.031, .27], [0.044, .2]];
  for(let ch = 0; ch < 2; ch++){
    const d = buf.getChannelData(ch);
    let lp = 0;
    for(let i = 0; i < len; i++){
      const t = i / len;
      let v = (Math.random() * 2 - 1) * Math.pow(1 - t, decayPow);
      lp += (v - lp) * 0.34;            // темнее к хвосту
      d[i] = lp;
    }
    for(const [ms, amp] of reflections){
      const idx = Math.floor((ms + (ch ? 0.0013 : 0)) * ctx.sampleRate);
      if(idx < len) d[idx] += amp * (ch ? -1 : 1) * 0.6;
    }
  }
  return buf;
}

/* ============================================================
   ПРОСТРАНСТВО: панорама по координатам канваса стола
   ============================================================ */
function makeSpatial(x, y){
  const ctx = audioCtx;
  /* Позиция в «мире» слушателя: x — лево/право, y — верх/низ, z — перед лицом */
  const wx = ((x == null ? AUD_CVW / 2 : x) / AUD_CVW - 0.5) * AUD_SPREAD_X;
  const wy = -((y == null ? AUD_CVH / 2 : y) / AUD_CVH - 0.5) * AUD_SPREAD_Y;
  let node = null, kind = "none";
  try{
    if(ctx.createPanner){
      node = ctx.createPanner();
      node.panningModel = "HRTF";
      node.distanceModel = "inverse";
      node.refDistance = 1.4;
      node.rolloffFactor = 0.65;
      node.maxDistance = 14;
      kind = "panner";
    }else if(ctx.createStereoPanner){
      node = ctx.createStereoPanner();
      kind = "stereo";
    }
  }catch(e){ node = null; }
  if(!node) return { node: null, move(){} };

  const place = (px, py, smooth) => {
    const nx = (px / AUD_CVW - 0.5) * AUD_SPREAD_X;
    const ny = -(py / AUD_CVH - 0.5) * AUD_SPREAD_Y;
    try{
      if(kind === "panner"){
        if(node.positionX){
          if(smooth){
            anchorParam(node.positionX, ctx.currentTime);
            anchorParam(node.positionY, ctx.currentTime);
            node.positionX.setTargetAtTime(nx, ctx.currentTime, 0.04);
            node.positionY.setTargetAtTime(ny, ctx.currentTime, 0.04);
          }else{
            node.positionX.value = nx;
            node.positionY.value = ny;
          }
        }else{
          node.setPosition(nx, ny, AUD_DEPTH);
        }
      }else{
        const pan = Math.max(-1, Math.min(1, (px / AUD_CVW - 0.5) * 2));
        if(smooth){ anchorParam(node.pan, ctx.currentTime); node.pan.setTargetAtTime(pan, ctx.currentTime, 0.04); }
        else node.pan.value = pan;
      }
    }catch(e){}
  };
  place(x == null ? AUD_CVW / 2 : x, y == null ? AUD_CVH / 2 : y, false);
  return { node, move: (px, py) => place(px, py, true) };
}

/* Маршрутизация одноголостного звука:
   node → [пространство] → master (+ посылка в реверб) */
function route(node, x, y, rev){
  const ctx = audioCtx;
  let tail = node;
  if(x != null && y != null){
    const sp = makeSpatial(x, y);
    if(sp.node){ node.connect(sp.node); tail = sp.node; }
  }
  tail.connect(masterGain);
  if(rev > 0 && reverbBus){
    try{
      const s = ctx.createGain();
      s.gain.value = rev;
      tail.connect(s);
      s.connect(reverbBus);
    }catch(e){}
  }
}

/* ============================================================
   АТМОСФЕРНАЯ СВИТА: панорамы с настоящей глубиной.
   makeAmbPanner ставит источник в мир слушателя (x — лево/право,
   y — верх/низ, z — глубина ВПЕРЕДИ, отрицательная), поэтому
   дальние фоны звучат дальше и тише, чем ближние. ambGrain/ambTone —
   зеркала noiseGrain/toneGrain под такой панорамой и собственную
   реверб-шину композиции (чтобы стоп гасил и хвосты).
   ============================================================ */
function makeAmbPanner(x, y, z){
  const ctx = audioCtx;
  let node = null, kind = "none";
  try{
    if(ctx.createPanner){
      node = ctx.createPanner();
      node.panningModel = "HRTF";
      node.distanceModel = "inverse";
      node.refDistance = 1.6;
      node.rolloffFactor = 0.7;
      node.maxDistance = 40;
      kind = "panner";
    }else if(ctx.createStereoPanner){
      node = ctx.createStereoPanner();
      kind = "stereo";
    }
  }catch(e){ node = null; }
  if(!node) return { node: null, set(){}, glide(){} };
  const apply = (px, py, pz) => {
    try{
      if(kind === "panner"){
        if(node.positionX){ node.positionX.value = px; node.positionY.value = py; node.positionZ.value = pz; }
        else node.setPosition(px, py, pz);
      }else{
        node.pan.value = Math.max(-1, Math.min(1, px / 5));
      }
    }catch(e){}
  };
  apply(x == null ? 0 : x, y == null ? 0 : y, z == null ? -4 : z);
  return {
    node, kind,
    set: apply,
    /* Плавный переезд в новую точку (проезжающий погрузчик) */
    glide(px, py, pz, dur){
      try{
        const t = ctx.currentTime;
        if(kind === "panner" && node.positionX){
          anchorParam(node.positionX, t); anchorParam(node.positionY, t); anchorParam(node.positionZ, t);
          node.positionX.linearRampToValueAtTime(px, t + dur);
          node.positionY.linearRampToValueAtTime(py, t + dur);
          node.positionZ.linearRampToValueAtTime(pz, t + dur);
        }else apply(px, py, pz);
      }catch(e){}
    }
  };
}

/* Маршрутизация атмосферного источника:
   node → [панорама] → dest (шина композиции) + посылка в его реверб-вход */
function ambRoute(node, pan, rev, dest, revBus){
  const ctx = audioCtx;
  let tail = node;
  if(pan && pan.node){ node.connect(pan.node); tail = pan.node; }
  tail.connect(dest || masterGain);
  if(rev > 0){
    const rb = revBus || reverbBus;
    if(rb){
      try{
        const s = ctx.createGain();
        s.gain.value = rev;
        tail.connect(s);
        s.connect(rb);
      }catch(e){}
    }
  }
}

/* Шумовой гран через атмосферную панораму (треск, лязг, транзиенты) */
function ambGrain(t0, dur, filterType, freq, q, peak, pan, rev, dest, revBus){
  const ctx = audioCtx;
  const src = ctx.createBufferSource();
  src.buffer = whiteBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = filterType;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.004, dur * 0.3));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f); f.connect(g);
  ambRoute(g, pan, rev || 0, dest, revBus);
  const off = Math.random() * Math.max(0, whiteBuf.duration - dur - 0.05);
  src.start(t0, off);
  src.stop(t0 + dur + 0.02);
}

/* Одиночный тон через атмосферную панораму (тело ударов, моторы, звон) */
function ambTone(t0, type, f0, f1, dur, peak, pan, rev, dest, revBus){
  const ctx = audioCtx;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if(f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur * 0.9);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  ambRoute(g, pan, rev || 0, dest, revBus);
  o.start(t0);
  o.stop(t0 + dur + 0.03);
}

/* Короткий шумовой гран (щелчки, треск, транзиентные удары) */
function noiseGrain(t0, dur, filterType, freq, q, peak, x, y, rev){
  const ctx = audioCtx;
  const src = ctx.createBufferSource();
  src.buffer = whiteBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = filterType;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.004, dur * 0.3));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f); f.connect(g);
  route(g, x, y, rev || 0);
  const off = Math.random() * Math.max(0, whiteBuf.duration - dur - 0.05);
  src.start(t0, off);
  src.stop(t0 + dur + 0.02);
}

/* Одиночный осциллятор с огибающей */
function toneGrain(t0, type, f0, f1, dur, peak, x, y, rev){
  const ctx = audioCtx;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if(f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur * 0.9);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  route(g, x, y, rev || 0);
  o.start(t0);
  o.stop(t0 + dur + 0.03);
}

/* ============================================================
   UI-ЗВУКИ (старый API сохранён, качество новое)
   ============================================================ */

/* Универсальный тон — оставлен как util для экранов */
function playTone(freq, dur, type){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    toneGrain(ctx.currentTime, type === "square" ? "triangle" : (type || "sine"),
               freq, freq * 0.94, dur, 0.09, null, null, 0.1);
  }catch(e){ /* звук не критичен */ }
}

/* Клик: мягкий «тик» — шумовой щелчок + короткое тело, без резкого писка */
function playClick(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    const j = 0.94 + Math.random() * 0.12;
    noiseGrain(t0, 0.014, "bandpass", 2500 * j, 1.8, 0.075, null, null, 0.05);
    toneGrain(t0, "sine", 230 * j, 165, 0.05, 0.06, null, null, 0.05);
  }catch(e){}
}

/* Покупка: светлый двухнотный перезвон + шиммер, с ревером */
function playBuy(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    const notes = [[1046.5, 0], [1568.0, 0.07]];
    for(const [f, dt] of notes){
      toneGrain(t0 + dt, "sine", f, f, 0.32, 0.085, null, null, 0.35);
      toneGrain(t0 + dt, "triangle", f * 2, f * 2, 0.14, 0.02, null, null, 0.3);
    }
    noiseGrain(t0 + 0.05, 0.12, "highpass", 7000, 0.8, 0.022, null, null, 0.3);
  }catch(e){}
}

/* Ошибка: глухой низкий «удар-простона» вместо пилы */
function playError(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    toneGrain(t0, "sine", 138, 62, 0.3, 0.15, null, null, 0.12);
    toneGrain(t0, "sine", 141.5, 64, 0.3, 0.09, null, null, 0.12);  // биение
    noiseGrain(t0, 0.07, "lowpass", 260, 0.7, 0.09, null, null, 0.08);
  }catch(e){}
}

/* ============================================================
   МАСКА
   ============================================================ */

/* Посадка маски: металлический «клац» — негармонические партиалы,
   низкое тело, шумовой транзиент, ревер цеха. По центру сцены. */
function playMaskClank(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    const X = AUD_CVW / 2, Y = 190;
    /* тело: корпус сел на лицо */
    toneGrain(t0, "sine", 92, 54, 0.2, 0.2, X, Y, 0.3);
    /* негармонический звон стекла и рамы фильтра */
    const parts = [[521, .30, .055], [779, .24, .042], [1163, .18, .028], [1650, .13, .018]];
    for(const [f, dec, amp] of parts){
      const j = 0.97 + Math.random() * 0.06;
      toneGrain(t0 + Math.random() * 0.004, "triangle", f * j, f * j * 0.985, dec, amp, X, Y, 0.35);
    }
    /* клёпки обруча */
    noiseGrain(t0, 0.016, "highpass", 2600, 1, 0.1, X, Y, 0.2);
  }catch(e){}
}

/* Подъём маски: лёгкая пружина — щелчок, подскок тона и короткий звон */
function playMaskLift(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    const X = AUD_CVW / 2, Y = 190;
    noiseGrain(t0, 0.01, "highpass", 3200, 1, 0.055, X, Y, 0.15);
    toneGrain(t0, "sine", 470, 950, 0.06, 0.045, X, Y, 0.15);
    toneGrain(t0 + 0.03, "triangle", 1350, 1300, 0.1, 0.028, X, Y, 0.2);
  }catch(e){}
}

/* ============================================================
   СВАРОЧНАЯ ДУГА: розжиг, непрерывный голос, обрыв
   Голос дуги — три слоя (шипение, низкий рокот, сетевой гул) +
   случайные трескующие зёрна; всё пространственно и зависит от тока.
   ============================================================ */
let arcVoice = null;

function arcStart(x, y, current, isMig){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    arcStop(true);
    const t0 = ctx.currentTime;
    const i = Math.max(0, Math.min(1, ((current || 90) - 40) / 160));  // 40..200 А

    /* Розжиг: вспышка-«запц» + шумовой щелчок */
    toneGrain(t0, "square", 1900, 160, 0.06, 0.09, x, y, 0.2);
    noiseGrain(t0, 0.05, "highpass", 1300, 0.8, 0.11, x, y, 0.2);

    const sp = makeSpatial(x, y);
    const vGain = ctx.createGain();
    vGain.gain.setValueAtTime(0.0001, t0);
    vGain.gain.linearRampToValueAtTime(1, t0 + 0.09);

    /* Слой 1: шипение дуги (полосовой шум) */
    const hiss = ctx.createBufferSource();
    hiss.buffer = whiteBuf; hiss.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1300 + 1800 * i + (isMig ? 400 : 0);
    bp.Q.value = 0.7;
    const gH = ctx.createGain();
    gH.gain.value = (isMig ? 0.055 : 0.04) + 0.1 * i;
    hiss.connect(bp); bp.connect(gH); gH.connect(vGain);

    /* Слой 2: низкий рокот (коричневый шум) */
    const rum = ctx.createBufferSource();
    rum.buffer = brownBuf; rum.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = 150;
    const gR = ctx.createGain();
    gR.gain.value = 0.06 + 0.05 * i;
    rum.connect(lp); lp.connect(gR); gR.connect(vGain);

    /* Слой 3: сетевой гул аппарата (100 А·после выпрямления) */
    const buzz = ctx.createOscillator();
    buzz.type = "sawtooth";
    buzz.frequency.value = 100;
    const gB = ctx.createGain();
    gB.gain.value = 0.008 + 0.02 * i;
    const bLp = ctx.createBiquadFilter();
    bLp.type = "lowpass"; bLp.frequency.value = 700;
    buzz.connect(bLp); bLp.connect(gB); gB.connect(vGain);

    if(sp.node){ vGain.connect(sp.node); sp.node.connect(masterGain); }
    else vGain.connect(masterGain);
    if(reverbBus){
      try{
        const s = ctx.createGain();
        s.gain.value = 0.2;
        vGain.connect(s); s.connect(reverbBus);
      }catch(e){}
    }

    hiss.start(t0); rum.start(t0); buzz.start(t0);

    arcVoice = {
      vGain, sp, bp, gH, gR, gB,
      srcs: [hiss, rum, buzz],
      current: current || 90,
      isMig: !!isMig,
      crackT: 0
    };
    scheduleCrackle();
  }catch(e){}
}

/* Треск дуги: случайные короткие зёрна с плавающим темпом */
function scheduleCrackle(){
  if(!arcVoice) return;
  const v = arcVoice;
  try{
    const ctx = audioCtx;
    const t0 = ctx.currentTime;
    const i = Math.max(0, Math.min(1, (v.current - 40) / 160));
    /* ММА трещит ярче и чаще, MIG — ровнее */
    const grainDur = 0.004 + Math.random() * (v.isMig ? 0.008 : 0.016);
    const peak = (0.015 + Math.random() * 0.055) * (0.45 + 0.75 * i);
    const src = ctx.createBufferSource();
    src.buffer = whiteBuf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 800 + Math.random() * 4800;
    f.Q.value = 2.5 + Math.random() * 3.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + grainDur);
    src.connect(f); f.connect(g); g.connect(v.vGain);   // через общий голос → панорама+реверб
    const off = Math.random() * Math.max(0, whiteBuf.duration - 0.1);
    src.start(t0, off);
    src.stop(t0 + grainDur + 0.02);
  }catch(e){}
  const gap = (arcVoice && arcVoice.isMig ? 45 : 25) + Math.random() * (arcVoice && arcVoice.isMig ? 130 : 95);
  if(arcVoice) arcVoice.crackT = setTimeout(scheduleCrackle, gap);
}

/* Дуга движется/меняет ток — обновляем панораму и яркость голоса */
function arcUpdate(x, y, current){
  try{
    if(!arcVoice || !arcVoice.vGain) return;
    const v = arcVoice;
    /* мёртвая зона: панораму трогаем только при заметном сдвиге жала */
    if(x != null && y != null && (Math.abs(x - (v.lastX == null ? -99 : v.lastX)) > 1.5 ||
                                  Math.abs(y - (v.lastY == null ? -99 : v.lastY)) > 1.5)){
      v.lastX = x; v.lastY = y;
      v.sp.move(x, y);
    }
    if(typeof current === "number" && Math.abs(current - v.current) >= 5){
      v.current = current;
      const i = Math.max(0, Math.min(1, (current - 40) / 160));
      const t = audioCtx.currentTime;
      anchorParam(v.bp.frequency, t);
      anchorParam(v.gH.gain, t);
      anchorParam(v.gR.gain, t);
      anchorParam(v.gB.gain, t);
      v.bp.frequency.setTargetAtTime(1300 + 1800 * i + (v.isMig ? 400 : 0), t, 0.08);
      v.gH.gain.setTargetAtTime((v.isMig ? 0.055 : 0.04) + 0.1 * i, t, 0.08);
      v.gR.gain.setTargetAtTime(0.06 + 0.05 * i, t, 0.08);
      v.gB.gain.setTargetAtTime(0.008 + 0.02 * i, t, 0.08);
    }
  }catch(e){}
}

/* Обрыв дуги: быстрый фейд + короткий «пыль-выдох» */
function arcStop(instant){
  try{
    if(!arcVoice) return;
    const v = arcVoice;
    arcVoice = null;
    clearTimeout(v.crackT);
    const ctx = audioCtx;
    const t = ctx.currentTime;
    const fade = instant ? 0.03 : 0.12;
    v.vGain.gain.cancelScheduledValues(t);
    anchorParam(v.vGain.gain, t);
    v.vGain.gain.setTargetAtTime(0.0001, t, fade / 3);
    for(const s of v.srcs){ try{ s.stop(t + fade + 0.25); }catch(e){} }
    if(!instant){
      noiseGrain(t, 0.16, "lowpass", 500, 0.7, 0.04, null, null, 0.15);
    }
  }catch(e){}
}

/* ---------- Залипание / отлип / прожог электрода ---------- */

/* Электрод прилип: гулкое гудение короткого замыкания + шипение */
function playStuck(x, y){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    toneGrain(t0, "sawtooth", 97, 92, 0.5, 0.1, x, y, 0.2);
    toneGrain(t0, "sine", 103.5, 98, 0.5, 0.08, x, y, 0.2);   // биение с предыдущим
    toneGrain(t0, "square", 48, 46, 0.4, 0.035, x, y, 0.1);
    noiseGrain(t0, 0.45, "bandpass", 2600, 1.1, 0.045, x, y, 0.2);
    toneGrain(t0, "sine", 110, 70, 0.1, 0.13, x, y, 0.1);     // удар-прилип
  }catch(e){}
}

/* Оторвал: шумовой щелчок + восходящий «чпак» + металлический призвук */
function playUnstick(x, y){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    noiseGrain(t0, 0.012, "highpass", 1900, 1, 0.1, x, y, 0.15);
    toneGrain(t0, "sine", 230, 690, 0.09, 0.06, x, y, 0.15);
    toneGrain(t0 + 0.02, "triangle", 920, 880, 0.12, 0.03, x, y, 0.2);
  }catch(e){}
}

/* Прожог: низкий «бах-свист» + шипящий хвост прогарa */
function playBurnthrough(x, y){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const ctxT = audioCtx.currentTime;
    toneGrain(ctxT, "square", 640, 110, 0.22, 0.08, x, y, 0.25);
    /* шумовой щелчок со свипом фильтра вниз — «пробило» */
    const t0 = ctxT;
    const src = audioCtx.createBufferSource();
    src.buffer = whiteBuf; src.loop = true;
    const f = audioCtx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(2800, t0);
    f.frequency.exponentialRampToValueAtTime(260, t0 + 0.3);
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.14, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.32);
    src.connect(f); f.connect(g);
    route(g, x, y, 0.25);
    const off = Math.random() * Math.max(0, whiteBuf.duration - 0.4);
    src.start(t0, off); src.stop(t0 + 0.35);
    /* шипение прожара */
    noiseGrain(t0 + 0.05, 0.6, "bandpass", 3200, 1.2, 0.04, x, y, 0.2);
  }catch(e){}
}

/* Вспышка дуги без маски — ослепляющий «зип» */
function playFlashZap(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    noiseGrain(t0, 0.13, "highpass", 1600, 0.8, 0.16, null, null, 0.3);
    toneGrain(t0, "sine", 2800, 350, 0.14, 0.09, null, null, 0.3);
  }catch(e){}
}

/* ============================================================
   ФАЗА ЗАЧИСТКИ: молоток и щётка
   ============================================================ */

/* Удар молотком-шлакоотбойником. strong=true — попал по шлаку (звонкий
   негармонический лязг), false — промах по металлу (глухой «тык»). */
function playHammerHit(x, y, strong){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    const base = 0.92 + Math.random() * 0.16;      // каждый удар чуть свой
    if(strong){
      /* тело удара */
      toneGrain(t0, "sine", 118 * base, 68, 0.13, 0.17, x, y, 0.2);
      /* негармонические партиалы отбитого шлака и стали */
      const parts = [[314, .5, .085], [487, .42, .065], [731, .34, .045], [1097, .26, .032], [1643, .2, .018]];
      for(const [f, dec, amp] of parts){
        const j = 0.96 + Math.random() * 0.08;
        toneGrain(t0 + Math.random() * 0.003, Math.random() < 0.5 ? "triangle" : "sine",
                  f * base * j, f * base * j * 0.99, dec, amp, x, y, 0.35);
      }
      /* транзиент */
      noiseGrain(t0, 0.01, "highpass", 1400, 1, 0.14, x, y, 0.2);
    }else{
      /* промах по чистому металлу — короткий тугой «тык-цвонь» */
      toneGrain(t0, "sine", 175 * base, 150, 0.05, 0.08, x, y, 0.1);
      toneGrain(t0, "triangle", 1870 * base, 1800, 0.1, 0.04, x, y, 0.12);
      toneGrain(t0, "triangle", 2810 * base, 2700, 0.07, 0.022, x, y, 0.12);
      noiseGrain(t0, 0.006, "highpass", 3000, 1, 0.05, x, y, 0.08);
    }
  }catch(e){}
}

/* Щётка: непрерывный «шшш-скраб», громкость и яркость — от скорости
   протяжки; сам затухает, если движение прекратилось */
let brushVoice = null;

function brushScrub(speed, x, y){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t = ctx.currentTime;
    if(!brushVoice){
      const sp = makeSpatial(x, y);
      const vGain = ctx.createGain();
      vGain.gain.value = 0.0001;
      const src = ctx.createBufferSource();
      src.buffer = whiteBuf; src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass"; bp.frequency.value = 2100; bp.Q.value = 0.9;
      const gMain = ctx.createGain(); gMain.gain.value = 1;
      /* верхний «скрип» щетины */
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass"; hp.frequency.value = 5200;
      const gShim = ctx.createGain(); gShim.gain.value = 0.35;
      src.connect(bp); bp.connect(gMain); gMain.connect(vGain);
      src.connect(hp); hp.connect(gShim); gShim.connect(vGain);
      if(sp.node){ vGain.connect(sp.node); sp.node.connect(masterGain); }
      else vGain.connect(masterGain);
      if(reverbBus){
        try{
          const s = ctx.createGain();
          s.gain.value = 0.12;
          vGain.connect(s); s.connect(reverbBus);
        }catch(e){}
      }
      src.start(t);
      brushVoice = { vGain, sp, bp, src };
    }
    const v = brushVoice;
    if(x != null && y != null) v.sp.move(x, y);
    const target = Math.max(0.0001, Math.min(1, speed / 26) * 0.085);
    v.vGain.gain.cancelScheduledValues(t);
    anchorParam(v.vGain.gain, t);
    v.vGain.gain.setTargetAtTime(target, t, 0.03);
    /* если движение прекратилось — плавно стихает через ~0.2 с */
    v.vGain.gain.setTargetAtTime(0.0001, t + 0.2, 0.1);
    anchorParam(v.bp.frequency, t);
    v.bp.frequency.setTargetAtTime(1900 + Math.min(speed, 32) * 85, t, 0.06);
  }catch(e){}
}

function brushStop(){
  try{
    if(!brushVoice) return;
    const v = brushVoice;
    brushVoice = null;
    const ctx = audioCtx;
    const t = ctx.currentTime;
    v.vGain.gain.cancelScheduledValues(t);
    anchorParam(v.vGain.gain, t);
    v.vGain.gain.setTargetAtTime(0.0001, t, 0.03);
    try{ v.src.stop(t + 0.25); }catch(e){}
  }catch(e){}
}

/* ============================================================
   ВЕРДИКТ И АТМОСФЕРА ЦЕХА
   ============================================================ */

/* Итог смены: светлая трезвучка при успехе, глухой нисходящий аккорд — при провале */
function playVerdict(good, delay){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime + (delay || 0);
    if(good){
      const notes = [[523.25, 0], [659.25, 0.09], [783.99, 0.18]];
      for(const [f, dt] of notes){
        toneGrain(t0 + dt, "sine", f, f, 0.5, 0.075, null, null, 0.45);
        toneGrain(t0 + dt, "triangle", f * 2, f * 2, 0.2, 0.016, null, null, 0.35);
      }
    }else{
      const notes = [[311.13, 0], [233.08, 0.16]];
      for(const [f, dt] of notes){
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = f;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass"; lp.frequency.value = 900;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0 + dt);
        g.gain.linearRampToValueAtTime(0.07, t0 + dt + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.45);
        o.connect(lp); lp.connect(g);
        route(g, null, null, 0.3);
        o.start(t0 + dt); o.stop(t0 + dt + 0.5);
      }
    }
  }catch(e){}
}

/* Атмосфера сварочного стола: тихий комнатный гул цеха (ровный фон,
   чтобы дуга и молоток звучали «в помещении», а не в вакууме) */
let ambience = null;

function ambienceStart(){
  try{
    if(ambience || volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1, t + 1.4);

    /* низкий рокот вентиляции */
    const src = ctx.createBufferSource();
    src.buffer = brownBuf; src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = 130;
    const g1 = ctx.createGain(); g1.gain.value = 0.016;
    src.connect(lp); lp.connect(g1); g1.connect(g);

    /* гул 50 Гц от сети цеха */
    const hum = ctx.createOscillator();
    hum.type = "sine"; hum.frequency.value = 50;
    const g2 = ctx.createGain(); g2.gain.value = 0.005;
    hum.connect(g2); g2.connect(g);

    g.connect(masterGain);
    src.start(t); hum.start(t);
    ambience = { g, srcs: [src, hum] };
  }catch(e){}
}

function ambienceStop(){
  try{
    if(!ambience) return;
    const a = ambience;
    ambience = null;
    const ctx = audioCtx;
    const t = ctx.currentTime;
    a.g.gain.cancelScheduledValues(t);
    anchorParam(a.g.gain, t);
    a.g.gain.setTargetAtTime(0.0001, t, 0.2);
    for(const s of a.srcs){ try{ s.stop(t + 1); }catch(e){} }
  }catch(e){}
}

/* ============================================================
   ЗВУКИ ПРОЛОГА (preload.js) — через общую шину и громкость.
   Гул загрузки — кинематический билд: глубокий саб-рокот «пробуждения
   цеха», тёмный пэд с медленно раскрывающимся фильтром (нарастание
   напряжения к Импульсам), сетевой дребезг и верхний shimmer.
   События пролога (пульс R, розжиг Импульса 1) имеют свои акценты.
   ============================================================ */

let humVoice = null;
function audioHum(on){
  try{
    /* нечего останавливать — контекст не создаём (иначе onAudioReady-колбэк
       запустит гул рекурсивно, и его тут же погасит) */
    if(!on && !humVoice) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t = ctx.currentTime;
    if(on && !humVoice){
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(1, t + 1.6);
      const srcs = [];

      /* Слой A: саб-рокот — стерео-коричневый шум + 41 Hz опора, «дыхание» */
      const subN = ctx.createBufferSource();
      subN.buffer = brownBuf; subN.loop = true;
      const subLp = ctx.createBiquadFilter();
      subLp.type = "lowpass"; subLp.frequency.value = 60;
      const subG = ctx.createGain(); subG.gain.value = 0.055;
      const br = ctx.createOscillator();            // дыхание ~0.13 Гц
      br.type = "sine"; br.frequency.value = 0.13;
      const brG = ctx.createGain(); brG.gain.value = 0.018;
      br.connect(brG); brG.connect(subG.gain);
      subN.connect(subLp); subLp.connect(subG); subG.connect(g);
      const subO = ctx.createOscillator();          // 41 Hz — фундамент
      subO.type = "sine"; subO.frequency.value = 41.2;
      const subOG = ctx.createGain(); subOG.gain.value = 0.026;
      subO.connect(subOG); subOG.connect(g);
      srcs.push(subN, br, subO);

      /* Слой B: тёмный пэд — расстроенные пилы через ФНЧ, который раскрывается
         за ~3 с (нарастание к Импульсу 1 и нырку камеры) */
      const padLp = ctx.createBiquadFilter();
      padLp.type = "lowpass"; padLp.Q.value = 1.1;
      padLp.frequency.setValueAtTime(110, t);
      padLp.frequency.setTargetAtTime(820, t + 0.4, 1.15);
      const padG = ctx.createGain();
      padG.gain.setValueAtTime(0.0001, t);
      padG.gain.linearRampToValueAtTime(0.03, t + 2.6);
      [[55, 1], [55.4, 0.8], [82.5, 0.55], [110.3, 0.4]].forEach(([f, a]) => {
        const o = ctx.createOscillator();
        o.type = "sawtooth"; o.frequency.value = f;
        const og = ctx.createGain(); og.gain.value = a;
        o.connect(og); og.connect(padLp);
        srcs.push(o);
      });
      padLp.connect(padG); padG.connect(g);

      /* Слой C: сетевой дребезг аппарата (100 Гц + призвуки) */
      const el = ctx.createOscillator();
      el.type = "sawtooth"; el.frequency.value = 100;
      const elLp = ctx.createBiquadFilter();
      elLp.type = "lowpass"; elLp.frequency.value = 420;
      const elG = ctx.createGain(); elG.gain.setValueAtTime(0.0001, t);
      elG.gain.linearRampToValueAtTime(0.009, t + 1.8);
      const trem = ctx.createOscillator();          // лёгкий дрейф громкости
      trem.type = "sine"; trem.frequency.value = 5.3;
      const tremG = ctx.createGain(); tremG.gain.value = 0.0025;
      trem.connect(tremG); tremG.connect(elG.gain);
      el.connect(elLp); elLp.connect(elG); elG.connect(g);
      srcs.push(el, trem);

      /* Слой D: верхний shimmer — «заряженность» воздуха, входит со второго такта */
      const sh = ctx.createOscillator();
      sh.type = "sine"; sh.frequency.value = 2637;   // E7
      const shG = ctx.createGain(); shG.gain.setValueAtTime(0.0001, t);
      shG.gain.linearRampToValueAtTime(0.0045, t + 2.9);
      const shT = ctx.createOscillator();            // мерцание ~6 Гц
      shT.type = "sine"; shT.frequency.value = 6.1;
      const shTG = ctx.createGain(); shTG.gain.value = 0.002;
      shT.connect(shTG); shTG.connect(shG.gain);
      sh.connect(shG); shG.connect(g);
      srcs.push(sh, shT);

      g.connect(masterGain);
      for(const s of srcs){ try{ s.start(t); }catch(e){} }
      humVoice = { g, srcs };
    }else if(!on && humVoice){
      const h = humVoice;
      humVoice = null;
      h.g.gain.cancelScheduledValues(t);
      anchorParam(h.g.gain, t);
      h.g.gain.linearRampToValueAtTime(0.0001, t + 0.5);
      for(const s of h.srcs){ try{ s.stop(t + 0.8); }catch(e){} }
    }
  }catch(e){}
}

/* Пульс буквы R (бит 0.95 с пролога): глубокий удар-«bum» + рубиновый shimmer */
function audioPulseR(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    /* тело удара: саб вниз + глухой шумовой плеск */
    toneGrain(t0, "sine", 74, 29, 0.6, 0.13, null, null, 0.35);
    noiseGrain(t0, 0.16, "lowpass", 170, 0.8, 0.075, null, null, 0.3);
    /* рубиновый блик: верхние партиалы с быстрым спадом */
    toneGrain(t0 + 0.01, "sine", 1567.98, 1567.98, 0.4, 0.02, null, null, 0.5);
    toneGrain(t0 + 0.03, "sine", 2093.0, 2093.0, 0.3, 0.013, null, null, 0.5);
    toneGrain(t0 + 0.05, "sine", 2637.02, 2637.02, 0.24, 0.009, null, null, 0.5);
    noiseGrain(t0, 0.012, "highpass", 3200, 1, 0.03, null, null, 0.2);  // транзиент
  }catch(e){}
}

/* Розжиг Импульса 1 (бит 2.6 с): электрический свелл — раскрывающийся фильтр
   по стоку пил, верховой «воздух» и саб-дроп на вершине */
function audioSwell(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    /* сток пил через ФНЧ, раскрывающийся за ~0.5 с */
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.Q.value = 1.4;
    lp.frequency.setValueAtTime(180, t0);
    lp.frequency.exponentialRampToValueAtTime(2600, t0 + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.055, t0 + 0.45);
    g.gain.setTargetAtTime(0.012, t0 + 0.7, 0.35);
    [55, 82.5, 110, 164.8].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = "sawtooth"; o.frequency.value = f;
      const og = ctx.createGain(); og.gain.value = [1, 0.7, 0.5, 0.3][i];
      o.connect(og); og.connect(lp);
      o.start(t0); o.stop(t0 + 2.2);
    });
    lp.connect(g); g.connect(masterGain);
    if(reverbBus){ try{ const s = ctx.createGain(); s.gain.value = 0.3; g.connect(s); s.connect(reverbBus); }catch(e){} }
    /* верховой шумовой «воздух» с свипом вверх */
    const src = ctx.createBufferSource();
    src.buffer = whiteBuf; src.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(1800, t0);
    hp.frequency.exponentialRampToValueAtTime(6500, t0 + 0.6);
    const gN = ctx.createGain();
    gN.gain.setValueAtTime(0.0001, t0);
    gN.gain.linearRampToValueAtTime(0.02, t0 + 0.4);
    gN.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.3);
    src.connect(hp); hp.connect(gN);
    route(gN, null, null, 0.3);
    const off = Math.random() * Math.max(0, whiteBuf.duration - 1.4);
    src.start(t0, off); src.stop(t0 + 1.4);
    /* саб-дроп на вершине — «ударило током» */
    toneGrain(t0 + 0.42, "sine", 92, 33, 0.5, 0.1, null, null, 0.3);
  }catch(e){}
}

/* Шумовой всплеск-«вух» с свипом полосы (Импульс 2 пролога) + саб-основа */
function audioWhoosh(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = whiteBuf; src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass"; bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(350, t0);
    bp.frequency.exponentialRampToValueAtTime(950, t0 + 0.55);
    bp.frequency.exponentialRampToValueAtTime(300, t0 + 1.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.11, t0 + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.15);
    src.connect(bp); bp.connect(g);
    route(g, null, null, 0.3);
    const off = Math.random() * Math.max(0, whiteBuf.duration - 1.2);
    src.start(t0, off); src.stop(t0 + 1.2);
    /* саб-основа: низкий «толчок» под всплеском */
    toneGrain(t0, "sine", 95, 34, 0.7, 0.1, null, null, 0.25);
    noiseGrain(t0, 0.22, "lowpass", 210, 0.7, 0.06, null, null, 0.2);
  }catch(e){}
}

/* Мягкий «дин» на 100% шва */
function audioDing(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    toneGrain(t0, "sine", 880, 880, 0.6, 0.06, null, null, 0.4);
    toneGrain(t0, "sine", 1760, 1760, 0.25, 0.018, null, null, 0.35);
  }catch(e){}
}

/* ============================================================
    ЗВУКИ МЕНЮ И СЦЕН (меню, интро-комикс, диалоги)
    ============================================================ */

/* Мягкий тик на наведении кнопки (троттлинг — мышь не превращается в пулемёт) */
let lastHoverAt = 0;
function playHover(){
  try{
    const now = performance.now();
    if(now - lastHoverAt < 90) return;
    lastHoverAt = now;
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    noiseGrain(t0, 0.012, "highpass", 3800, 0.7, 0.012, null, null, 0);
    toneGrain(t0, "sine", 950 + Math.random() * 120, 900, 0.03, 0.01, null, null, 0.06);
  }catch(e){}
}

/* Клавиша печатной машинки: сухой щелчок + низкий «тык» планшета.
   Частые (каждые 2–3 символа) — громкость держим минимальной */
function playTypeKey(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    const j = 0.88 + Math.random() * 0.3;          // разброс высоты — живая машинка
    noiseGrain(t0, 0.014 + Math.random() * 0.006, "bandpass", 2300 * j, 1.6, 0.03, null, null, 0.08);
    toneGrain(t0, "sine", 175 * j, 120, 0.022, 0.022, null, null, 0.05);
  }catch(e){}
}

/* Скрип двери: узкополосный шум со свипом вниз и дрожанием петель + щелчок засова */
function playDoorCreak(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = whiteBuf; src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass"; bp.Q.value = 9;
    bp.frequency.setValueAtTime(430, t0);
    bp.frequency.exponentialRampToValueAtTime(255, t0 + 0.62);
    const lfo = ctx.createOscillator();            // дрожание петель ~7.5 Гц
    lfo.type = "sine"; lfo.frequency.value = 7.5;
    const lfoG = ctx.createGain(); lfoG.gain.value = 34;
    lfo.connect(lfoG); lfoG.connect(bp.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.05, t0 + 0.07);
    g.gain.setValueAtTime(0.05, t0 + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.66);
    src.connect(bp); bp.connect(g);
    route(g, 220, 300, 0.25);                      // дверь — слева от сцены
    const off = Math.random() * Math.max(0, whiteBuf.duration - 0.7);
    src.start(t0, off); src.stop(t0 + 0.7);
    lfo.start(t0); lfo.stop(t0 + 0.7);
    noiseGrain(t0 + 0.68, 0.02, "bandpass", 1900, 2, 0.035, 220, 300, 0.1); // засов
  }catch(e){}
}

/* Захлопывание окна/двери: низкий удар + дробь стёкол в раме */
function playSlam(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    toneGrain(t0, "sine", 105, 42, 0.2, 0.2, null, null, 0.25);
    noiseGrain(t0, 0.09, "lowpass", 850, 0.7, 0.13, null, null, 0.2);
    [640, 960, 1290].forEach((f, i) => {          // вибрация панели
      toneGrain(t0 + 0.015 + i * 0.018, "triangle", f, f * 0.97,
                0.09 + i * 0.02, 0.028 - i * 0.006, null, null, 0.2);
    });
  }catch(e){}
}

/* Тяжёлый штамп «СТОЙ!»: гулкий удар + сухой треск + бумажный шелест */
function playStamp(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    toneGrain(t0, "sine", 130, 36, 0.28, 0.24, null, null, 0.3);
    noiseGrain(t0, 0.05, "lowpass", 1300, 0.8, 0.16, null, null, 0.25);
    noiseGrain(t0 + 0.012, 0.13, "bandpass", 2600, 0.8, 0.05, null, null, 0.25);
    toneGrain(t0, "triangle", 250, 170, 0.09, 0.05, null, null, 0.15); // деревянная колодка
  }catch(e){}
}

/* Шаг сапога по бетону (x — где на сцене) */
function playFootstep(x){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    const px = x == null ? 420 : x;
    toneGrain(t0, "sine", 88, 58, 0.075, 0.085, px, 320, 0.12);
    noiseGrain(t0, 0.05, "lowpass", 340, 0.7, 0.04, px, 320, 0.1);     // скрежет подошвы
  }catch(e){}
}

/* Оборот фигуры: короткий свист-взмах */
function playTurnSwish(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = whiteBuf; src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass"; bp.Q.value = 1.3;
    bp.frequency.setValueAtTime(480, t0);
    bp.frequency.exponentialRampToValueAtTime(1500, t0 + 0.13);
    bp.frequency.exponentialRampToValueAtTime(520, t0 + 0.27);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.05, t0 + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
    src.connect(bp); bp.connect(g);
    route(g, null, null, 0.15);
    const off = Math.random() * Math.max(0, whiteBuf.duration - 0.3);
    src.start(t0, off); src.stop(t0 + 0.3);
  }catch(e){}
}

/* Подмигивание: восходящий блик, мерцание и лёгкое «динь» */
function playWinkSparkle(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    toneGrain(t0, "sine", 1150, 2300, 0.1, 0.045, null, null, 0.3);
    toneGrain(t0 + 0.09, "sine", 2300, 3100, 0.12, 0.035, null, null, 0.3);
    noiseGrain(t0 + 0.05, 0.16, "highpass", 6200, 0.7, 0.02, null, null, 0.3);
    toneGrain(t0 + 0.16, "triangle", 1560, 1560, 0.2, 0.028, null, null, 0.35);
  }catch(e){}
}

/* Iris-out: диафрагма захлопывается — нисходящий свист + мягкий низ */
function playIrisOut(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = whiteBuf; src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass"; bp.Q.value = 1.6;
    bp.frequency.setValueAtTime(1500, t0);
    bp.frequency.exponentialRampToValueAtTime(140, t0 + 0.62);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.07, t0 + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.68);
    src.connect(bp); bp.connect(g);
    route(g, null, null, 0.25);
    const off = Math.random() * Math.max(0, whiteBuf.duration - 0.7);
    src.start(t0, off); src.stop(t0 + 0.7);
    toneGrain(t0, "sine", 300, 85, 0.5, 0.055, null, null, 0.2);
  }catch(e){}
}

/* Разворачивание чертёжной карточки: бумажный шелест */
function playPaperRustle(){
  try{
    if(volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t0 = ctx.currentTime;
    noiseGrain(t0, 0.1, "bandpass", 2400, 0.7, 0.038, null, null, 0.12);
    noiseGrain(t0 + 0.07, 0.08, "bandpass", 3300, 0.9, 0.026, null, null, 0.12);
    toneGrain(t0 + 0.02, "triangle", 300, 255, 0.06, 0.024, null, null, 0.08);
  }catch(e){}
}

/* ------------------------------------------------------------
    АТМОСФЕРА МЕНЮ v3 — «ЖИВОЙ ЦЕХ».
    Масштабная пространственная композиция работающей вечерней
    промзоны: глубокий рокот цехов с медленным «дыханием», две
    вентиляционные установки на разной глубине, вечерний ветер и
    два сварочных поста (правый ближний — сварщик у шва, левый
    дальний — светящиеся окна). Поверх подложки шагает череда
    событий: прессы-штамповы, болгарка, кузня, металлические
    лязги, мачтовой кран с цепями, проезды погрузчика, дальние
    крики и металлический грохот. Всё расставлено в 3D (HRTF-
    панорамы с глубиной) и идёт через собственную реверб-шину
    композиции — при остановке гаснут и сухие, и хвостовые пути.
    ------------------------------------------------------------ */
let menuAmb = null;

function menuAmbienceStart(){
  try{
    if(menuAmb || volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t = ctx.currentTime;
    const m = { srcs: [], timers: [] };
    const g = ctx.createGain();                  // мастер всей композиции
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1, t + 2.4);  // медленный кинематический вход
    m.g = g;
    if(reverbBus){                               // собственная реверб-шина композиции
      const mRev = ctx.createGain();
      mRev.connect(reverbBus);
      m.mRev = mRev;
    }
    /* Таймер с самоочисткой из списка (для остановки) */
    const later = (ms, fn) => {
      const id = setTimeout(() => {
        const ix = m.timers.indexOf(id); if(ix >= 0) m.timers.splice(ix, 1);
        fn();
      }, ms);
      m.timers.push(id);
      return id;
    };
    /* Периодическое событие: первая задержка, затем случайный период */
    const loop = (firstMs, minMs, maxMs, fn) => {
      const step = () => {
        if(menuAmb !== m) return;
        try{ fn(); }catch(e){}
        later(minMs + Math.random() * (maxMs - minMs), step);
      };
      later(firstMs, step);
    };

    /* --- Слой 1: глубокий рокот цехов — стерео-коричневый шум + опора 41 Hz --- */
    const bed = ctx.createBufferSource();
    bed.buffer = brownBuf; bed.loop = true;
    const bedLp = ctx.createBiquadFilter();
    bedLp.type = "lowpass"; bedLp.frequency.value = 85;
    const bedG = ctx.createGain(); bedG.gain.value = 0.05;
    const breathe = ctx.createOscillator();      // медленное «дыхание» рока ~0.07 Гц
    breathe.type = "sine"; breathe.frequency.value = 0.07;
    const breatheG = ctx.createGain(); breatheG.gain.value = 0.016;
    breathe.connect(breatheG); breatheG.connect(bedG.gain);
    bed.connect(bedLp); bedLp.connect(bedG); bedG.connect(g);
    const sub = ctx.createOscillator();
    sub.type = "sine"; sub.frequency.value = 41.2;
    const subG = ctx.createGain(); subG.gain.value = 0.02;
    sub.connect(subG); subG.connect(g);
    m.srcs.push(bed, breathe, sub);

    /* --- Слой 2: вентиляция/вытяжка — две установки на разной глубине --- */
    const mkFan = (freq, gainV, pan, amHz) => {
      const s = ctx.createBufferSource(); s.buffer = whiteBuf; s.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass"; bp.frequency.value = freq; bp.Q.value = 0.8;
      const gg = ctx.createGain(); gg.gain.value = gainV;
      const lfo = ctx.createOscillator(); lfo.type = "sine"; lfo.frequency.value = amHz;
      const lfoG = ctx.createGain(); lfoG.gain.value = gainV * 0.3;
      lfo.connect(lfoG); lfoG.connect(gg.gain);
      s.connect(bp); bp.connect(gg);
      ambRoute(gg, pan, 0.15, g, m.mRev);
      m.srcs.push(s, lfo);
    };
    mkFan(240, 0.016, makeAmbPanner(-3.2, -0.4, -5.5), 0.5);
    mkFan(178, 0.012, makeAmbPanner(3.6, -0.2, -8.0), 0.37);

    /* --- Слой 3: вечерний ветер с порывами --- */
    const wind = ctx.createBufferSource();
    wind.buffer = brownBuf; wind.loop = true;
    const wlp = ctx.createBiquadFilter();
    wlp.type = "lowpass"; wlp.frequency.value = 380;
    const wg = ctx.createGain(); wg.gain.value = 0.016;
    const gust = ctx.createOscillator();          // порывы ~0.06 Гц
    gust.type = "sine"; gust.frequency.value = 0.06;
    const gustG = ctx.createGain(); gustG.gain.value = 0.009;
    gust.connect(gustG); gustG.connect(wg.gain);
    const gustF = ctx.createOscillator();         // плывущий тембр ветра
    gustF.type = "sine"; gustF.frequency.value = 0.045;
    const gustFG = ctx.createGain(); gustFG.gain.value = 130;
    gustF.connect(gustFG); gustFG.connect(wlp.frequency);
    wind.connect(wlp); wlp.connect(wg);
    ambRoute(wg, makeAmbPanner(-1.4, -0.2, -3.0), 0.1, g, m.mRev);
    m.srcs.push(wind, gust, gustF);

    /* --- Слой 4: сварочные посты — непрерывное шипение с циклами горения --- */
    const mkWeldBed = (freq, px, py, pz, rev) => {
      const s = ctx.createBufferSource(); s.buffer = whiteBuf; s.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass"; bp.frequency.value = freq; bp.Q.value = 0.8;
      const gg = ctx.createGain();
      gg.gain.setValueAtTime(0.0001, t);
      s.connect(bp); bp.connect(gg);
      const pan = makeAmbPanner(px, py, pz);
      ambRoute(gg, pan, rev, g, m.mRev);
      m.srcs.push(s);
      return { gg, pan };
    };
    const weldR = mkWeldBed(1500, 2.3, -1.1, -2.6, 0.3);   // правый ближний
    const weldL = mkWeldBed(1150, -3.4, -0.6, -8.5, 0.5);  // левый дальний

    /* Цикл сварки: розжиг → горение с просадкой → обрыв + треск */
    const weldCycle = (w, peakBase, holdBase, crackleN) => {
      if(menuAmb !== m) return;
      try{
        const t0 = ctx.currentTime;
        const peak = peakBase + Math.random() * peakBase * 0.6;
        w.gg.gain.cancelScheduledValues(t0);
        anchorParam(w.gg.gain, t0);
        w.gg.gain.linearRampToValueAtTime(peak, t0 + 0.12);             // розжиг дуги
        const hold = holdBase + Math.random() * holdBase;
        w.gg.gain.setTargetAtTime(peak * 0.72, t0 + 0.12, hold / 3);    // просадка при горении
        w.gg.gain.setTargetAtTime(0.0001, t0 + 0.12 + hold, 0.09);      // обрыв
        for(let i = 0; i < crackleN; i++){                              // треск электродов
          const gt = t0 + 0.05 + Math.random() * (hold + 0.3);
          ambGrain(gt, 0.02 + Math.random() * 0.04, "bandpass",
                   1800 + Math.random() * 3200, 2.2,
                   0.01 + Math.random() * 0.018, w.pan, 0.3, g, m.mRev);
        }
      }catch(e){}
    };
    const weldLoopR = () => { weldCycle(weldR, 0.026, 1.0, 6 + Math.floor(Math.random() * 9)); later(3200 + Math.random() * 5200, weldLoopR); };
    const weldLoopL = () => { weldCycle(weldL, 0.011, 0.7, 3 + Math.floor(Math.random() * 5)); later(5200 + Math.random() * 7500, weldLoopL); };
    later(1200, weldLoopR);
    later(3400, weldLoopL);

    /* --- Череда событий: цех живёт и работает --- */
    loop(3500, 6000, 14000, menuPressThud);        // прессы-штамповы
    loop(5000, 8000, 17000, menuClangBurst);       // металлические лязги
    loop(7000, 9000, 20000, menuGrinderBurst);     // болгарка
    loop(9000, 16000, 32000, menuCranePass);       // мачтовой кран
    loop(10000, 12000, 26000, menuForgeHits);      // кузня/молоты
    loop(13000, 22000, 42000, menuForkliftPass);   // проезд погрузчика
    loop(15000, 18000, 38000, menuShout);          // дальний крик
    loop(20000, 25000, 50000, menuClatter);        // металлический грохот

    g.connect(masterGain);
    for(const s of m.srcs){ try{ s.start(t); }catch(e){} }
    menuAmb = m;
  }catch(e){}
}

/* Пресс/штампов: дальний глухой удар с металлическим звоном рамы */
function menuPressThud(){
  try{
    if(!menuAmb || volOf() <= 0) return;
    const ctx = audioCtx;
    const t0 = ctx.currentTime + 0.02;
    const pan = makeAmbPanner(-3 + Math.random() * 4, -0.6 - Math.random() * 0.7, -6 - Math.random() * 3);
    const D = menuAmb.g, RB = menuAmb.mRev;
    ambTone(t0, "sine", 76, 38, 0.34, 0.085, pan, 0.45, D, RB);        // тело удара
    ambGrain(t0, 0.12, "lowpass", 240, 0.7, 0.06, pan, 0.4, D, RB);    // удар по металлу
    ambTone(t0 + 0.01, "triangle", 213, 208, 0.4, 0.016, pan, 0.5, D, RB);   // звон рамы
    ambTone(t0 + 0.012, "triangle", 322, 315, 0.32, 0.01, pan, 0.5, D, RB);
  }catch(e){}
}

/* Болгарка: полосовой шум с «скрипом» АМ + верхний shimmer диска */
function menuGrinderBurst(){
  try{
    if(!menuAmb || volOf() <= 0) return;
    const ctx = audioCtx;
    const t0 = ctx.currentTime + 0.02;
    const dur = 1.2 + Math.random() * 1.5;
    const side = Math.random() < 0.5 ? -4 + Math.random() * 2 : 2 + Math.random() * 2;
    const pan = makeAmbPanner(side, -0.8, -5 - Math.random() * 4);
    const f0 = 1700 + Math.random() * 1200;
    const src = ctx.createBufferSource();
    src.buffer = whiteBuf; src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass"; bp.frequency.value = f0; bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.026, t0 + 0.18);
    g.gain.setValueAtTime(0.026, t0 + dur - 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const am = ctx.createOscillator();               // «скрип» диска ~24–38 Гц
    am.type = "sine"; am.frequency.value = 24 + Math.random() * 14;
    const amG = ctx.createGain(); amG.gain.value = 0.007;
    am.connect(amG); amG.connect(g.gain);
    const hp = ctx.createBiquadFilter();             // верхний shimmer диска
    hp.type = "highpass"; hp.frequency.value = 5200;
    const gShim = ctx.createGain(); gShim.gain.value = 0.35;
    src.connect(bp); bp.connect(g);
    src.connect(hp); hp.connect(gShim); gShim.connect(g);
    ambRoute(g, pan, 0.3, menuAmb.g, menuAmb.mRev);
    const off = Math.random() * Math.max(0, whiteBuf.duration - dur - 0.1);
    src.start(t0, off); src.stop(t0 + dur + 0.05);
    am.start(t0); am.stop(t0 + dur + 0.05);
  }catch(e){}
}

/* Кузня: 2–4 глухих удара молота с металлическим призвоном */
function menuForgeHits(){
  try{
    if(!menuAmb || volOf() <= 0) return;
    const ctx = audioCtx;
    const t0 = ctx.currentTime + 0.02;
    const pan = makeAmbPanner(-4 + Math.random() * 3, -0.5, -7 - Math.random() * 3);
    const D = menuAmb.g, RB = menuAmb.mRev;
    const n = 2 + Math.floor(Math.random() * 3);
    let dt = 0;
    for(let i = 0; i < n; i++){
      ambTone(t0 + dt, "sine", 96, 54, 0.13, 0.05, pan, 0.5, D, RB);
      ambGrain(t0 + dt, 0.06, "lowpass", 420, 0.7, 0.028, pan, 0.45, D, RB);
      ambTone(t0 + dt + 0.01, "triangle", 523 + Math.random() * 60, 510, 0.24, 0.011, pan, 0.55, D, RB);
      dt += 0.45 + Math.random() * 0.35;
    }
  }catch(e){}
}

/* Металлический лязг: негармонические партиалы, иногда двойной эхо-удар */
function menuClangBurst(){
  try{
    if(!menuAmb || volOf() <= 0) return;
    const ctx = audioCtx;
    const t0 = ctx.currentTime + 0.02;
    const pan = makeAmbPanner(-4 + Math.random() * 8, -0.4 + Math.random(), -5 - Math.random() * 5);
    const D = menuAmb.g, RB = menuAmb.mRev;
    const base = 340 + Math.random() * 220;
    const hits = Math.random() < 0.35 ? [[0, 1], [0.18 + Math.random() * 0.12, 0.5]] : [[0, 1]];
    for(const [dt, amp] of hits){
      [1, 1.52, 2.31, 3.4].forEach((r, i) => {
        ambTone(t0 + dt + i * 0.006, "triangle", base * r, base * r * 0.985,
                0.5 - i * 0.08, (0.014 / (i + 1)) * amp, pan, 0.5, D, RB);
      });
      ambGrain(t0 + dt, 0.05, "bandpass", base * 2, 1.2, 0.012 * amp, pan, 0.45, D, RB);
    }
  }catch(e){}
}

/* Мачтовой кран: мотор подъёма с набором высоты + треск цепов + стон металла */
function menuCranePass(){
  try{
    if(!menuAmb || volOf() <= 0) return;
    const ctx = audioCtx;
    const t0 = ctx.currentTime + 0.02;
    const pan = makeAmbPanner(-3 + Math.random() * 6, 1.2 + Math.random(), -6 - Math.random() * 3);
    const D = menuAmb.g, RB = menuAmb.mRev;
    const dur = 2.2 + Math.random() * 1.8;
    /* Мотор подъёма: две пилы с лёгким набором частоты */
    const o1 = ctx.createOscillator(); o1.type = "sawtooth";
    o1.frequency.setValueAtTime(82, t0); o1.frequency.linearRampToValueAtTime(90, t0 + dur);
    const o2 = ctx.createOscillator(); o2.type = "sawtooth";
    o2.frequency.setValueAtTime(123, t0); o2.frequency.linearRampToValueAtTime(136, t0 + dur);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 520;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.013, t0 + 0.45);
    g.gain.setValueAtTime(0.013, t0 + dur - 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o1.connect(lp); o2.connect(lp); lp.connect(g);
    ambRoute(g, pan, 0.4, D, RB);
    o1.start(t0); o2.start(t0); o1.stop(t0 + dur + 0.05); o2.stop(t0 + dur + 0.05);
    /* Треск цепей */
    const n = 6 + Math.floor(Math.random() * 7);
    for(let i = 0; i < n; i++){
      ambGrain(t0 + 0.2 + Math.random() * (dur - 0.4), 0.02 + Math.random() * 0.03,
               "bandpass", 1300 + Math.random() * 1400, 3,
               0.007 + Math.random() * 0.007, pan, 0.45, D, RB);
    }
    /* Стон металлической конструкции */
    const src = ctx.createBufferSource();
    src.buffer = whiteBuf; src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass"; bp.Q.value = 7;
    bp.frequency.setValueAtTime(520, t0);
    bp.frequency.exponentialRampToValueAtTime(310, t0 + dur * 0.8);
    const gk = ctx.createGain();
    gk.gain.setValueAtTime(0.0001, t0);
    gk.gain.linearRampToValueAtTime(0.009, t0 + 0.3);
    gk.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bp); bp.connect(gk);
    ambRoute(gk, pan, 0.5, D, RB);
    const off = Math.random() * Math.max(0, whiteBuf.duration - dur - 0.1);
    src.start(t0, off); src.stop(t0 + dur + 0.05);
  }catch(e){}
}

/* Погрузчик: дизельный драйв проезжает слева направо (или обратно) —
   мотор с wobbling, выхлопной шум и плавный переезд панорамы */
function menuForkliftPass(){
  try{
    if(!menuAmb || volOf() <= 0) return;
    const ctx = audioCtx;
    const t0 = ctx.currentTime + 0.02;
    const ltr = Math.random() < 0.5;               // направление проезда
    const dur = 7 + Math.random() * 3;
    const x0 = ltr ? -5.5 : 5.5, x1 = ltr ? 5.5 : -5.5;
    const pan = makeAmbPanner(x0, -0.9, -3.6);
    pan.glide(x1, -0.9, -4.2, dur);
    /* Дизельный мотор: низкие пилы с покачиванием нагрузки */
    const o1 = ctx.createOscillator(); o1.type = "sawtooth";
    o1.frequency.value = 58 + Math.random() * 8;
    const o2 = ctx.createOscillator(); o2.type = "sawtooth";
    o2.frequency.value = 117;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 240;
    const gE = ctx.createGain(); gE.gain.value = 0.03;
    const wob = ctx.createOscillator(); wob.type = "sine"; wob.frequency.value = 7.5;
    const wobG = ctx.createGain(); wobG.gain.value = 0.01;
    wob.connect(wobG); wobG.connect(gE.gain);
    o1.connect(lp); o2.connect(lp); lp.connect(gE);
    /* Выхлопной шум */
    const src = ctx.createBufferSource();
    src.buffer = brownBuf; src.loop = true;
    const lpN = ctx.createBiquadFilter(); lpN.type = "lowpass"; lpN.frequency.value = 330;
    const gN = ctx.createGain(); gN.gain.value = 0.018;
    src.connect(lpN); lpN.connect(gN);
    /* Общая огибающая: подъезд → проезд → отъезд */
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(1, t0 + 1.8);
    g.gain.setValueAtTime(1, t0 + dur - 1.8);
    g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    gE.connect(g); gN.connect(g);
    ambRoute(g, pan, 0.2, menuAmb.g, menuAmb.mRev);
    o1.start(t0); o2.start(t0); wob.start(t0); src.start(t0);
    o1.stop(t0 + dur + 0.1); o2.stop(t0 + dur + 0.1); wob.stop(t0 + dur + 0.1);
    src.stop(t0 + dur + 0.1);
    /* Signs of movement: a quiet honk */
    ambTone(t0 + 0.4, "square", 392, 392, 0.16, 0.008, pan, 0.3, menuAmb.g, menuAmb.mRev);
    ambTone(t0 + 0.62, "square", 392, 392, 0.12, 0.006, pan, 0.3, menuAmb.g, menuAmb.mRev);
  }catch(e){}
}

/* Дальний крик: шум через две формантные полосы — «голос за стеной цеха» */
function menuShout(){
  try{
    if(!menuAmb || volOf() <= 0) return;
    const ctx = audioCtx;
    const t0 = ctx.currentTime + 0.02;
    const pan = makeAmbPanner(-4 + Math.random() * 8, -0.3 + Math.random() * 0.9, -6 - Math.random() * 4);
    const D = menuAmb.g, RB = menuAmb.mRev;
    const dur = 0.7 + Math.random() * 0.5;
    const src = ctx.createBufferSource();
    src.buffer = whiteBuf; src.loop = true;
    /* Форманты мужского голоса: F1 ~420–540 Гц, F2 ~1150–1500 Гц */
    const f1 = ctx.createBiquadFilter(); f1.type = "bandpass";
    f1.frequency.value = 420 + Math.random() * 120; f1.Q.value = 5;
    const f2 = ctx.createBiquadFilter(); f2.type = "bandpass";
    f2.frequency.value = 1150 + Math.random() * 350; f2.Q.value = 7;
    const vib = ctx.createOscillator();            // живое покачивание формант
    vib.type = "sine"; vib.frequency.value = 4.5;
    const vibG1 = ctx.createGain(); vibG1.gain.value = 26;
    const vibG2 = ctx.createGain(); vibG2.gain.value = 60;
    vib.connect(vibG1); vibG1.connect(f1.frequency);
    vib.connect(vibG2); vibG2.connect(f2.frequency);
    const g1 = ctx.createGain(); g1.gain.value = 1;
    const g2 = ctx.createGain(); g2.gain.value = 0.55;
    const mix = ctx.createGain(); mix.gain.value = 1;
    const lp = ctx.createBiquadFilter();           // глушим «сквозь стену»
    lp.type = "lowpass"; lp.frequency.value = 2100;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    /* Слоги: 2–4 всплеска разной длины */
    let dt = 0.05;
    while(dt < dur - 0.15){
      const sd = 0.1 + Math.random() * 0.16;
      const sp = 0.014 + Math.random() * 0.01;
      env.gain.setValueAtTime(0.0001, t0 + dt);
      env.gain.linearRampToValueAtTime(sp, t0 + dt + 0.03);
      env.gain.exponentialRampToValueAtTime(0.0002, t0 + dt + sd);
      dt += sd + 0.05 + Math.random() * 0.18;
    }
    src.connect(f1); f1.connect(g1); g1.connect(mix);
    src.connect(f2); f2.connect(g2); g2.connect(mix);
    mix.connect(lp); lp.connect(env);
    ambRoute(env, pan, 0.55, D, RB);
    const off = Math.random() * Math.max(0, whiteBuf.duration - dur - 0.1);
    src.start(t0, off); src.stop(t0 + dur + 0.05);
    vib.start(t0); vib.stop(t0 + dur + 0.05);
  }catch(e){}
}

/* Металлический грохот: поготовка/урон проката — дробь зерен с затуханием */
function menuClatter(){
  try{
    if(!menuAmb || volOf() <= 0) return;
    const ctx = audioCtx;
    const t0 = ctx.currentTime + 0.02;
    const pan = makeAmbPanner(-4 + Math.random() * 8, -0.7, -5 - Math.random() * 4);
    const D = menuAmb.g, RB = menuAmb.mRev;
    ambTone(t0, "sine", 112, 58, 0.16, 0.05, pan, 0.45, D, RB);        // приземление
    const n = 4 + Math.floor(Math.random() * 4);
    for(let i = 0; i < n; i++){
      const dt = 0.05 + i * (0.06 + Math.random() * 0.09);
      ambGrain(t0 + dt, 0.03 + Math.random() * 0.04, "bandpass",
               1200 + Math.random() * 600 - i * 110, 2.5,
               Math.max(0.004, 0.02 - i * 0.002), pan, 0.4, D, RB);
    }
  }catch(e){}
}

function menuAmbienceStop(){
  try{
    if(!menuAmb) return;
    const m = menuAmb;
    menuAmb = null;
    for(const id of m.timers){ clearTimeout(id); }
    m.timers.length = 0;
    const ctx = audioCtx; if(!ctx) return;
    const t = ctx.currentTime;
    m.g.gain.cancelScheduledValues(t);
    anchorParam(m.g.gain, t);
    m.g.gain.setTargetAtTime(0.0001, t, 0.3);
    if(m.mRev){                                       // гасим и реверб-хвосты
      m.mRev.gain.cancelScheduledValues(t);
      anchorParam(m.mRev.gain, t);
      m.mRev.gain.setTargetAtTime(0.0001, t, 0.3);
    }
    for(const s of m.srcs){ try{ s.stop(t + 1.5); }catch(e){} }
  }catch(e){}
}

/* ------------------------------------------------------------
    АТМОСФЕРА КАБИНЕТА МИХАЛЫЧА v2 (интро-комикс и диалоги):
    кабинет стоит ВНУТРИ цеха №3, и это слышно: за стеной глухо
    вспыхивает сварка, грохотают прессы, звенят металлы. Свой
    комнатный тон: гул сети, жужжание люминесцентной лампы,
    настенные часы «тик-так» (панорама справа от стола) и редкий
    скрип кресла мастера. Всё — через тихую реверб-шину кабинета.
    ------------------------------------------------------------ */
let officeAmb = null;

function officeAmbienceStart(){
  try{
    if(officeAmb || volOf() <= 0) return;
    const ctx = ensureCtx(); if(!ctx) return;
    const t = ctx.currentTime;
    const o = { srcs: [], timers: [] };
    const g = ctx.createGain();                  // мастер кабинета
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1, t + 1.2);
    o.g = g;
    if(reverbBus){
      const oRev = ctx.createGain();             // тихая реверб-шина кабинета
      oRev.connect(reverbBus);
      o.oRev = oRev;
    }
    const later = (ms, fn) => {
      const id = setTimeout(() => {
        const ix = o.timers.indexOf(id); if(ix >= 0) o.timers.splice(ix, 1);
        fn();
      }, ms);
      o.timers.push(id);
      return id;
    };

    /* --- Комнатный тон: приглушённый рокот цеха сквозь стены --- */
    const room = ctx.createBufferSource();
    room.buffer = brownBuf; room.loop = true;
    const roomLp = ctx.createBiquadFilter();
    roomLp.type = "lowpass"; roomLp.frequency.value = 170;
    const roomG = ctx.createGain(); roomG.gain.value = 0.009;
    room.connect(roomLp); roomLp.connect(roomG); roomG.connect(g);
    o.srcs.push(room);

    /* --- Гул сети 50 Гц + мягкая гармоника --- */
    const hum = ctx.createOscillator();
    hum.type = "sine"; hum.frequency.value = 50;
    const humG = ctx.createGain(); humG.gain.value = 0.004;
    hum.connect(humG); humG.connect(g);
    const hum2 = ctx.createOscillator();
    hum2.type = "sawtooth"; hum2.frequency.value = 100;
    const hum2Lp = ctx.createBiquadFilter();
    hum2Lp.type = "lowpass"; hum2Lp.frequency.value = 300;
    const hum2G = ctx.createGain(); hum2G.gain.value = 0.0022;
    hum2.connect(hum2Lp); hum2Lp.connect(hum2G); hum2G.connect(g);
    o.srcs.push(hum, hum2);

    /* --- Люминесцентная лампа: тонкое жужжание сверху-слева --- */
    const lamp = ctx.createBufferSource();
    lamp.buffer = whiteBuf; lamp.loop = true;
    const lampBp = ctx.createBiquadFilter();
    lampBp.type = "bandpass"; lampBp.frequency.value = 980; lampBp.Q.value = 8;
    const lampG = ctx.createGain(); lampG.gain.value = 0.0016;
    const lampLfo = ctx.createOscillator();      // медленное мерцание ~0.31 Гц
    lampLfo.type = "sine"; lampLfo.frequency.value = 0.31;
    const lampLfoG = ctx.createGain(); lampLfoG.gain.value = 0.0005;
    lampLfo.connect(lampLfoG); lampLfoG.connect(lampG.gain);
    lamp.connect(lampBp); lampBp.connect(lampG);
    ambRoute(lampG, makeAmbPanner(-1.2, 1.5, -2.5), 0.1, g, o.oRev);
    o.srcs.push(lamp, lampLfo);

    /* --- Настенные часы «тик-так» раз в секунду (справа от стола) --- */
    const clockPan = makeAmbPanner(1.0, 0.7, -2.2);
    o.clockPan = clockPan;
    let hi = true;
    const tick = () => {
      if(officeAmb !== o) return;
      try{
        if(volOf() > 0){
          const t0 = ctx.currentTime;
          if(hi){   // «тик» — выше и суше
            ambGrain(t0, 0.016, "bandpass", 2500, 3.2, 0.016, clockPan, 0.12, g, o.oRev);
            ambTone(t0, "sine", 1450, 1180, 0.02, 0.007, clockPan, 0.1, g, o.oRev);
          }else{    // «так» — ниже и глуше
            ambGrain(t0, 0.016, "bandpass", 1950, 3.2, 0.014, clockPan, 0.12, g, o.oRev);
            ambTone(t0, "sine", 1120, 920, 0.02, 0.006, clockPan, 0.1, g, o.oRev);
          }
        }
        hi = !hi;
      }catch(e){}
      later(1000, tick);
    };
    later(700, tick);

    /* --- Цех за стеной: глухие события сквозь стену --- */
    const rx = () => (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 2.5);
    const rz = () => -5 - Math.random() * 3.5;

    /* Вспышка сварки: приглушённое шипение + пара тресков */
    const wallWeld = () => {
      try{
        const t0 = ctx.currentTime + 0.02;
        const pan = makeAmbPanner(rx(), -0.2 + Math.random() * 0.6, rz());
        const dur = 0.3 + Math.random() * 0.5;
        const src = ctx.createBufferSource();
        src.buffer = whiteBuf; src.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass"; bp.frequency.value = 1200 + Math.random() * 400; bp.Q.value = 0.9;
        const lp = ctx.createBiquadFilter();     // стена глушит верх
        lp.type = "lowpass"; lp.frequency.value = 430;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(0.012 + Math.random() * 0.008, t0 + 0.06);
        env.gain.setTargetAtTime(0.0001, t0 + dur * 0.55, 0.14);
        src.connect(bp); bp.connect(lp); lp.connect(env);
        ambRoute(env, pan, 0.5, g, o.oRev);
        const off = Math.random() * Math.max(0, whiteBuf.duration - dur - 0.1);
        src.start(t0, off); src.stop(t0 + dur + 0.05);
        const n = 1 + Math.floor(Math.random() * 3);
        for(let i = 0; i < n; i++){
          ambGrain(t0 + 0.05 + Math.random() * dur, 0.02 + Math.random() * 0.03,
                   "bandpass", 2000 + Math.random() * 2000, 2,
                   0.006 + Math.random() * 0.005, pan, 0.5, g, o.oRev);
        }
      }catch(e){}
    };

    /* Глухой удар прессы/урона металла */
    const wallThud = () => {
      try{
        const t0 = ctx.currentTime + 0.02;
        const pan = makeAmbPanner(rx(), -0.4, rz());
        ambTone(t0, "sine", 68, 40, 0.25, 0.028, pan, 0.5, g, o.oRev);
        ambGrain(t0, 0.09, "lowpass", 190, 0.7, 0.018, pan, 0.45, g, o.oRev);
      }catch(e){}
    };

    /* Дальний приглушённый лязг */
    const wallClang = () => {
      try{
        const t0 = ctx.currentTime + 0.02;
        const pan = makeAmbPanner(rx(), -0.1, rz());
        const base = 230 + Math.random() * 90;
        ambTone(t0, "triangle", base, base * 0.985, 0.5, 0.007, pan, 0.55, g, o.oRev);
        ambTone(t0 + 0.008, "triangle", base * 1.54, base * 1.52, 0.4, 0.0045, pan, 0.55, g, o.oRev);
        ambGrain(t0, 0.03, "bandpass", base * 2, 1.5, 0.006, pan, 0.5, g, o.oRev);
      }catch(e){}
    };

    /* Глухая шлифовка/пила по металлу */
    const wallGrind = () => {
      try{
        const t0 = ctx.currentTime + 0.02;
        const pan = makeAmbPanner(rx(), -0.3, rz());
        const dur = 0.8 + Math.random() * 0.8;
        const src = ctx.createBufferSource();
        src.buffer = whiteBuf; src.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass"; bp.frequency.value = 1700 + Math.random() * 600; bp.Q.value = 1.2;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass"; lp.frequency.value = 750;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(0.009, t0 + 0.12);
        env.gain.setValueAtTime(0.009, t0 + dur - 0.25);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        const am = ctx.createOscillator();
        am.type = "sine"; am.frequency.value = 26 + Math.random() * 10;
        const amG = ctx.createGain(); amG.gain.value = 0.0025;
        am.connect(amG); amG.connect(env.gain);
        src.connect(bp); bp.connect(lp); lp.connect(env);
        ambRoute(env, pan, 0.45, g, o.oRev);
        const off = Math.random() * Math.max(0, whiteBuf.duration - dur - 0.1);
        src.start(t0, off); src.stop(t0 + dur + 0.05);
        am.start(t0); am.stop(t0 + dur + 0.05);
      }catch(e){}
    };

    const wallEvents = [wallWeld, wallWeld, wallThud, wallClang, wallGrind]; // сварка чаще
    const wallStep = () => {
      if(officeAmb !== o) return;
      try{ wallEvents[Math.floor(Math.random() * wallEvents.length)](); }catch(e){}
      later(3500 + Math.random() * 7500, wallStep);
    };
    later(2500, wallStep);

    /* --- Редкий скрип кресла мастера (справа, ближе) --- */
    const creakStep = () => {
      if(officeAmb !== o) return;
      try{
        const t0 = ctx.currentTime + 0.02;
        const dur = 0.5 + Math.random() * 0.4;
        const src = ctx.createBufferSource();
        src.buffer = whiteBuf; src.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass"; bp.Q.value = 8;
        bp.frequency.setValueAtTime(340, t0);
        bp.frequency.exponentialRampToValueAtTime(215, t0 + dur * 0.8);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(0.012, t0 + 0.08);
        env.gain.setTargetAtTime(0.0001, t0 + dur * 0.6, 0.12);
        const stick = ctx.createOscillator();    // «stick-slip» скрип ~9 Гц
        stick.type = "sine"; stick.frequency.value = 8.5 + Math.random() * 2;
        const stickG = ctx.createGain(); stickG.gain.value = 0.006;
        stick.connect(stickG); stickG.connect(env.gain);
        src.connect(bp); bp.connect(env);
        ambRoute(env, makeAmbPanner(1.4 + Math.random() * 0.6, -0.3, -2.6), 0.2, g, o.oRev);
        const off = Math.random() * Math.max(0, whiteBuf.duration - dur - 0.1);
        src.start(t0, off); src.stop(t0 + dur + 0.05);
        stick.start(t0); stick.stop(t0 + dur + 0.05);
      }catch(e){}
      later(16000 + Math.random() * 18000, creakStep);
    };
    later(12000, creakStep);

    g.connect(masterGain);
    for(const s of o.srcs){ try{ s.start(t); }catch(e){} }
    officeAmb = o;
  }catch(e){}
}

function officeAmbienceStop(){
  try{
    if(!officeAmb) return;
    const o = officeAmb;
    officeAmb = null;
    for(const id of o.timers){ clearTimeout(id); }
    o.timers.length = 0;
    const ctx = audioCtx; if(!ctx) return;
    const t = ctx.currentTime;
    o.g.gain.cancelScheduledValues(t);
    anchorParam(o.g.gain, t);
    o.g.gain.setTargetAtTime(0.0001, t, 0.25);
    if(o.oRev){
      o.oRev.gain.cancelScheduledValues(t);
      anchorParam(o.oRev.gain, t);
      o.oRev.gain.setTargetAtTime(0.0001, t, 0.25);
    }
    for(const s of o.srcs){ try{ s.stop(t + 1); }catch(e){} }
  }catch(e){}
}
