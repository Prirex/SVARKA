"use strict";

/* ============================================================
   ЭКРАН 5: СВАРОЧНЫЙ СТОЛ — полноценный Canvas-симулятор сварки.
   Фазы: prep (розжиг/ведение шва) → clean (зачистка) → done.
   Использует globals проекта: showScreen/toast/$ (ui.js),
   save/persist (state.js), playClick/playError/playBuy/playTone
   (audio.js), findItem/CATEGORIES (database.js), prepMission/
   currentMachineId (shop.js).
   ============================================================ */

/* ---------- Геометрия сцены ---------- */
const WCW = 960, WCH = 470;          // внутреннее разрешение canvas
const PLATE_L = 80, PLATE_R = 880;   // края пластин
const PLATE_T = 118, PLATE_B = 372;  // верх/низ пластин
const SEAM_X = 480;                  // середина стыка

/* Горизонтальная лага (полоса-усилитель поверх стыка) — миссия 2 «забор»:
   y — ось шва, half — половина длины, h — половина высоты полосы */
const STRAP = { y: 245, half: 130, h: 13 };

/* Забор (миссия 2), тыльная сторона: балочный каркас. Центральный столб двойной —
   две балки со стыком между ними по x=480; горизонтальный шов идёт по стыку лаги */
const BEAM_TOP = 134;

/* План швов миссии. По умолчанию — один вертикальный стык (миссии 1 и 3).
   Миссия с mission.fence получает два шва: вертикальный стык балок центрального столба
   и горизонтальный шов по стыку лаги поперёк столбов */
function seamPlan(mission){
  if(mission && mission.fence){
    return [
      { type: "v", x: SEAM_X, y0: BEAM_TOP, y1: PLATE_B },
      { type: "h", y: STRAP.y, x0: SEAM_X - STRAP.half, x1: SEAM_X + STRAP.half }
    ];
  }
  return [{ type: "v", x: SEAM_X, y0: PLATE_T, y1: PLATE_B }];
}
function activeSeam(s){ return s.seams[Math.min(s.seamIdx, s.seams.length - 1)]; }
/* Отклонение дуги от оси активного шва (для увода и точности) */
function seamDevAbs(s){
  const sm = activeSeam(s);
  if(!sm || !s.arcPos) return 999;
  return sm.type === "v" ? Math.abs(s.arcPos.x - sm.x) : Math.abs(s.arcPos.y - sm.y);
}
/* Знаковое отклонение — для «елочки»: качание руки считается поперёк шва */
function seamSignedDev(s){
  const sm = activeSeam(s);
  if(!sm || !s.arcPos) return 0;
  return sm.type === "v" ? s.arcPos.x - sm.x : s.arcPos.y - sm.y;
}
function seamSpanLen(sm){ return sm.type === "v" ? (sm.y1 - sm.y0) : (sm.x1 - sm.x0); }
const SEAM_HALF = 4;                 // половина ширины зазора

/* ---------- Аппарат «РЕЗАНТА 2000» — живёт в «Пульт сварщика» ----------
   Рисуется на своём канвасе внутри левой панели; ручка тока крутится
   мышкой (тянуть по дуге) или колесом прямо там же. */
const PMCW = 232, PMCH = 150;                         // внутреннее разрешение канваса аппарата
const MACHINE = { x: 16, y: 18, w: 200, h: 98 };     // корпус аппарата (координаты канваса пульта)
const KNOB = { cx: MACHINE.x + 44, cy: MACHINE.y + 50, r: 19 }; // ручка силы тока
const KNOB_SWEEP = Math.PI * 1.5;                    // ход ручки — 270°
const CUR_MIN = 40, CUR_MAX = 200, CUR_STEP = 5;     // диапазон тока, как у ползунка

/* ---------- Ввод кабеля держателя в рабочей зоне ----------
   Аппарат теперь в панели слева, поэтому кабель падает со стороны пульта:
   через настенный ввод (гантруб) в левой части сцены. */
const CABLE_GLAND = { x: 2, y: 156, w: 15, h: 26 };
const CABLE_ANCHOR = { x: CABLE_GLAND.x + CABLE_GLAND.w - 3, y: CABLE_GLAND.y + CABLE_GLAND.h / 2 };

/* Угол стрелки/метки ручки по току: 135° (мин) → 405° (макс), по часовой */
function knobAngleOf(current){
  const t = Math.max(0, Math.min(1, (current - CUR_MIN) / (CUR_MAX - CUR_MIN)));
  return Math.PI * 0.75 + t * KNOB_SWEEP;
}

/* Попадание курсора в ручку аппарата (с небольшим запасом) */
function knobHit(x, y){
  return Math.hypot(x - KNOB.cx, y - KNOB.cy) <= KNOB.r + 9;
}

/* ---------- Нормативы тока (А) по диаметру расходника ---------- */
const MMA_SPEC = {
  "2.0": { min: 55,  opt: 85,  max: 115 },
  "3.0": { min: 85,  opt: 115, max: 155 },
  "4.0": { min: 120, opt: 160, max: 200 }
};
const MIG_SPEC = {
  "0.8": { curMin: 60,  curMax: 140, feedMin: 2, feedMax: 6, feedOpt: 4 },
  "1.0": { curMin: 110, curMax: 200, feedMin: 4, feedMax: 9, feedOpt: 6 }
};

/* ---------- Реплики Михалыча ---------- */
const MIHALICH = {
  sag: [
    "Вертикальный шов потёк! Ванна жидкая — подержал, остудил, пошёл дальше. А то сосед получит не забор, а свечку.",
    "Металл под гравитацией поплыл вниз. Пауза между проходами — ванна схватится, и валик ляжет ровно.",
    "Видишь наплыв? Это ты без выдержки ведишь. Подержал дугу на месте — дал металлу остыть — и дальше."
  ],
  idle: [
    "Ну что, жди чуда? Дуга сама себя не зажжёт.",
    "Маску вниз! Глаза тебе нужны, а не звёзды в полдень.",
    "Веди вдоль стыка, не напальничай.",
    "Спокойно. Рука должна быть как у хирурга, а не у дровосека."
  ],
  noMask: [
    "БЕЗ МАСКИ НЕ ВАРИШЬ! Зайчиков наловился? С тебя сто рублей штраф и табуретка.",
    "Слепнешь ещё — заберу с медосмотра. Маску вниз, безбарышник!",
    "Опять без маски?! Ладно, откупайся. Но глаза потом не трогать."
  ],
  strike: [
    "Есть контакт! Держ зазор, не дави.",
    "Есть контакт! Держи кнопку, не отпускай зря.",
    "Дуга поймала. Не гасни, работай."
  ],
  arcLost: [
    "Дуга оборвалась! Веди увереннее, не рви контакт.",
    "Потерял дугу. Металл не обидится, а вот я — обижусь.",
    "Снова без дуги. Сосредоточься, мастер."
  ],
  stick: [
    "ПРИЛИП! ДЁРГАЙ МЫШКОЙ ВЛЕВО-ВПРАВО, НЕ ТОЙ МЫШКОЙ!",
    "Прикипел как я к заводской стенке! Дёргай, пока не остыл!",
    "Залип! Ну ты даёшь. Рывок вбок — и всё!"
  ],
  unstick: [
    "Оторвал! Вот это я понимаю — техника.",
    "Молодец, не спалился. Продолжим.",
    "Убрал! Дуга-то жива? Тогда работай."
  ],
  burned: [
    "Электрод сгорел! Ставь новый, не жалко — денег напечатают.",
    "Всё, стержень в утиль. Меняй расходник и не повторять.",
    "Сжёг электрод дотла. Михалыч расстроен. Слегка."
  ],
  burnthrough: [
    "ПРОЖОГ! Дырявишь металл насквозь! Ток сбавь или веди быстрее!",
    "Сквозная дыра! Соседский забор теперь сетка-рабица, спасибо!",
    "Прожог! Ты что, резать собрался? Аккуратнее с амперами!"
  ],
  slow: [
    "Стоишь на месте! Перегреваешь металл, будет блямба!",
    "Веди уже, а не грей! Шов остывает — качество падает.",
    "Медленно и на большом токе — это не сварка, это плавление."
  ],
  fast: [
    "Быстро-быстро! Непровар получается, шов прерывистый!",
    "Не спеши! Прерывистый шов — не шов, а монумент торопливости.",
    "Гонишь руку? Задержись на стыке, провари металл."
  ],
  good: [
    "Вот это елочка! Чешуйки, как у рыбы. Красавчик.",
    "Шов ровный, амплитуда в норме. Михалыч доволен. Почти.",
    "Елочка чеканится! Ещё чуть-чуть — и заберёшь наряд."
  ],
  heat: [
    "Жарко?! Краги-то дешёвые! Отходи, остывай, обожжёшься!",
    "Краснеешь как мой нос в мороз! Сделай паузу, спецовка не спасёт.",
    "Пять секунд без перерыва — уже предел. Остынь, интеллигент."
  ],
  cleanHammer: [
    "Шлак отбивай молотком, а не руками. Руки жалко.",
    "Стукай уверенно, шлак сам отскочит. Он хрупкий, как твоя нервная система.",
    "Отбойник в руки! Под коркой шлака прячется нормальный шов."
  ],
  cleanBrush: [
    "Терпи щёткой до блеска! Пусть Михалыч видит каждый чешуек.",
    "Щёткой по шву — и металл заговорит. Веди без нажима.",
    "Полируй, не жалей. Блестящий шов — половина успеха."
  ],
  doneGood: [
    "Шов — загляденье! Елочка чеканится, шлака нет, прожогов нет. Держи наряд-наряд.",
    "Вот это работа! Сосед будет забор хвалить, ворота — держать. Редкий случай, когда я рад."
  ],
  doneMid: [
    "Ну... в пределах допуска. Елочка кривовата, но держится. Пятёрка с минусом.",
    "Сойдёт. Но глаз не разгуляешься: то блямба, то непровар. Завтра выучишь «елочку» — послезавтра поругаю за что-нибудь другое."
  ],
  doneBad: [
    "Это что, шов или абстракция? Прожоги, блямбы, шлак не отбит... Переделывать!",
    "Михалыч в шоке. И это при том, что я видел яму под трактором. Переделывай, пока не разругал."
  ]
};

/* Минимальный портрет Михалыча для мини-панели (та же шапка, что в dialogue.js) */
const MENTOR_SVG =
  '<svg viewBox="0 0 150 150" aria-hidden="true">' +
    '<path d="M30 150 L34 118 Q40 98 75 96 Q110 98 116 118 L120 150 Z" fill="#78716C" stroke="#334155" stroke-width="4"/>' +
    '<ellipse cx="75" cy="66" rx="34" ry="32" fill="#FCD9B8" stroke="#334155" stroke-width="4"/>' +
    '<path d="M50 78 Q62 72 75 78 Q88 72 100 78 Q92 88 75 85 Q58 88 50 78 Z" fill="#57534E" stroke="#334155" stroke-width="3"/>' +
    '<circle cx="62" cy="60" r="7" fill="#FFFFFF" stroke="#334155" stroke-width="2.5"/>' +
    '<circle cx="88" cy="60" r="7" fill="#FFFFFF" stroke="#334155" stroke-width="2.5"/>' +
    '<circle cx="60" cy="58" r="2.6" fill="#334155"/>' +
    '<circle cx="86" cy="58" r="2.6" fill="#334155"/>' +
    '<path d="M75 64 Q79 72 74 74" fill="none" stroke="#334155" stroke-width="3" stroke-linecap="round"/>' +
    '<path d="M38 46 Q38 10 75 8 Q112 10 112 46 L112 50 L38 50 Z" fill="#FBBF24" stroke="#334155" stroke-width="4"/>' +
    '<rect x="32" y="46" width="86" height="10" rx="5" fill="#F59E0B" stroke="#334155" stroke-width="4"/>' +
  '</svg>';

/* ============================================================
   ПОСТРОЕНИЕ ЭКРАНА (один раз при старте, из main.js)
   ============================================================ */
function buildTableScreen(){
  $("screen-table").innerHTML =
    '<div class="weld-topbar">' +
      '<button class="btn secondary small" id="btn-weld-surrender">🏳 Сдаться / В меню</button>' +
      '<div class="weld-mission-info">' +
        '<div class="weld-mission-title" id="wt-title">Сварочный стол</div>' +
        '<div class="weld-mission-sub" id="wt-sub">—</div>' +
      '</div>' +
      '<div class="weld-gear-chips" id="wt-gear"></div>' +
    '</div>' +

    '<div class="weld-layout">' +
      /* ---- Панель управления аппаратом ---- */
      '<div class="weld-panel card">' +
        '<h3>⚡ Пульт сварщика</h3>' +
        '<div class="wp-machine" title="Аппарат РЕЗАНТА 2000">' +
          '<canvas id="wt-machine-canvas" width="' + PMCW + '" height="' + PMCH + '"></canvas>' +
        '</div>' +
        '<div class="wp-group">' +
          '<label class="wp-label">Сила тока: <b id="wt-current-val">90</b> А</label>' +
          '<div class="wp-knob-hint">🎛 Ток выставляешь ручкой на аппарате РЕЗАНТА 2000 (вот здесь, на пульте): тяни её мышкой или крути колесом.</div>' +
        '</div>' +
        '<div class="wp-group" id="wt-feed-group" style="display:none;">' +
          '<label class="wp-label" for="wt-feed">Подача проволоки: <b id="wt-feed-val">5</b> м/мин</label>' +
          '<input type="range" id="wt-feed" min="1" max="10" step="1" value="5">' +
          '<div class="wp-scale"><span>1</span><span>10</span></div>' +
        '</div>' +
        '<div class="wp-group wp-hint" id="wt-hint">💬 Подсказка Михалыча: —</div>' +

        '<button class="btn" id="btn-mask">🥽 Опустить маску</button>' +

        '<div class="wp-electrode">' +
          '<div class="wp-el-row"><span>Электрод:</span><b id="wt-el-state">новый</b></div>' +
          '<div class="wp-heatbar"><div class="wp-heatfill" id="wt-el-heat"></div></div>' +
          '<button class="btn secondary small" id="btn-new-electrode" style="display:none;">🔩 Вставить новый электрод (10 ₽)</button>' +
        '</div>' +

        '<div class="wp-tools" id="wt-tools" style="display:none;">' +
          '<div class="rack-title">🧰 Стенд Михалыча — возьми инструмент кликом</div>' +
          '<div class="rack-board">' +
            '<div class="rack-slot held" id="rack-hammer" title="Взять молоток-шлакоотбойник">' +
              '<svg class="rack-tool" viewBox="0 0 80 130">' +
                '<defs>' +
                  '<linearGradient id="rgHSteel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D6DEE8"/><stop offset=".5" stop-color="#8A97A8"/><stop offset="1" stop-color="#5B6980"/></linearGradient>' +
                  '<linearGradient id="rgHWood" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6E451E"/><stop offset=".45" stop-color="#B07A40"/><stop offset="1" stop-color="#8B5A2B"/></linearGradient>' +
                '</defs>' +
                '<circle cx="40" cy="11" r="3.5" fill="#94A3B8" stroke="#334155"/>' +
                '<circle cx="38.8" cy="9.8" r="1.1" fill="#E2E8F0"/>' +
                '<polygon points="16,22 29,20 51,20 68,27 51,34 29,33 16,32" fill="url(#rgHSteel)" stroke="#2F3B4C" stroke-width="2" stroke-linejoin="round"/>' +
                '<line x1="26" y1="25" x2="46" y2="25" stroke="rgba(255,255,255,.45)" stroke-width="1.5"/>' +
                '<rect x="36" y="30" width="8" height="88" rx="3" fill="url(#rgHWood)" stroke="#3F2A12" stroke-width="1.5"/>' +
                '<circle cx="40" cy="110" r="3" fill="#2F1D0C"/>' +
              '</svg>' +
              '<span class="rack-label">Молоток</span>' +
            '</div>' +
            '<div class="rack-slot" id="rack-brush" title="Взять металлическую щётку">' +
              '<svg class="rack-tool" viewBox="0 0 80 130">' +
                '<defs>' +
                  '<linearGradient id="rgBWood" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6E451E"/><stop offset=".45" stop-color="#B07A40"/><stop offset="1" stop-color="#8B5A2B"/></linearGradient>' +
                  '<linearGradient id="rgBSteel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#CBD5E1"/><stop offset="1" stop-color="#64748B"/></linearGradient>' +
                '</defs>' +
                '<rect x="36" y="14" width="8" height="54" rx="3" fill="url(#rgBWood)" stroke="#3F2A12" stroke-width="1.5"/>' +
                '<circle cx="40" cy="20" r="3" fill="#2F1D0C"/>' +
                '<circle cx="40" cy="19" r="2.6" fill="#94A3B8" stroke="#334155"/>' +
                '<rect x="29" y="66" width="22" height="14" rx="2" fill="url(#rgBSteel)" stroke="#334155" stroke-width="1.5"/>' +
                '<g stroke-linecap="round" fill="none" stroke-width="1.6">' +
                  '<path d="M32,80 Q30,98 25,116" stroke="#9AA7B5"/>' +
                  '<path d="M35,80 Q34,99 31,118" stroke="#C7D0DB"/>' +
                  '<path d="M38,80 Q37,100 36,119" stroke="#9AA7B5"/>' +
                  '<path d="M41,80 Q41,100 41,120" stroke="#C7D0DB"/>' +
                  '<path d="M44,80 Q45,100 46,119" stroke="#9AA7B5"/>' +
                  '<path d="M47,80 Q48,99 51,118" stroke="#C7D0DB"/>' +
                  '<path d="M50,80 Q52,98 57,116" stroke="#9AA7B5"/>' +
                '</g>' +
              '</svg>' +
              '<span class="rack-label">Щётка</span>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<button class="btn" id="btn-finish-weld" style="display:none;">✅ Завершить сварку</button>' +
        '<button class="btn" id="btn-hand-in" style="display:none;">📋 Сдать работу Михалычу</button>' +
      '</div>' +

      /* ---- Рабочая зона ---- */
      '<div class="weld-stage">' +
        '<div class="weld-canvas-wrap" id="wt-canvas-wrap">' +
          '<canvas id="wt-canvas" width="' + WCW + '" height="' + WCH + '"></canvas>' +
          '<div class="weld-mask-overlay" id="wt-mask-overlay"></div>' +
          /* 3D-риг маски: SVG-корпус (арта подставляется по экипированной маске),
             стекло фильтра и блик. Анимации — в game.css (.drop/.hold/.lift). */
          '<div class="weld-mask-visor" id="wt-mask-visor">' +
            /* .mask-gaze — слой слежения: маска плавно поворачивается к электроду,
               чтобы окно фильтра всегда было над местом сварки (transform ставит JS) */
            '<div class="mask-gaze" id="wt-mask-gaze">' +
              '<div class="mask-rig">' +
                '<svg class="mask-art" id="wt-mask-art" viewBox="0 0 960 470" preserveAspectRatio="none" aria-hidden="true"></svg>' +
                '<div class="mask-lens"><div class="mask-glass"></div><div class="mask-sheen"></div></div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="weld-flash" id="wt-flash"></div>' +
          '<div class="weld-heat-vignette" id="wt-heat-vig"></div>' +
          '<div class="weld-stick-warning" id="wt-stick-warn">ПРИЛИП! ДЁРГАЙ МЫШКОЙ!</div>' +
        '</div>' +
        '<div class="weld-statusbar">' +
          '<span id="wt-phase-hint">Зажми ЛКМ у стыка — дуга горит, пока держишь</span>' +
          '<span class="weld-stat-chip">Покрытие: <b id="wt-stat-cov">0%</b></span>' +
          '<span class="weld-stat-chip" id="wt-stat-acc-chip">Точность: <b id="wt-stat-acc">—</b></span>' +
          '<span class="weld-stat-chip">Прожоги: <b id="wt-stat-holes">0</b></span>' +
        '</div>' +
      '</div>' +

      /* ---- Наставник ---- */
      '<div class="weld-panel card weld-mentor">' +
        '<h3>👨‍🏭 Наставник</h3>' +
        '<div class="mentor-face" id="wt-mentor-face"></div>' +
        '<div class="mentor-bubble" id="wt-mentor-line">…</div>' +
        '<div class="mentor-mood" id="wt-mentor-mood">наблюдает</div>' +
      '</div>' +
    '</div>';

  bindTableControls();
}

/* ============================================================
   СОСТОЯНИЕ СЕССИИ
   ============================================================ */
let weldSession = null;

function freshSession(){
  const machineId = currentMachineId();
  return {
    mission: prepMission,
    machineId,
    maskId: save.equipped.mask,
    suitId: save.equipped.suit,
    glovesId: save.equipped.gloves,
    consumable: save.prep.consumable,
    thickness: prepMission ? prepMission.thickness : 3,

    phase: "prep",            // prep | clean | done
    tool: "hammer",           // hammer | brush (фаза зачистки)
    swingT: 0,                // анимация удара молотком (секунды до конца замаха)
    hammerHit: null,          // {x,y,t} точка удара — пыль от ударов по шлаку
    brushBend: 0,             // изгиб щетины при быстрой протяжке щёткой
    cleanT: 0,                // время с момента входа в зачистку (появление инструмента)
    maskDown: false,
    current: 90,
    feed: 5,
    knobDrag: null,           // перетаскивание ручки силы тока на аппарате (канвас пульта)
    mHover: false,            // курсор над ручкой аппарата на пульте

    arcOn: false,
    arcPos: null,             // {x,y} точка горения дуги
    strikeT: 0,               // время с момента розжига
    lastArcLostAt: -99,

    stuck: false,
    stuckT: 0,
    stuckPos: null,           // {x,y} жало, на котором залип электрод — держак стоит в этой точке
    jiggle: 0,                // накопленное «дерганье» при залипании
    holdT: 0,                 // сколько курсор стоит на месте (для залипания)
    rodHeat: 0,               // нагрев электрода (прилипа/перегрев)
    rodBurned: false,
    rodUsed: 0,               // израсходовано стержня 0..1

    mx: -999, my: -999,       // позиция курсора в координатах canvas
    cursorIn: false,          // курсор сейчас внутри рабочей зоны?
    mouseDown: false,
    overMetal: false,
    moveDist: 0,              // путь курсора за кадр (px)
    speedAccum: 0,            // накопленный путь за окно скорости
    speedWinT: 0,             // длительность окна скорости
    lastSpeedWin: 0,          // последняя закрытая скорость (px/s)
    lastDragT: -99,           // время последнего движения дуги

    deposits: [],             // звёна шва: {x,y,r,kind,heat}
    seams: seamPlan(prepMission), // план швов: миссия 2 — вертикальный + горизонтальный
    seamIdx: 0,               // активный шов из плана
    seamBuckets: [],          // покрытие по осям швов: Set бакетов на шов
    puddleHeat: 0,            // температура ванны 0..1: на вертикальном шву горячая течёт
    dwellT: 0,                // сколько дуга стоит на месте (выдержка)
    dwellCounted: false,      // засчитана ли текущая выдержка
    goodDwells: 0,            // сколько правильных «подержал–остыл»
    drips: [],                // потёки металла с провисшего шва
    strapT: 0,                // таймер появления лаги (плавное проявление)
    oscSm: 0,                 // сглаженная |горизонтальная скорость| жала — дрожь/качание руки
    oscSign: 1,               // знак последнего бокового шага — для зигзага «елочек»
    pl: 0,                    // накопленная длина пути дуги — ритм чешуек шва
    holes: [],                // прожож: {x,y,r}
    slagChunks: [],           // шлак: {x,y,r,alive,age} — корка встаёт по мере остывания валиков
    slagLast: null,           // последняя координата куска шлака по каждому шву (прореживание)
    polishMap: new Map(),     // ключ y-сегмента -> 0..1 (блеск)
    cleanedFrac: 0,           // доля отбитого шлака
    polishedFrac: 0,          // доля отполированного

    sparks: [],               // искры
    smoke: [],                // дымок
    shards: [],               // осколки шлака (молоток)
    glowPolish: [],           // блики щётки

    overheatT: 0,             // накопленный перегрев (прожож)
    blobT: 0,                 // накопленное «медленное грей» (блямба)
    skipT: 0,                 // таймер прерывистого наплавления (непровар)
    freezeT: 0,               // накопленное «примерзание» электрода при стойке на малом токе (ММА)

    lostT: 0,                 // сколько дуга вне стыка (лаг до обрыва)
    lastLostWarnT: 0,         // когда Михалыч предупреждал об уходе от стыка
    lastHintT: 0,             // троттлинг подсказки управления

    contWeldT: 0,             // непрерывное время сварки (для жара)
    heat: 0,                  // 0..1 уровень жара (красный винъет)
    shake: 0,                 // дрожание курсора
    flashT: 0,                // белая вспышка без маски
    blindT: 0,                // ослепление после сварки без маски (сек)
    blindSpots: null,         // «зайчики» — цветные пятна на глазах
    warnedRodHalf: false,     // предупредили ли, что электрод на исходе
    time: 0,
    lastFrame: 0,
    raf: 0,
    running: false,

    stats: {
      samples: [],            // {y, dev, speed}
      zigAmp: 0,              // амплитуда «елочки» (размах отклонения)
      zigChanges: 0,          // счёты смены направления поперёк шва
      zigHi: null,            // пик отклонения (затухающее окно)
      zigLo: null,            // низ отклонения (затухающее окно)
      lastDevSign: 0,
      lastDevX: 0,
      maxDev: 0,
      burnthroughs: 0,
      noMaskHits: 0,          // сколько раз варишь без маски (штраф к дефектам)
      slowTime: 0,
      fastTime: 0,
      coverage: 0,
      sags: 0                 // провисы вертикального шва (перегрев ванны)
    },

    mentorTimer: 0,
    idleLineT: 0,

    finished: false,
    rewardPaid: false,
    _lastQ: null
  };
}

/* ============================================================
   РЕНДЕР ЭКРАНА (вызывается из shop.js при переходе на стол)
   ============================================================ */
function renderTable(){
  if(!prepMission){ showScreen("missions"); return; }
  teardownWeldSession();          // на случай повторного входа

  const s = weldSession = freshSession();
  const machine = findItem("machine", s.machineId);
  const mask = findItem("mask", s.maskId);
  const suit = findItem("suit", s.suitId);
  const gloves = findItem("gloves", s.glovesId);

  /* Верхняя панель */
  $("wt-title").textContent = "📋 " + s.mission.title;
  $("wt-sub").textContent = s.mission.metal + " · толщина " + s.thickness.toFixed(1) + " мм · награда " + s.mission.reward.toLocaleString("ru-RU") + " ₽";
  $("wt-gear").innerHTML =
    '<span class="gear-chip">🥽 ' + mask.name + '</span>' +
    '<span class="gear-chip">🧥 ' + suit.name + '</span>' +
    '<span class="gear-chip">🧤 ' + gloves.name + '</span>' +
    '<span class="gear-chip">⚡ ' + machine.name + '</span>';

  /* Аппарат */
  const isMig = s.machineId === "mig";
  $("wt-feed-group").style.display = isMig ? "" : "none";
  $("wt-current-val").textContent = s.current;
  $("wt-feed").value = s.feed;
  $("wt-feed-val").textContent = s.feed;

  const hint = isMig ? s.mission.hintMIG : s.mission.hintMMA;
  $("wt-hint").innerHTML = "💬 Подсказка Михалыча для этой миссии: диаметр <b>" + hint + "</b>. Он обычно прав. Обычно.";

  /* Электрод */
  updateElectrodeUI();
  $("btn-new-electrode").style.display = (s.machineId === "mma") ? "" : "none";

  /* Маска: сброс визора после прошлой сессии + арт под экипированную маску */
  $("btn-mask").textContent = "🥽 Опустить маску";
  resetMaskVisor();
  $("wt-mask-art").innerHTML = buildMaskArt(s.maskId);
  updateMaskOverlay(true);

  /* Фазы кнопок */
  setPhaseUI("prep");
  $("wt-stick-warn").classList.remove("show");
  $("wt-flash").style.opacity = 0;
  $("wt-heat-vig").style.opacity = 0;
  $("wt-canvas-wrap").style.transform = "";

  /* Наставник */
  $("wt-mentor-face").innerHTML = MENTOR_SVG;
  sayMihalych(pickLine(MIHALICH.idle), "neutral", 5);
  setPhaseHint(s.mission && s.mission.fence
    ? "Забор в двух швах: сначала стык балок центрального столба — варим в стоячем положении, с выдержками (подержал–остыл–пошёл). Потом стык лаги поперёк столбов — горизонтальный шов."
    : "Настрой ток, опусти маску. Дуга: зажми ЛКМ у стыка — горит, пока держишь; отпустил — погасла.");

  /* Canvas */
  const cv = $("wt-canvas");
  s.ctx = cv.getContext("2d");
  bindCanvasEvents(s);

  /* Аппарат РЕЗАНТА 2000 в «Пульт сварщика» — свой канвас и свои события ручки */
  const mcv = $("wt-machine-canvas");
  if(mcv) s.mctx = mcv.getContext("2d");
  bindMachineEvents(s);

  s.lastFrame = performance.now();
  s.running = true;
  s.raf = requestAnimationFrame(weldLoop);
  ambienceStart();                // фоновый гул цеха на время смены
}

/* Остановка цикла и отписка событий при уходе со стола */
function teardownWeldSession(){
  const s = weldSession;
  if(!s) return;
  s.running = false;
  if(s.raf) cancelAnimationFrame(s.raf);
  unbindCanvasEvents(s);
  unbindMachineEvents(s);
  arcStop();
  brushStop();
  ambienceStop();
  weldSession = null;
}

/* ============================================================
   УПРАВЛЕНИЕ (кнопки панели; силу тока выставляет ручка аппарата)
   ============================================================ */
function bindTableControls(){
  $("btn-weld-surrender").onclick = () => {
    playClick();
    teardownWeldSession();
    showScreen("menu");
  };

  $("wt-feed").oninput = () => {
    const s = weldSession; if(!s) return;
    s.feed = parseInt($("wt-feed").value, 10);
    $("wt-feed-val").textContent = s.feed;
  };

  $("btn-mask").onclick = () => {
    const s = weldSession; if(!s || s.phase === "done") return;
    playClick();
    s.maskDown = !s.maskDown;
    $("btn-mask").textContent = s.maskDown ? "🥽 Поднять маску" : "🥽 Опустить маску";
    updateMaskOverlay(false);
    if(s.maskDown){
      animateMaskDown();
      sayMihalych("Маска на месте. Двойной клик у стыка — и дуга твоя.", "neutral", 4);
    }else{
      if(s.arcOn) extinguishArc(s, "manual");
      animateMaskUp();
      sayMihalych("Маску поднял? Смело. Глупо, но смело.", "amused", 3);
    }
  };

  $("btn-new-electrode").onclick = () => {
    const s = weldSession; if(!s || s.machineId !== "mma") return;
    /* Не даём платить за живой электрод */
    if(!s.rodBurned && s.rodUsed < 0.5){
      playError();
      toast("Электрод ещё живой — не жги деньги зря.");
      return;
    }
    playClick();
    /* Электрод теперь стоит денег — расходник не бездонный */
    const cost = 10;
    if(save.balance >= cost){
      save.balance -= cost;
      persist();
      renderBalances();
      toast("Новый электрод вставлен. −" + cost + " ₽ с баланса.");
    }else{
      toast("Денег на электрод нет — Михалыч одолжил. Вернёшь со следующей смены.");
    }
    s.rodBurned = false;
    s.rodUsed = 0;
    s.rodHeat = 0;
    s.freezeT = 0;
    s.warnedRodHalf = false;
    s.stuck = false;
    s.stuckT = 0;
    s.stuckPos = null;
    s.jiggle = 0;
    $("wt-stick-warn").classList.remove("show");
    updateElectrodeUI();
    sayMihalych("Меняй расходник вовремя — это не economy-класс, экономить нельзя.", "neutral", 4);
  };

  $("rack-hammer").onclick = () => selectTool("hammer");
  $("rack-brush").onclick = () => selectTool("brush");

  $("btn-finish-weld").onclick = () => {
    const s = weldSession; if(!s || s.phase !== "prep") return;
    playClick();
    finishWelding(s);
  };

  $("btn-hand-in").onclick = () => {
    const s = weldSession; if(!s || s.phase !== "clean") return;
    playClick();
    handInWork(s);
  };
}

/* ---------- Ручка силы тока на аппарате РЕЗАНТА 2000 (в «Пульт сварщика») ---------- */

/* Установить ток (клампим диапазон, шаг 5 А) и обновить показания */
function adjustCurrent(s, value){
  const nv = Math.max(CUR_MIN, Math.min(CUR_MAX, Math.round(value / CUR_STEP) * CUR_STEP));
  if(nv === s.current) return;
  s.current = nv;
  const el = $("wt-current-val");
  if(el) el.textContent = String(nv);
}

function knobAngleAt(x, y){
  return Math.atan2(y - KNOB.cy, x - KNOB.cx);
}

/* Захват ручки: дальше тянем по дуге — как настоящий реостат.
   Координаты (x,y) — в системе канваса аппарата на пульте. */
function startKnobDrag(s, x, y){
  s.knobDrag = { last: knobAngleAt(x, y), total: 0, startCurrent: s.current };
  const cv = $("wt-machine-canvas");
  if(cv) cv.style.cursor = "grabbing";
}

/* Ведение ручки: накопленный угол → ток (270° хода ≈ весь диапазон) */
function updateKnobDrag(s, x, y){
  if(!s.knobDrag) return;
  const a = knobAngleAt(x, y);
  let d = a - s.knobDrag.last;
  while(d > Math.PI) d -= Math.PI * 2;
  while(d < -Math.PI) d += Math.PI * 2;
  s.knobDrag.last = a;
  s.knobDrag.total += d;
  const delta = (s.knobDrag.total / KNOB_SWEEP) * (CUR_MAX - CUR_MIN);
  adjustCurrent(s, s.knobDrag.startCurrent + delta);
}

function endKnobDrag(s){
  if(!s || !s.knobDrag) return;
  s.knobDrag = null;
  const cv = $("wt-machine-canvas");
  if(cv) cv.style.cursor = "";
}

function selectTool(tool){
  const s = weldSession; if(!s) return;
  applyToolUI(tool);
  playClick();
  setPhaseHint(tool === "hammer"
    ? "Кликай по шваку — отбивай чёрный шлак."
    : "Веди зажатой мышкой по чистому металлу — полируй до блеска.");
}

function applyToolUI(tool){
  const s = weldSession; if(!s) return;
  s.tool = tool;
  /* На стенде выбранный инструмент «поднят» с гвоздика, остальные висят */
  const rh = $("rack-hammer"), rb = $("rack-brush");
  if(rh) rh.classList.toggle("held", tool === "hammer");
  if(rb) rb.classList.toggle("held", tool === "brush");
}

/* Перевод интерфейса в фазу prep | clean | done */
function setPhaseUI(phase){
  $("btn-finish-weld").style.display = (phase === "prep") ? "" : "none";
  $("btn-hand-in").style.display = (phase === "clean") ? "" : "none";
  /* Стенд с инструментами виден только в фазе зачистки */
  $("wt-tools").style.display = (phase === "clean") ? "" : "none";
  $("btn-mask").style.display = (phase === "done") ? "none" : "";
  if(phase === "clean"){
    setPhaseHint("Шов под шлаком. Возьми молоток со стенда слева и отбей окалину; щёткой отполируй до блеска.");
  }
}

function setPhaseHint(txt){ $("wt-phase-hint").textContent = txt; }

/* ============================================================
   МАСКА И ЗАТЕМНЕНИЕ
   До дуги: grandpa — 95% темноты, standard — 85%, chameleon — 15% зелёный.
   Во время дуги маска просвечивает (видно искру и ванну):
   grandpa — 0.52, standard — 0.42, chameleon — 0.26 зелёный (лучший обзор).
   ============================================================ */
function maskDarkness(s){
  if(!s.maskDown) return { alpha: 0, green: false };
  switch(s.maskId){
    case "grandpa":   return s.arcOn ? { alpha: 0.52, green: false } : { alpha: 0.95, green: false };
    case "standard":  return s.arcOn ? { alpha: 0.42, green: false } : { alpha: 0.85, green: false };
    case "chameleon": return s.arcOn ? { alpha: 0.26, green: true }  : { alpha: 0.15, green: true };
    default:          return s.arcOn ? { alpha: 0.45, green: false } : { alpha: 0.85, green: false };
  }
}

function updateMaskOverlay(instant){
  const s = weldSession; if(!s) return;
  const ov = $("wt-mask-overlay");
  const d = maskDarkness(s);
  ov.classList.toggle("instant", !!instant);
  if(d.green){
    ov.style.background = "rgba(16,94,70," + d.alpha + ")";
  }else{
    ov.style.background = "rgba(8,10,14," + d.alpha + ")";
  }
  ov.classList.toggle("on", d.alpha > 0.01);
}

/* ============================================================
   АРТ МАСКИ — SVG корпуса визора. Рисуется под экипированную
   маску: дедовский щиток (ржавчина, вмятины, трещина, заплата),
   «Стандарт» (амберная окантовка, заклёпки) и «Хамелеон Про»
   (солнечная панель автозатемнения, сенсор, глянец).
   ViewBox 960×470 = разрешение канваса; окно фильтра
   (192,118 → 768,306) совпадает с .mask-lens из game.css.
   ============================================================ */
function buildMaskArt(maskId){
  const V = {
    grandpa: {
      gTop:"#7A6A52", gBot:"#4A3E2E", edge:"#241D13",
      foamTop:"#2A2115", foamBot:"#171008", strap:"#5C4A32",
      accent:"#8B7355", label:"ЩИТОК · ДЕДА МИТИЯ", labelFill:"rgba(230,220,200,.3)"
    },
    standard: {
      gTop:"#2A323D", gBot:"#141922", edge:"#0B0E13",
      foamTop:"#1B212B", foamBot:"#10141B", strap:"#334155",
      accent:"#F59E0B", label:"СТАНДАРТ · М/С-04", labelFill:"rgba(148,163,184,.42)"
    },
    chameleon: {
      gTop:"#17402F", gBot:"#0A2018", edge:"#05130D",
      foamTop:"#12291E", foamBot:"#081710", strap:"#1F2937",
      accent:"#34D399", label:"ХАМЕЛЕОН ПРО · AD-2000", labelFill:"rgba(110,231,183,.42)"
    }
  }[maskId] || {
    gTop:"#2A323D", gBot:"#141922", edge:"#0B0E13",
    foamTop:"#1B212B", foamBot:"#10141B", strap:"#334155",
    accent:"#F59E0B", label:"СТАНДАРТ · М/С-04", labelFill:"rgba(148,163,184,.42)"
  };

  /* Формы корпусов масок — разные силуэты для визуального отличия */
  const OUTER_grandpa = "M44,0 H916 Q960,0 960,44 V426 Q960,470 916,470 H44 Q0,470 0,426 V44 Q0,0 44,0 Z";
  const OUTER_standard = "M44,0 H916 Q960,0 960,44 V426 Q960,470 916,470 H44 Q0,470 0,426 V44 Q0,0 44,0 Q0,44 44,44 H916 Q960,44 960,88 V426 Q960,470 916,470 H44 Q0,470 0,426 V88 Q0,44 44,44 Z";
  const OUTER_chameleon = "M44,0 H916 Q960,0 960,44 V426 Q960,470 916,470 H44 Q0,470 0,426 V44 Q0,0 44,0 Z";

  const HOLE = "M212,118 H748 Q768,118 768,138 V286 Q768,306 748,306 H212 Q192,306 192,286 V138 Q192,118 212,118 Z";
  const FOAM = "M202,98 H758 Q788,98 788,128 V296 Q788,326 758,326 H202 Q172,326 172,296 V128 Q172,98 202,98 Z";

  const SHELL = (maskId === "grandpa" ? OUTER_grandpa : maskId === "standard" ? OUTER_standard : OUTER_chameleon) + " " + HOLE;

  /* Декор поверхности — только внутри корпуса и вне окна фильтра */
  let deco = "";
  if(maskId === "grandpa"){
    deco =
      '<ellipse cx="118" cy="86" rx="48" ry="26" fill="#92400E" opacity=".22" transform="rotate(-14 118 86)"/>' +
      '<ellipse cx="852" cy="70" rx="40" ry="22" fill="#92400E" opacity=".18" transform="rotate(10 852 70)"/>' +
      '<ellipse cx="86" cy="392" rx="52" ry="24" fill="#92400E" opacity=".2" transform="rotate(8 86 392)"/>' +
      '<ellipse cx="880" cy="300" rx="34" ry="46" fill="#7C2D12" opacity=".16"/>' +
      /* вмятины: тень + блик */
      '<ellipse cx="92" cy="378" rx="34" ry="17" fill="rgba(0,0,0,.3)"/>' +
      '<ellipse cx="92" cy="374" rx="29" ry="13" fill="rgba(255,255,255,.07)"/>' +
      '<ellipse cx="874" cy="120" rx="26" ry="14" fill="rgba(0,0,0,.26)"/>' +
      /* трещина от верхнего края */
      '<path d="M96,2 L128,58 L118,84 L146,96" fill="none" stroke="#1C150C" stroke-width="2.5" opacity=".8"/>' +
      '<path d="M128,58 L154,50" fill="none" stroke="#1C150C" stroke-width="2" opacity=".7"/>' +
      /* царапины */
      '<path d="M806,52 L884,92 M830,44 L906,80 M60,140 L120,178" fill="none" stroke="rgba(226,232,240,.2)" stroke-width="1.5"/>' +
      /* заплата из «скотча» */
      '<g transform="rotate(-8 850 384)"><rect x="806" y="364" width="88" height="40" rx="3" fill="#8B7355" opacity=".85"/>' +
      '<rect x="806" y="364" width="88" height="40" rx="3" fill="none" stroke="#5C4A32" stroke-width="2"/></g>';
  }else if(maskId === "chameleon"){
    let cells = "";
    for(let i = 0; i < 8; i++){
      cells += '<rect x="' + (312 + i * 43) + '" y="62" width="36" height="16" rx="3" fill="#1E1B4B" stroke="rgba(110,231,183,.4)" stroke-width="1.5"/>';
    }
    deco =
      /* солнечная панель автозатемнения */
      cells +
      '<circle cx="792" cy="70" r="10" fill="#34D399" opacity=".22"/>' +
      '<circle cx="792" cy="70" r="5.5" fill="#34D399"/>' +
      /* зелёная окантовка вокруг поролона */
      '<rect x="158" y="84" width="644" height="256" rx="38" fill="none" stroke="#34D399" stroke-width="3" opacity=".45"/>' +
      /* верхний глянец корпуса */
      '<path d="M0,110 Q480,34 960,110 L960,0 L0,0 Z" fill="rgba(110,231,183,.05)"/>';
  }else{ /* standard */
    deco =
      '<rect x="158" y="84" width="644" height="256" rx="38" fill="none" stroke="#F59E0B" stroke-width="3" opacity=".5"/>' +
      /* аккуратные заклёпки по углам окна */
      '<circle cx="150" cy="76" r="4.5" fill="#94A3B8" stroke="#0B0E13" stroke-width="2"/>' +
      '<circle cx="810" cy="76" r="4.5" fill="#94A3B8" stroke="#0B0E13" stroke-width="2"/>' +
      '<circle cx="150" cy="348" r="4.5" fill="#94A3B8" stroke="#0B0E13" stroke-width="2"/>' +
      '<circle cx="810" cy="348" r="4.5" fill="#94A3B8" stroke="#0B0E13" stroke-width="2"/>' +
      '<path d="M60,0 L210,0 L90,470 L0,470 L0,320 Z" fill="rgba(255,255,255,.03)"/>';
  }

  return '' +
    '<defs>' +
      '<linearGradient id="mkShell" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="' + V.gTop + '"/><stop offset="1" stop-color="' + V.gBot + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="mkFoam" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="' + V.foamTop + '"/><stop offset="1" stop-color="' + V.foamBot + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="mkMetal" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#D6DEE8"/><stop offset=".55" stop-color="#8A97A8"/><stop offset="1" stop-color="#5B6980"/>' +
      '</linearGradient>' +
      '<clipPath id="mkClip"><path d="' + SHELL + '" clip-rule="evenodd"/></clipPath>' +
    '</defs>' +

    /* корпус с окном под фильтр */
    '<path d="' + SHELL + '" fill-rule="evenodd" fill="url(#mkShell)" stroke="' + V.edge + '" stroke-width="5"/>' +
    '<g clip-path="url(#mkClip)">' + deco + '</g>' +

    /* поролонная прокладка вокруг фильтра + прострочка */
    '<path d="' + FOAM + ' ' + HOLE + '" fill-rule="evenodd" fill="url(#mkFoam)"/>' +
    '<path d="' + FOAM + '" fill="none" stroke="rgba(0,0,0,.4)" stroke-width="3"/>' +
    '<rect x="182" y="108" width="596" height="208" rx="24" fill="none" stroke="rgba(148,163,184,.16)" stroke-width="2" stroke-dasharray="9 7"/>' +
    /* фаска окна фильтра */
    '<path d="' + HOLE + '" fill="none" stroke="rgba(0,0,0,.65)" stroke-width="3"/>' +

    /* боковые pivot-винты headgear-а — видно, что маска на шарнире */
    '<g><circle cx="26" cy="212" r="21" fill="url(#mkMetal)" stroke="#0B0E13" stroke-width="3"/>' +
      '<circle cx="26" cy="212" r="8" fill="#0B0E13"/><path d="M20,212 H32" stroke="#94A3B8" stroke-width="2.5"/></g>' +
    '<g><circle cx="934" cy="212" r="21" fill="url(#mkMetal)" stroke="#0B0E13" stroke-width="3"/>' +
      '<circle cx="934" cy="212" r="8" fill="#0B0E13"/><path d="M928,212 H940" stroke="#94A3B8" stroke-width="2.5"/></g>' +

    /* вентиляционные прорези снизу */
    '<g fill="rgba(0,0,0,.55)">' +
      '<rect x="388" y="396" width="34" height="12" rx="6"/><rect x="438" y="396" width="34" height="12" rx="6"/>' +
      '<rect x="488" y="396" width="34" height="12" rx="6"/><rect x="538" y="396" width="34" height="12" rx="6"/>' +
    '</g>' +

    /* клипса-табличка */
    '<text x="480" y="448" text-anchor="middle" font-family="Verdana,Arial,sans-serif" font-size="17" ' +
      'font-weight="700" letter-spacing="5" fill="' + V.labelFill + '">' + V.label + '</text>' +

    /* головной обруч с ручкой — отдельная группа для запаздывающего хлыста */
    '<g class="mask-head">' +
      '<rect x="330" y="12" width="300" height="30" rx="9" fill="' + V.strap + '" stroke="#0B0E13" stroke-width="3"/>' +
      '<path d="M355,16 V38 M380,16 V38 M405,16 V38 M430,16 V38 M455,16 V38 M480,16 V38 M505,16 V38 M530,16 V38 M555,16 V38 M580,16 V38 M605,16 V38" stroke="rgba(0,0,0,.28)" stroke-width="2"/>' +
      '<circle cx="345" cy="27" r="4.5" fill="#94A3B8" stroke="#0B0E13" stroke-width="2"/>' +
      '<circle cx="615" cy="27" r="4.5" fill="#94A3B8" stroke="#0B0E13" stroke-width="2"/>' +
      '<path d="M404,16 Q480,-4 556,16" fill="none" stroke="#0B0E13" stroke-width="12" stroke-linecap="round"/>' +
      '<path d="M404,16 Q480,-4 556,16" fill="none" stroke="' + V.accent + '" stroke-width="6" stroke-linecap="round" opacity=".9"/>' +
    '</g>';
}

/* ============================================================
   АНИМАЦИЯ МАСКИ (тайминги синхронны с keyframes game.css)
   Надевание: подлёт сверху → разворот rotateX → посадка с
   отскоком; затемнение «лица» стартует вместе с маской;
   в момент касания — звук «клац» и лёгкая тряска стола.
   ============================================================ */
const MASK_DROP_MS = 950, MASK_LIFT_MS = 520, MASK_CONTACT = 0.62;

function animateMaskDown(){
  const visor = $("wt-mask-visor"); if(!visor) return;
  const ov = $("wt-mask-overlay"), wrap = $("wt-canvas-wrap");
  clearTimeout(visor._t); clearTimeout(visor._t2);
  ov.classList.remove("dim-out");
  ov.classList.add("on", "dim-in");        /* темнота нарастает по мере подлёта */
  visor.className = "weld-mask-visor drop";
  /* момент посадки (~62% анимации): глухой металлический «клац» + тряска */
  visor._t = setTimeout(() => {
    if(!weldSession || !weldSession.maskDown) return;
    playMaskClank();
    if(wrap){
      wrap.classList.remove("shake");
      void wrap.offsetWidth;               /* перезапуск анимации тряски */
      wrap.classList.add("shake");
    }
  }, Math.round(MASK_DROP_MS * MASK_CONTACT));
  visor._t2 = setTimeout(() => {
    if(weldSession && weldSession.maskDown) visor.className = "weld-mask-visor hold";
    ov.classList.remove("dim-in");         /* .on держит opacity:1 — без скачка */
  }, MASK_DROP_MS + 30);
}

function animateMaskUp(){
  const visor = $("wt-mask-visor"); if(!visor) return;
  const ov = $("wt-mask-overlay");
  clearTimeout(visor._t); clearTimeout(visor._t2);
  ov.classList.add("dim-out");             /* анимация перебивает transition */
  ov.classList.remove("on", "dim-in");
  visor.className = "weld-mask-visor lift";
  playMaskLift();
  visor._t = setTimeout(() => {
    if(!weldSession || !weldSession.maskDown) visor.className = "weld-mask-visor";
    ov.classList.remove("dim-out");
  }, MASK_LIFT_MS + 30);
}

/* Сброс визора/оверлея/стола в исходное — при входе на стол */
function resetMaskVisor(){
  const visor = $("wt-mask-visor");
  if(visor){ clearTimeout(visor._t); clearTimeout(visor._t2); visor.className = "weld-mask-visor"; }
  const ov = $("wt-mask-overlay");
  if(ov) ov.classList.remove("on", "dim-in", "dim-out");
  const wrap = $("wt-canvas-wrap");
  if(wrap) wrap.classList.remove("shake");
  const gaze = $("wt-mask-gaze");
  if(gaze){ gaze._g = null; gaze.style.transform = ""; }
}

/* ============================================================
   СЛЕЖЕНИЕ МАСКИ ЗА ЭЛЕКТРОДОМ
   С опущенной маской видно только окно фильтра — если сварить
   в стороне, шов прячется за корпусом. Поэтому «голова» сварщика
   (весь визор) плавно доворачивается к электроду: сдвиг + 3D-наклон.
   Амплитуды подобраны так, что окно фильтра (центр окна в canvas-координатах
   (480,212), полуразмеры 288×94) при любом положении электрода покрывает
   точку сварки — остаточное смещение электрода относительно центра окна:
     горизонт: |mx-480|·(1-210/480) ≤ 270 < 288
     вертикаль: |(my-212)-175·(my-235)/235| ≤ 83 < 94   (худший случай my=470)
   ============================================================ */
const GAZE_MAX_X = 210, GAZE_MAX_Y = 175, GAZE_TILT_Y = 7, GAZE_TILT_X = 5;

function updateMaskGaze(s, dt){
  const gazeEl = $("wt-mask-gaze"); if(!gazeEl) return;
  const g = gazeEl._g || (gazeEl._g = { x:0, y:0 });
  let tx = 0, ty = 0;
  /* Слежение только когда курсор на столе: до первого движения мыши
     (mx=-999) и когда рука ушла на пульт — маска смотрит прямо.
     Исключение: залипший электрод примёрз к точке — маска продолжает
     смотреть на неё, даже если курсор уехал по столбиться от липкого жала */
  if(s && s.maskDown && (s.cursorIn || (s.stuck && s.stuckPos))){
    /* Нормированное смещение электрода от центра кадра (-1..1):
       при залипании — точка прилипания, иначе — курсор */
    const ex = (s.stuck && s.stuckPos) ? s.stuckPos.x : s.mx;
    const ey = (s.stuck && s.stuckPos) ? s.stuckPos.y : s.my;
    const nx = Math.max(-1, Math.min(1, (ex - WCW / 2) / (WCW / 2)));
    const ny = Math.max(-1, Math.min(1, (ey - WCH / 2) / (WCH / 2)));
    tx = nx * GAZE_MAX_X;
    ty = ny * GAZE_MAX_Y;
  }
  /* Плавное приближение (экспоненциальное сглаживание, не зависит от FPS) */
  const k = 1 - Math.exp(-dt * 6.5);
  g.x += (tx - g.x) * k;
  g.y += (ty - g.y) * k;
  /* Наклон: маска поворачивается к электроду — правый край уходит вглубь,
     нижний — когда электрод снизу. Даёт ощущение 3D-головы, а не просто слайда */
  const ry = (g.x / GAZE_MAX_X) * GAZE_TILT_Y;
  const rx = -(g.y / GAZE_MAX_Y) * GAZE_TILT_X;
  gazeEl.style.transform =
    "translate3d(" + g.x.toFixed(1) + "px," + g.y.toFixed(1) + "px,0)" +
    " rotateY(" + ry.toFixed(2) + "deg) rotateX(" + rx.toFixed(2) + "deg)";
}

/* ============================================================
   СОБЫТИЯ КАНВАСА
   ============================================================ */
function bindCanvasEvents(s){
  const cv = $("wt-canvas");
  const onDown = e => {
    if(!weldSession || weldSession !== s) return;
    updateMouse(s, e);
    s.mouseDown = true;
    s.moveDist = 0;
    s.holdT = 0;
    handlePress(s);
  };
  const onMove = e => {
    if(!weldSession || weldSession !== s) return;
    /* Ручку тока крутят на канвасе пульта — во время её захвата здесь замолчим */
    if(s.knobDrag) return;
    const prevX = s.mx, prevY = s.my;
    const wasIn = s.cursorIn !== false;
    updateMouse(s, e);
    if(wasIn && s.cursorIn){
      const dx = s.mx - prevX, dy = s.my - prevY;
      s.moveDist += Math.hypot(dx, dy);
      if(s.mouseDown){
        handleDrag(s, dx, dy);
      }
    }
    /* Отлип залипшего электрода: рывок копим из движения мыши ВСЕГДА —
       с отпущенной кнопкой тоже («ПРИЛИП! ДЁРГАЙ МЫШКОЙ» — кнопку никто не держит),
       и даже за пределами канваса (movementX/Y, масштабированные к 960px ширины). */
    if(s.stuck && !s.knobDrag){
      const cv = $("wt-canvas"), r = cv.getBoundingClientRect();
      const sx = r.width ? WCW / r.width : 1;
      const jx = (wasIn && s.cursorIn) ? (s.mx - prevX) : ((e.movementX || 0) * sx);
      const jy = (wasIn && s.cursorIn) ? (s.my - prevY) : ((e.movementY || 0) * sx);
      s.jiggle += Math.hypot(jx, jy);
      if(s.jiggle > 90) unstickElectrode(s);
    }
  };
  const onUp = () => {
    if(!weldSession || weldSession !== s) return;
    endKnobDrag(s);
    s.mouseDown = false;
    s.holdT = 0;
    brushStop();
    /* Отпустил кнопку — дуга погасла (и у ММА, и у MIG): горит только
       пока кнопка зажата. */
    if(s.arcOn) extinguishArc(s, "lift");
  };
  const onLeave = () => {
    if(!weldSession || weldSession !== s) return;
    endKnobDrag(s);
    s.mouseDown = false;
    s.holdT = 0;
    brushStop();
    s.cursorIn = false;   // держак замирает на месте, координаты не сбрасываем
    if(s.arcOn) extinguishArc(s, "lift");
  };
  cv.addEventListener("mousedown", onDown);
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
  cv.addEventListener("mouseleave", onLeave);
  s._handlers = { onDown, onMove, onUp, onLeave };
}

function unbindCanvasEvents(s){
  if(!s || !s._handlers) return;
  const h = s._handlers;
  $("wt-canvas").removeEventListener("mousedown", h.onDown);
  window.removeEventListener("mousemove", h.onMove);
  window.removeEventListener("mouseup", h.onUp);
  $("wt-canvas").removeEventListener("mouseleave", h.onLeave);
  s._handlers = null;
}

/* ============================================================
   СОБЫТИЯ АППАРАТА РЕЗАНТА 2000 НА «ПУЛЬТЕ СВАРЩИКА»
   Ручка тока: захват мышкой и ведение по дуге, колесо — шаг ±5 А.
   Координаты считаем в системе канваса пульта (PMCW × PMCH).
   ============================================================ */
function machinePoint(e){
  const cv = $("wt-machine-canvas");
  const r = cv.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * (PMCW / r.width),
    y: (e.clientY - r.top) * (PMCH / r.height)
  };
}

function bindMachineEvents(s){
  const cv = $("wt-machine-canvas");
  if(!cv) return;
  const onDown = e => {
    if(!weldSession || weldSession !== s) return;
    const p = machinePoint(e);
    if(knobHit(p.x, p.y)){
      e.preventDefault();               // чтобы курсор не утаскивал выделение страницы
      startKnobDrag(s, p.x, p.y);
      playClick();
    }
  };
  const onMove = e => {
    if(!weldSession || weldSession !== s) return;
    const p = machinePoint(e);
    if(s.knobDrag){
      updateKnobDrag(s, p.x, p.y);     // тянем ручку — крутим ток, дуга не прыгает
      return;
    }
    s.mHover = knobHit(p.x, p.y);
    cv.style.cursor = s.mHover ? "grab" : "";
  };
  const onUp = () => {
    if(!weldSession || weldSession !== s) return;
    endKnobDrag(s);
  };
  const onWheel = e => {
    if(!weldSession || weldSession !== s) return;
    const p = machinePoint(e);
    if(!knobHit(p.x, p.y)) return;     // колесом крутим только ручку аппарата
    e.preventDefault();
    adjustCurrent(s, s.current + (e.deltaY < 0 ? CUR_STEP : -CUR_STEP));
  };
  cv.addEventListener("mousedown", onDown);
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
  cv.addEventListener("wheel", onWheel, { passive: false });
  s._machineHandlers = { onDown, onMove, onUp, onWheel };
}

function unbindMachineEvents(s){
  if(!s || !s._machineHandlers) return;
  const h = s._machineHandlers;
  const cv = $("wt-machine-canvas");
  if(cv){
    cv.removeEventListener("mousedown", h.onDown);
    cv.removeEventListener("wheel", h.onWheel);
  }
  window.removeEventListener("mousemove", h.onMove);
  window.removeEventListener("mouseup", h.onUp);
  s._machineHandlers = null;
}

function updateMouse(s, e){
  const cv = $("wt-canvas");
  const r = cv.getBoundingClientRect();
  const x = (e.clientX - r.left) * (WCW / r.width);
  const y = (e.clientY - r.top) * (WCH / r.height);
  /* Курсор ушёл с рабочей зоны (например, на пульт) — держак замирает
     на месте, как рука сварщика, а не исчезает из кадра */
  const inside = (x >= -30 && y >= -30 && x <= WCW + 30 && y <= WCH + 30);
  if(inside){
    s.mx = x; s.my = y;
  }
  s.cursorIn = inside;
  s.overMetal = (s.mx >= PLATE_L && s.mx <= PLATE_R && s.my >= PLATE_T && s.my <= PLATE_B);
}

/* ============================================================
   НАЖАТИЕ / ПЕРЕТАСКИВАНИЕ (розжиг, залипание, инструменты)
   ============================================================ */
function handlePress(s){
  if(s.phase === "clean"){
    if(s.tool === "hammer") hammerStrike(s);
    return;
  }
  if(s.phase !== "prep") return;

  /* Ослеп после сварки без маски — дугу не зажечь, пока не отпустит */
  if(s.blindT > 0){
    playError();
    toast("Ослеп! Посиди, поморгай, пока зайчики не разойдутся...");
    return;
  }

  /* Попытка варить без маски — вспышка, штраф, ругань */
  if(!s.maskDown){
    flashNoMask(s);
    return;
  }
  if(s.rodBurned){
    toast("Электрод сгорел! Вставь новый на панели слева.");
    playError();
    sayMihalych("У тебя стержень сгорел, а ты жмёшь! Ну ты и конструктор.", "angry", 4);
    return;
  }
  if(!s.overMetal){
    toast("Сюда дуга не прыгает — это стол, а не металл.");
    return;
  }

  if(s.machineId === "mma"){
    /* ММА: нажал ЛКМ по металлу у стыка — дуга горит, пока кнопка зажата */
    tryStrikeMMA(s);
  }else{
    /* MIG: дуга сразу при зажатии ЛКМ */
    startArc(s);
  }
}

function handleDrag(s, dx, dy){
  if(s.phase === "clean"){
    if(s.tool === "brush") brushMove(s, dx, dy);
    return;
  }
  if(s.phase !== "prep") return;

  /* Дёргаем мышкой при залипании (ММА).
     Рывок копится в оконном onMove (движение мыши при любой кнопке и за пределами
     канваса), здесь только не двигаем дугу — электрод залип, держак стоит. */
  if(s.stuck){
    return;
  }

  /* Ведение дуги по стыку (пока кнопка зажата) */
  if(s.arcOn){
    moveArcWithCursor(s, dx, dy);
  }
}

/* ---------- Розжиг ММА: нажатие ЛКМ — дуга горит, пока кнопка зажата ---------- */
function tryStrikeMMA(s){
  if(s.stuck || s.arcOn) return;
  const spec = MMA_SPEC[s.consumable] || MMA_SPEC["3.0"];

  if(s.current < spec.min){
    /* Совсем слабый ток: дуга не зажигается, и «блокировки» нет — холодный стержень
       сразу примерзает к металлу. Отлип — тряской мыши (см. onMove/handleDrag).
       Подсказку показываем редко, чтобы не спамила при каждом клике. */
    if(s.time - (s.lastHintT || 0) > 3){
      s.lastHintT = s.time;
      toast("Слабый ток для электрода " + s.consumable + " мм! Электрод не зажигается — примерзает. Подними амперы — минимум " + spec.min + " А.");
      sayMihalych("Ток слабый, стержень сырой. Подними амперы ручкой на аппарате!", "annoyed", 4);
    }
    stickElectrode(s);
    return;
  }
  /* Зона розжига — у активного шва: вертикальный стык или горизонтальная лага */
  const smS = activeSeam(s);
  const nearSeam = smS.type === "v"
    ? Math.abs(s.mx - smS.x) <= 90
    : (Math.abs(s.my - smS.y) <= 45 && Math.abs(s.mx - SEAM_X) <= STRAP.half + 20);
  if(!nearSeam){
    toast(smS.type === "v" ? "Жги у стыка балок столба — по жёлтой пунктирной линии!" : "Жги по стыку лаги — по жёлтой пунктирной линии!");
    sayMihalych("Дугу зажигают по шву, а не нараспев по всей детали. К стыку!", "neutral", 3);
    return;
  }
  startArc(s);
  sayMihalych(pickLine(MIHALICH.strike), "happy", 3);
}

function startArc(s){
  if(s.arcOn || s.stuck || s.rodBurned) return;
  s.arcOn = true;
  s.arcPos = { x: s.mx, y: s.my };
  s.strikeT = 0;
  s.lastDragT = s.time;
  s.overheatT = 0;
  s.blobT = 0;
  /* Новый розжиг — чистое окно «елочки»: отсчёт отклонений от новой точки дуги */
  s.stats.zigHi = null;
  s.stats.zigLo = null;
  s.stats.lastDevSign = 0;
  arcStart(s.mx, s.my, s.current, s.machineId === "mig");
  updateMaskOverlay(false);   // хамелеон мгновенно темнеет
}

function extinguishArc(s, reason){
  if(!s.arcOn) return;
  s.arcOn = false;
  s.arcPos = null;
  arcStop();
  s.lastArcLostAt = s.time;
  updateMaskOverlay(false);
  if(reason === "lift" && s.strikeT > 1.2 && Math.random() < 0.35){
    sayMihalych(pickLine(MIHALICH.arcLost), "annoyed", 3);
  }
}

/* ---------- Залипание электрода (ММА) ---------- */
function stickElectrode(s){
  if(s.stuck || s.rodBurned) return;
  s.stuck = true;
  s.stuckT = 0;
  /* Электрод примерзает к точке, где стоит жало: держак замирает здесь
     (stuckPos), а не едет за курсором — иначе визуально «ничего не прилипло» */
  s.stuckPos = { x: s.mx, y: s.my };
  s.jiggle = 0;
  s.arcOn = false;
  s.arcPos = null;
  s.rodHeat = 0.35;
  playStuck(s.mx, s.my);
  updateMaskOverlay(false);
  $("wt-stick-warn").classList.add("show");
  sayMihalych(pickLine(MIHALICH.stick), "angry", 3);
  setPhaseHint("ПРИЛИП! Быстро подёргай мышкой влево-вправо!");
}

function unstickElectrode(s){
  s.stuck = false;
  s.stuckT = 0;
  s.stuckPos = null;
  s.jiggle = 0;
  s.rodHeat = Math.max(0, s.rodHeat - 0.4);
  $("wt-stick-warn").classList.remove("show");
  playUnstick(s.mx, s.my);
  toast("Оторвал! Электрод цел, но нагрет.");
  sayMihalych(pickLine(MIHALICH.unstick), "happy", 3);
  setPhaseHint("Дуга погасла — снова зажми ЛКМ у стыка.");
}

function burnElectrode(s){
  s.stuck = false;
  s.stuckPos = null;
  s.rodBurned = true;
  s.arcOn = false;
  s.arcPos = null;
  $("wt-stick-warn").classList.remove("show");
  playError();
  updateElectrodeUI();
  toast("Электрод сгорел дотла. Вставь новый.");
  sayMihalych(pickLine(MIHALICH.burned), "annoyed", 4);
}

/* ---------- Ведение дуги (обработчик движения мыши) ---------- */
function moveArcWithCursor(s, dx, dy){
  if(!s.arcOn) return;
  /* Дуга следует за курсором с инерцией (зазор 2–4 мм) */
  s.arcPos.x += (s.mx - s.arcPos.x) * 0.55;
  s.arcPos.y += (s.my - s.arcPos.y) * 0.55;

  /* Статистика «елочки»: амплитуда — размах отклонения от шва (peak-to-peak)
     по свежим окну; смена направления — колебания вокруг середины размаха */
  const dev = seamSignedDev(s);
  if(s.stats.zigHi === null){ s.stats.zigHi = dev; s.stats.zigLo = dev; }
  const mid = (s.stats.zigHi + s.stats.zigLo) / 2;
  const sign = Math.sign(dev - mid);
  if(sign !== 0 && sign !== s.stats.lastDevSign){
    s.stats.zigChanges++;
    s.stats.lastDevSign = sign;
  }
  s.stats.zigHi = Math.max(dev, s.stats.zigHi * 0.98);
  s.stats.zigLo = Math.min(dev, s.stats.zigLo * 0.98);
  s.stats.zigAmp = s.stats.zigHi - s.stats.zigLo;
  s.stats.maxDev = Math.max(s.stats.maxDev, Math.abs(dev));

  /* Дуга вне металла — обрыв. Уход от стыка проверяется в arcTick с лагом. */
  if(!s.overMetal){
    extinguishArc(s, "lost");
  }
}

/* ---------- Физика дуги: раз в кадр, по времени ---------- */
function arcTick(s, speedPx, dt){
  if(!s.arcOn || !s.arcPos) return;

  /* Дуга вне металла — обрыв */
  if(!s.overMetal){
    extinguishArc(s, "lost");
    return;
  }

  /* Звук дуги едет за жалом и током: панорама + яркость голоса */
  arcUpdate(s.arcPos.x, s.arcPos.y, s.current);

  /* Увод дуги от активного шва: лаг 0.9 сек на возврат, потом обрыв.
     Для горизонтального шва дополнительно следим, чтобы дуга не ушла за концы лаги */
  const sm = activeSeam(s);
  let offSeam = seamDevAbs(s) > 55;
  if(!offSeam && sm.type === "h"){
    offSeam = s.arcPos.x < sm.x0 - 12 || s.arcPos.x > sm.x1 + 12;
  }
  if(offSeam){
    s.lostT += dt;
    if(s.lostT > 0.9){
      extinguishArc(s, "lost");
      return;
    }
    if(s.time - (s.lastLostWarnT || 0) > 2.5){
      s.lastLostWarnT = s.time;
      sayMihalych("Дуга убегает от стыка! Веди по жёлтой пунктирной линии.", "annoyed", 2);
    }
  }else{
    s.lostT = 0;
  }

  const H = heatInput(s);
  const mmaSpec = s.machineId === "mma" ? (MMA_SPEC[s.consumable] || MMA_SPEC["3.0"]) : null;
  const specMin = s.machineId === "mig"
    ? (MIG_SPEC[s.consumable] || MIG_SPEC["0.8"]).curMin
    : (mmaSpec ? mmaSpec.min : 0);

  /* Расход стержня (ММА): при 90А ~20 сек дуги, при 200А ~9 сек */
  if(s.machineId === "mma"){
    s.rodUsed += 0.055 * dt * (s.current / 100);
    if(!s.warnedRodHalf && s.rodUsed > 0.5){
      s.warnedRodHalf = true;
      toast("Электрод проседает — кончается! Держи новый наготове.");
    }
    if(s.rodUsed >= 1){
      s.rodUsed = 1;
      burnElectrode(s);
      return;
    }
  }

  /* Статистика скорости ведения */
  if(speedPx > 90) s.stats.fastTime += dt;
  else if(speedPx < 14) s.stats.slowTime += dt;

  /* Физика сварочной ванны. На ВЕРТИКАЛЬНОМ шве гравитация тянет расплав вниз:
     при быстрой ведёжке ванна раскаляется и металл течёт (провис, наплыв-«свеча»).
     Выдержка (дуга стоит) — тепло уходит в основной металл, ванна схватывается;
     дуга погашена — остывает быстро. Отсюда техника «подержал–остыл–подержал».
     На ГОРИЗОНТАЛЬНОМ шве ванну держит полка нижнего края — выдержки не нужны. */
  const smP = activeSeam(s);
  if(smP.type === "v"){
    if(speedPx > 25){
      s.puddleHeat = Math.min(1, s.puddleHeat + dt * (0.3 + H / 460));
      s.dwellT = 0;
      s.dwellCounted = false;
    }else{
      s.dwellT += dt;
      s.puddleHeat = Math.max(0, s.puddleHeat - dt * 0.3);
      if(s.dwellT > 0.8 && !s.dwellCounted && s.puddleHeat < 0.45){
        s.dwellCounted = true;
        s.goodDwells++;
        if(s.goodDwells === 1){
          sayMihalych("Вот это техника: подержал, остудил, пошёл дальше. Шов ложится чешуёй, а не свечкой.", "happy", 4);
        }
      }
    }
  }else{
    s.dwellT = 0;
    s.dwellCounted = false;
    s.puddleHeat = Math.max(0, s.puddleHeat - dt * 0.5);
  }

  /* Реакции Михалыча на стиль ведения */
  if(speedPx > 90 && Math.random() < dt * 0.6) sayMihalych(pickLine(MIHALICH.fast), "annoyed", 3);
  else if(speedPx < 14 && s.time - s.lastArcLostAt > 2 && Math.random() < dt * 0.5) sayMihalych(pickLine(MIHALICH.slow), "annoyed", 3);

  /* Перегрев при стойке на месте: металл плавится и прожигает.
     Сила тока влияет НЕПРЕРЫВНО, а не ступенькой «ниже/выше порога»:
       — слабый ток почти не жжёт (0.06/с — парковка ~17 сек до дыры),
       — ток у порога по металлу ~0.3/с (~3-4 сек стойки),
       — перебор на тонком профиле жжёт быстро (1.5мм@200А → ~1.4/с, дыра за секунду).
     Порог «лишнего тепла»: 1.5мм→70, 3мм→115, 4мм→145 А.
     На заборе (вертикальный шов тонкого профиля) прожог открывается либо
     перегретой ванной (быстро вёл — не остыла: техника «подержал–остыл»),
     либо когда ток явно перебран относительно толщины — тогда жжёт и без горячей ванны. */
  const baseT = s.thickness * 30 + 25;
  const overHeat = H - baseT;
  const fenceGate = s.mission && s.mission.fence && smP.type === "v"
    ? (s.puddleHeat > 0.5 || overHeat > baseT * 0.45)
    : true;
  if(speedPx < 40 && fenceGate){
    const excess = Math.max(0, overHeat);                                    // лишнее тепло, А
    const coldF = Math.max(0, Math.min(1, (H - baseT * 0.42) / (baseT * 0.58))); // 0..1 — доля тока от порога
    s.overheatT += dt * Math.max(0.06, 0.16 + excess / 130 + coldF * 0.22);
  }else{
    s.overheatT = Math.max(0, s.overheatT - dt * 0.7);
  }
  if(s.overheatT > 1.15){
    makeBurnthrough(s);
    s.overheatT = 0;
    return;
  }

  /* Залипание при ведении на малом токе (ММА): слабый ток не плавит стержень,
     и при долгой стойке на месте электрод примерзает к ванне (у физики «холодной» липучки
     при розжиге свой путь в updatePrepPhase). Движение и ток от opt и выше — не примерзает;
     индикатор стержня (rodHeat) показывает накопленное примерзание. */
  if(s.machineId === "mma" && mmaSpec){
    if(speedPx < 12 && s.current < mmaSpec.opt){
      s.freezeT += dt * (0.22 + (mmaSpec.opt - s.current) / Math.max(1, mmaSpec.opt - mmaSpec.min) * 0.6);
      if(s.freezeT > 1.4){ stickElectrode(s); s.freezeT = 0; }
    }else{
      s.freezeT = Math.max(0, s.freezeT - dt * (speedPx >= 20 || s.current >= mmaSpec.opt ? 1.1 : 0.25));
    }
    if(s.arcOn) s.rodHeat = Math.min(1, s.freezeT / 1.4);
  }

  /* Блямба: долгая стойка на месте (свыше 1.1 с) при среднем/высоком токе —
     металл наплывает горбом. Короткая выдержка по остывшей ванне — техника, не наплыв */
  if(speedPx < 12 && H > specMin * 0.9 && s.dwellT > 1.1){
    s.blobT += dt;
    if(s.blobT > 0.6){
      addDeposit(s, s.arcPos.x, s.arcPos.y, 13 + Math.random() * 6, "blob", { dev: Math.abs(s.arcPos.x - SEAM_X), speed: speedPx, H });
      s.blobT = 0;
    }
  }else{
    s.blobT = Math.max(0, s.blobT - dt * 0.5);
  }

  /* Непровар: слишком быстрое ведение — металл ложится прерывисто */
  if(speedPx > 95){
    s.skipT += dt;
    if(s.skipT < 0.06) return;   // пропускаем такт наплавления
    s.skipT = 0;
  }

  /* Само наплавление: через каждые ~3px пути, чтобы не плодить точки.
     Каждое звено помнит направление ведения, боковое качание руки и длину
     пути — по ним шов рисует чешуйки и ширину валика под характер движения. */
  const last = s.deposits.length ? s.deposits[s.deposits.length - 1] : null;
  const movedFar = !last || Math.hypot(s.arcPos.x - last.x, s.arcPos.y - last.y) > 3;
  const meta = { dev: Math.abs(s.arcPos.x - SEAM_X), speed: speedPx, H };
  if(movedFar){
    const dx = last ? s.arcPos.x - last.x : 0;
    const dy = last ? s.arcPos.y - last.y : 0;
    const dist = Math.hypot(dx, dy) || 0.001;
    const vx = dx / Math.max(dt, 0.001);
    s.oscSm = (s.oscSm || 0) * 0.82 + Math.abs(vx) * 0.18;   // сглаженное качание руки
    if(Math.abs(dx) > 0.4) s.oscSign = dx > 0 ? 1 : -1;      // знак шага — зигзаг чешуек
    s.pl = (s.pl || 0) + dist;
    meta.ang = last ? Math.atan2(dy, dx) : Math.PI / 2;
    meta.osc = s.oscSm;
    meta.oscSign = s.oscSign;
    meta.pl = s.pl;
    addDeposit(s, s.arcPos.x, s.arcPos.y, depositR(s, H, speedPx), "normal", meta);
  }else if(speedPx < 8 && s.time - (s.lastIdleDepT || 0) > 0.07){
    /* Стоим на месте: металл копится (перегрев-визуал), но не каждый кадр */
    s.lastIdleDepT = s.time;
    s.oscSm = (s.oscSm || 0) * 0.85;
    meta.ang = last ? last.ang : Math.PI / 2;
    meta.osc = s.oscSm;
    meta.oscSign = s.oscSign;
    meta.pl = s.pl || 0;
    addDeposit(s, s.arcPos.x, s.arcPos.y, depositR(s, H, speedPx), "normal", meta);
  }

  /* Статистика покрытия и точности — отклонение от АКТИВНОГО шва */
  if(speedPx > 4){
    const dev = seamDevAbs(s);
    s.stats.samples.push({ y: s.arcPos.y, dev, speed: speedPx });
    if(s.stats.samples.length > 3000) s.stats.samples.shift();
  }
}

function heatInput(s){
  if(s.machineId === "mig"){
    /* MIG: тепло = ток × подача (нормируем к диапазону) */
    return s.current * (0.55 + s.feed / 14);
  }
  return s.current;
}

function addDeposit(s, x, y, r, kind, meta){
  if(s.deposits.length > 1600) return;   // оптимизация
  const m = meta || {};
  const sm = activeSeam(s);

  /* Провис вертикального шва: на тонком профиле забора, если ванна перегрета
     (вели без выдержек), расплав тянет гравитация вниз — валик провисает и капает.
     На толстостенных пластинах сплошная ведёжка — норма, провиса нет */
  let sag = 0;
  if(sm.type === "v" && kind === "normal" && s.mission && s.mission.fence){
    const over = s.puddleHeat - 0.55;
    if(over > 0){
      sag = Math.min(1, over * 2.2 + ((m.speed || 0) < 25 ? 0.25 : 0));
    }
  }

  const d = {
    x, y, r, kind, heat: 1, seam: s.seamIdx, sag,
    dev: m.dev || 0, speed: m.speed || 0, H: m.H || 0,
    ang: m.ang != null ? m.ang : Math.PI / 2,   // направление ведения в этой точке
    osc: m.osc || 0,                             // сглаженное качание руки (px/s)
    oscSign: m.oscSign || 1,                    // знак бокового шага — зигзаг чешуек
    pl: m.pl || 0                               // путь дуги до этой точки
  };
  s.deposits.push(d);

  /* Потёк металл — капля с провисшего валика + счётчик дефекта */
  if(sag > 0.45){
    s.stats.sags++;
    if(Math.random() < 0.3){
      s.drips.push({ x: x + (Math.random() - 0.5) * 6, y: y + r, vy: 12, life: 0.9, r: 2.5 + Math.random() * 2 });
    }
    if(s.stats.sags === 1){
      sayMihalych(pickLine(MIHALICH.sag), "annoyed", 4);
    }
  }

  /* Покрытие активного шва и переход к следующему шву */
  if(!s.seamBuckets.length) s.seamBuckets = s.seams.map(() => new Set());
  const coord = sm.type === "v" ? y : x;
  s.seamBuckets[s.seamIdx].add(Math.round(coord / 6));
  const span = Math.ceil(seamSpanLen(sm) / 6);
  const frac = Math.min(1, s.seamBuckets[s.seamIdx].size / (span * 0.85));
  if(frac >= 1){
    if(s.seamIdx < s.seams.length - 1){
      advanceSeam(s);
    }else if(!s.finalSeamDone){
      s.finalSeamDone = true;
      toast("Шов закрыт полностью! Можно завершать сварку.");
      sayMihalych("Всё по швам. Отбивай шлак и веди щёткой — забор соседский, не проколи.", "neutral", 5);
    }
  }
}

/* Переход к следующему шву плана (вертикальный → горизонтальный по лаге) */
function advanceSeam(s){
  s.seamIdx++;
  s.strapT = 0;
  /* Окно «елочки» сбрасываем: шкала отклонений у следующего шва своя */
  s.stats.zigHi = null;
  s.stats.zigLo = null;
  s.stats.lastDevSign = 0;
  const sm = activeSeam(s);
  if(sm.type === "h"){
    toast("Вертикальный шов закрыт! Переходим к стыку лаги поперёк столбов.");
    sayMihalych("Стык держит. Теперь лага: горизонтальный шов — веди ровно и равномерно, здесь гравитация сама держит ванну, выдержки не нужны.", "neutral", 6);
    setPhaseHint("Горизонтальный шов по стыку лаги: веди ровно и равномерно — ванну держит полка, выдержки не нужны.");
  }else{
    toast("Новый шов по плану!");
  }
}

/* Ширина валика: зависит от тока (больше тепла — шире) и скорости ведения
   (быстрее — уже и тоньше). Разброс ~4× — шов реально выглядит по-разному. */
function depositR(s, H, speedPx){
  const baseR = s.machineId === "mig" ? 6.5 : 7.5;
  const heatF = 0.55 + H / 240;                                  // 90А→0.93, 150А→1.18, 200А→1.38
  const speedF = Math.max(0.72, Math.min(1.3, 1.3 - speedPx / 220)); // быстро→у́же, медленно→шире
  return Math.max(3.5, baseR * heatF * speedF * (1 - s.rodUsed * 0.2));
}

function makeBurnthrough(s){
  if(s.holes.length >= 6) return;
  s.holes.push({ x: s.arcPos.x, y: s.arcPos.y, r: 9 + Math.random() * 7, hot: 1 });
  s.stats.burnthroughs++;
  playBurnthrough(s.arcPos.x, s.arcPos.y);
  toast("ПРОЖОГ! Металл прогорел насквозь!");
  sayMihalych(pickLine(MIHALICH.burnthrough), "angry", 4);
}

/* ============================================================
   ФАЗА ЗАЧИСТКИ
   ============================================================ */
function finishWelding(s){
  extinguishArc(s, "manual");
  brushStop();
  /* Снимаем маску только если она ещё опущена: игрок мог поднять её
     вручную до завершения — повторный подъём не нужен */
  if(s.maskDown){
    s.maskDown = false;
    $("btn-mask").textContent = "🥽 Опустить маску";
    updateMaskOverlay(false);   /* фон сбрасывается в alpha 0 */
    animateMaskUp();            /* маска взлетает, темнота плавно следует за ней */
  }
  s.phase = "clean";
  setPhaseUI("clean");
  applyToolUI("hammer");

  /* Генерируем шлак по факту положенного шва */
  generateSlag(s);
  computeCoverage(s);
  updateCleanStats(s);

  sayMihalych("Шов остыл. Теперь постобработка: молоток отбьёт шлак, щётка поведёт до блеска.", "neutral", 6);
  toast("Маска поднята. Стол переведён в режим зачистки.");
}

/* Остывание валика (heat 1→0 за 2 с), при котором по шву встаёт корка шлака */
const SLAG_HEAT = 0.3;

/* Кусок шлака на остывшем валике. Прореживание ~7 px вдоль шва: гуще не кладём —
     соседний кусок уже накрывает. |coord-last| — чтобы работало и при ведении
     сверху вниз, и снизу вверх (координата убывает). delay — задержка до проявление */
function spawnSeamSlag(s, d, delay){
  if(!s.slagLast) s.slagLast = s.seams.map(() => -99);
  const si = (d.seam != null) ? d.seam : s.seamIdx;
  const sm = s.seams[si];
  const axis = (sm && sm.type === "h") ? "x" : "y";
  const coord = d[axis];
  if(Math.abs(coord - s.slagLast[si]) <= 7) return;
  s.slagLast[si] = coord;
  s.slagChunks.push({
    x: d.x + (Math.random() * 10 - 5),
    y: d.y + (Math.random() * 6 - 3),
    r: 7 + Math.random() * 5,
    alive: true,
    age: -(delay || 0)
  });
}

function generateSlag(s){
  /* Корка шлака встаёт сама — по мере остывания валиков (см. охлаждение депозитов
     в updateWeld): шлак появляется в процессе сварки, а не после её завершения.
     Здесь добираем только горячие концы шва, которые не успели остыть:
     с короткой задержкой, чтобы не проступали одним кадром */
  let n = 0;
  for(const d of s.deposits){
    if(!d.slagged){
      d.slagged = true;
      spawnSeamSlag(s, d, n++ * 0.02 + Math.random() * 0.08);
    }
  }
  /* Шлак и на прожожных краях — они тоже остывают с коркой */
  for(const h of s.holes){
    if(!h.slagged){
      h.slagged = true;
      s.slagChunks.push({ x: h.x, y: h.y, r: h.r * 0.8, alive: true, age: -(0.1 + Math.random() * 0.2) });
    }
  }
}

function computeCoverage(s){
  /* Покрытие = доля длины каждого шва (бакеты по оси шва), покрытая валиком.
     Итог — среднее по всем швам плана: незакрытый шов миссии 2 тянет оценку вниз */
  if(!s.seamBuckets.length) s.seamBuckets = s.seams.map(() => new Set());
  let sum = 0;
  s.seams.forEach((sm, i) => {
    const span = Math.ceil(seamSpanLen(sm) / 6);
    sum += Math.min(1, s.seamBuckets[i].size / (span * 0.85));
  });
  s.stats.coverage = sum / s.seams.length;
}

/* ---------- Молоток: отбить шлак ---------- */
function hammerStrike(s){
  if(s.phase !== "clean") return;
  /* Анимация удара: замах–удар–возврат, плюс точка для облачка пыли */
  s.swingT = 0.26;
  s.hammerHit = { x: s.mx, y: s.my, t: 0 };
  let hit = false;
  for(const c of s.slagChunks){
    if(!c.alive) continue;
    if(Math.hypot(c.x - s.mx, c.y - s.my) < c.r + 16){
      c.alive = false;
      if(!hit) playHammerHit(c.x, c.y, true);   // лязг один на удар, даже по нескольким кускам
      hit = true;
      spawnShards(s, c.x, c.y);
    }
  }
  if(!hit){
    playHammerHit(s.mx, s.my, false);           // промах по чистому металлу
  }
  updateCleanStats(s);
  if(hit && Math.random() < 0.25) sayMihalych(pickLine(MIHALICH.cleanHammer), "neutral", 3);
}

function spawnShards(s, x, y){
  for(let i = 0; i < 7; i++){
    s.shards.push({
      x, y,
      vx: (Math.random() - 0.5) * 220,
      vy: -Math.random() * 160 - 40,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 8,
      life: 0.9 + Math.random() * 0.5,
      size: 2 + Math.random() * 3
    });
  }
}

/* ---------- Щётка: полировка ---------- */
function brushMove(s, dx, dy){
  if(s.phase !== "clean") return;
  const speed = Math.hypot(dx, dy);
  if(speed < 1) return;
  /* Щетина отклоняется от скорости протяжки */
  s.brushBend = Math.min(1, speed / 24);
  /* Скраб щётки: громкость и яркость — от скорости протяжки */
  brushScrub(speed, s.mx, s.my);
  /* Полируем сегменты стыка в радиусе щётки, где нет шлака */
  const brushR = 26;
  let polishedAny = false;
  for(let y = PLATE_T; y <= PLATE_B; y += 4){
    if(Math.abs(y - s.my) > brushR) continue;
    const nearSlag = s.slagChunks.some(c => c.alive && Math.abs(c.y - y) < 10);
    if(nearSlag) continue;
    const key = Math.round(y / 4);
    const cur = s.polishMap.get(key) || 0;
    if(cur < 1){
      s.polishMap.set(key, Math.min(1, cur + 0.06));
      polishedAny = true;
    }
  }
  if(polishedAny){
    if(s.glowPolish.length < 40 && Math.random() < 0.4){
      s.glowPolish.push({ x: s.mx, y: s.my, life: 0.5 });
    }
  }
  updateCleanStats(s);
  if(polishedAny && Math.random() < 0.12) sayMihalych(pickLine(MIHALICH.cleanBrush), "neutral", 3);
}

function updateCleanStats(s){
  const total = s.slagChunks.length || 1;
  const dead = s.slagChunks.filter(c => !c.alive).length;
  s.cleanedFrac = dead / total;
  let sum = 0, n = 0;
  for(let y = PLATE_T; y <= PLATE_B; y += 4){
    const nearSlag = s.slagChunks.some(c => c.alive && Math.abs(c.y - y) < 10);
    if(nearSlag) continue;
    sum += s.polishMap.get(Math.round(y / 4)) || 0;
    n++;
  }
  s.polishedFrac = n ? sum / n : 0;
}

/* ============================================================
   СДАЧА РАБОТЫ — итоговая оценка
   ============================================================ */
function handInWork(s){
  if(s.finished) return;
  s.finished = true;
  s.phase = "done";
  setPhaseUI("done");
  updateMaskOverlay(true);

  const q = computeQuality(s);
  const verdict = verdictFor(q, s);

  /* Начисление награды и прогресса */
  let payout = 0;
  if(!s.rewardPaid){
    s.rewardPaid = true;
    payout = Math.max(50, Math.round(s.mission.reward * (0.3 + 0.7 * q / 100)));
    save.balance += payout;
    if(q >= 60 && !save.missionsDone.includes(s.mission.id)){
      save.missionsDone.push(s.mission.id);
    }
    /* Лучший результат по миссии — для бейджей прогресса на экране заданий */
    if(!save.missionBest) save.missionBest = {};
    const bid = s.mission.id;
    if(!(bid in save.missionBest) || q > save.missionBest[bid]) save.missionBest[bid] = q;
    persist();
    playBuy();
    toast("Начислено " + payout.toLocaleString("ru-RU") + " ₽. Баланс обновлён.");
  }

  playVerdict(q >= 60, 0.25);     // вердикт звучит чуть позже монетки награды
  sayMihalych(verdict.line, verdict.mood, 10);
  $("wt-phase-hint").textContent = "Вердикт Михалыча: " + verdict.title + " — качество " + q + "%";
  showResultModal(s, q, verdict, payout);
}

/* ---------- Расчёт качества ---------- */
function computeQuality(s){
  let q = 0;

  /* 1. Покрытие шва (до 30) */
  q += Math.round(s.stats.coverage * 30);

  /* 2. Точность по стыку (до 25) */
  if(s.stats.samples.length > 8){
    let devSum = 0;
    for(const sm of s.stats.samples) devSum += sm.dev;
    const avgDev = devSum / s.stats.samples.length;
    q += Math.round(Math.max(0, 25 - avgDev * 1.6));
  }else{
    q += 4; // почти не варил
  }

  /* 3. «Елочка» — размах колебаний от шва (до 20) */
  const amp = s.stats.zigAmp;
  const changes = s.stats.zigChanges;
  let zig = 0;
  if(amp >= 3 && amp <= 30){
    zig = 12;
    if(changes > 14) zig += 8;
    else if(changes > 6) zig += 4;
  }else if(amp < 3){
    zig = 3; // прямой шов — скучно и непровар
  }else{
    zig = 6; // размашистая ерунда
  }
  q += Math.round(zig);

  /* 4. Дефекты (до 15) */
  let defects = 15;
  defects -= s.holes.length * 6;                 // прожож
  const blobs = s.deposits.filter(d => d.kind === "blob").length;
  defects -= Math.min(6, blobs * 2);             // блямбы
  defects -= Math.min(6, (s.stats.sags || 0) * 2); // провисы вертикального шва
  if(s.stats.fastTime > 3) defects -= 4;         // непровар от спешки
  defects -= (s.stats.noMaskHits || 0) * 8;      // ослепления без маски — серьёзно
  q += Math.max(0, defects);

  /* 5. Зачистка (до 10) */
  q += Math.round((s.cleanedFrac * 0.5 + s.polishedFrac * 0.5) * 10);

  q = Math.max(0, Math.min(100, q));
  s._lastQ = q;
  return q;
}

function verdictFor(q, s){
  if(q >= 85) return { title: "Отлично", mood: "happy", line: pickLine(MIHALICH.doneGood) };
  if(q >= 60) return { title: "Зачёт", mood: "neutral", line: pickLine(MIHALICH.doneMid) };
  return { title: "Переделывать", mood: "angry", line: pickLine(MIHALICH.doneBad) };
}

/* ---------- Модалка результата ---------- */
function showResultModal(s, q, verdict, payout){
  const old = $("weld-result-modal");
  if(old) old.remove();
  const modal = document.createElement("div");
  modal.id = "weld-result-modal";
  modal.className = "weld-result active";
  modal.innerHTML =
    '<div class="weld-result-box card">' +
      '<div class="wr-title">📋 Вердикт Михалыча</div>' +
      '<div class="wr-face">' + MENTOR_SVG + '</div>' +
      '<div class="wr-verdict ' + (q >= 60 ? "good" : "bad") + '">' + verdict.title + ' — ' + q + '%</div>' +
      '<div class="wr-bar"><div class="wr-fill" style="width:' + q + '%"></div></div>' +
      '<div class="wr-line">«' + verdict.line + '»</div>' +
      '<div class="wr-stats">' +
        statRow("Покрытие шва", Math.round(s.stats.coverage * 100) + "%") +
        statRow("Прожогов", String(s.holes.length)) +
        statRow("Провисов шва", String(s.stats.sags || 0)) +
        statRow("Блямб", String(s.deposits.filter(d => d.kind === "blob").length)) +
        statRow("Ослеплений без маски", String(s.stats.noMaskHits || 0)) +
        statRow("Шлак отбит", Math.round(s.cleanedFrac * 100) + "%") +
        statRow("Полировка", Math.round(s.polishedFrac * 100) + "%") +
      '</div>' +
      '<div class="wr-reward">💰 Начислено: <b>' + payout.toLocaleString("ru-RU") + ' ₽</b></div>' +
      '<div class="wr-buttons">' +
        '<button class="btn secondary" id="wr-menu">В меню</button>' +
        '<button class="btn" id="wr-again">Ещё смена</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(modal);
  $("wr-menu").onclick = () => { playClick(); modal.remove(); teardownWeldSession(); showScreen("menu"); };
  $("wr-again").onclick = () => {
    playClick();
    modal.remove();
    teardownWeldSession();
    if(prepMission){ renderTable(); showScreen("table"); }
    else showScreen("missions");
  };
}

function statRow(label, val){
  return '<div class="wr-stat"><span>' + label + '</span><b>' + val + '</b></div>';
}

/* ============================================================
   МИХАЛЫЧ — мини-панель наставника
   ============================================================ */
function sayMihalych(line, mood, secs){
  const s = weldSession; if(!s) return;
  s.mentorTimer = secs || 4;
  const el = $("wt-mentor-line");
  if(el) el.textContent = "«" + line + "»";
  const m = $("wt-mentor-mood");
  if(m){
    const faces = { neutral: "наблюдает", happy: "довольен", angry: "негодует", amused: "усмехается" };
    m.textContent = faces[mood] || "наблюдает";
    m.className = "mentor-mood mood-" + (mood || "neutral");
  }
}

function pickLine(arr){ return arr[Math.floor(Math.random() * arr.length)]; }

/* ============================================================
   БЕЗ МАСКИ: вспышка, штраф, ругань
   ============================================================ */
function flashNoMask(s){
  s.flashT = 1;
  s.blindT = 3.5;                    // ослепление: 3.5 сек без дуги и с размытием
  s.blindEndsAt = performance.now() + 3500;  // по реальному времени: блюр жрёт кадры, dt-декад замедляется
  s.stats.noMaskHits++;
  /* «Зайчики» — цветные пятна перед глазами, дрейфуют */
  s.blindSpots = [];
  for(let i = 0; i < 16; i++){
    s.blindSpots.push({
      x: Math.random() * WCW, y: Math.random() * WCH,
      r: 8 + Math.random() * 22,
      hue: [120, 275, 210, 45][i % 4],
      ph: Math.random() * Math.PI * 2,
      sp: 0.4 + Math.random() * 0.8
    });
  }
  playFlashZap();
  save.balance = Math.max(0, save.balance - 100);
  persist();
  renderBalances();
  toast("Зайчиков наловился! Ослеп на 3 секунды, штраф 100 ₽. Маску вниз!");
  sayMihalych(pickLine(MIHALICH.noMask), "angry", 5);
}

/* ============================================================
   ЭЛЕКТРОД: индикатор состояния
   ============================================================ */
function updateElectrodeUI(){
  const s = weldSession; if(!s) return;
  const st = $("wt-el-state");
  const heat = $("wt-el-heat");
  const btnNew = $("btn-new-electrode");
  if(s.machineId === "mig"){
    st.textContent = "проволока " + (s.consumable || "—") + " мм";
    st.className = "";
    heat.style.width = Math.round((1 - s.rodUsed) * 100) + "%";
    if(btnNew) btnNew.style.display = "none";
    return;
  }
  if(s.rodBurned){
    st.textContent = "СГОРЕЛ 🔥";
    st.className = "el-burned";
    heat.style.width = "0%";
    if(btnNew) btnNew.style.display = "";
  }else if(s.stuck){
    st.textContent = "ПРИЛИП!";
    st.className = "el-stuck";
    heat.style.width = Math.round(s.rodHeat * 100) + "%";
    if(btnNew) btnNew.style.display = "none";
  }else{
    const left = Math.max(0, Math.round((1 - s.rodUsed) * 100));
    st.textContent = "целый (" + left + "%)" + (left <= 50 ? " ⚠" : "");
    st.className = "";
    heat.style.width = left + "%";
    if(btnNew) btnNew.style.display = "";
  }
}

/* ============================================================
   ИГРОВОЙ ЦИКЛ
   ============================================================ */
function weldLoop(now){
  const s = weldSession;
  if(!s || !s.running) return;
  const dt = Math.min(0.05, (now - s.lastFrame) / 1000);
  s.lastFrame = now;
  s.time += dt;

  updateWeld(s, dt);
  updateMaskGaze(s, dt);         // маска доворачивается к электроду
  drawScene(s);
  drawPanelMachine(s.mctx, s);   // аппарат РЕЗАНТА 2000 в «Пульт сварщика»
  requestAnimationFrame(weldLoop);
}

function updateWeld(s, dt){
  if(s.phase === "prep"){
    updatePrepPhase(s, dt);
  }else if(s.phase === "clean"){
    s.cleanT += dt;               /* таймер появления инструмента — только в зачистке */
    updateCleanPhase(s, dt);
  }

  /* Возраст шлака идёт во всех фазах: корка встаёт ещё в процессе сварки (prep),
     а при быстрой сдаче не застывает полупрозрачной */
  for(const c of s.slagChunks) c.age += dt;

  /* Частицы */
  updateParticles(s, dt);

  /* Белая вспышка без маски */
  if(s.flashT > 0){
    s.flashT -= dt * 2.2;
    $("wt-flash").style.opacity = Math.max(0, s.flashT).toFixed(2);
  }

  /* Ослепление: размытие + высветление экрана, постепенно проходит */
  const cvEl = $("wt-canvas");
  if(s.blindT > 0){
    s.blindT = Math.max(0, (s.blindEndsAt - performance.now()) / 1000);
    const b = Math.min(5, s.blindT * 1.5);
    const w = Math.max(0, s.blindT - 2.6) * 0.9;
    cvEl.style.filter = "blur(" + b.toFixed(1) + "px) brightness(" + (1 + w).toFixed(2) + ")";
    if(s.blindT <= 0) cvEl.style.filter = "";
  }

  /* Прожоги медленно остывают: свечение тускнеет; на кромках тоже встаёт корка шлака */
  for(const h of s.holes){
    if(h.hot > 0){
      h.hot = Math.max(0, h.hot - dt * 0.22);
      if(!h.slagged && h.hot <= SLAG_HEAT){
        h.slagged = true;
        s.slagChunks.push({ x: h.x, y: h.y, r: h.r * 0.8, alive: true, age: 0 });
      }
    }
  }

  /* Наставник: затухание реплик и idle-подбадривания */
  if(s.mentorTimer > 0){
    s.mentorTimer -= dt;
    if(s.mentorTimer <= 0 && s.phase !== "done"){
      const el = $("wt-mentor-line");
      if(el) el.textContent = "…";
    }
  }
  if(s.phase === "prep" && !s.arcOn && !s.stuck){
    s.idleLineT += dt;
    if(s.idleLineT > 14){
      s.idleLineT = 0;
      sayMihalych(pickLine(MIHALICH.idle), "neutral", 4);
    }
  }

  /* Периодическая статистика в статус-баре */
  if(Math.floor(s.time * 4) !== Math.floor((s.time - dt) * 4)){
    refreshStatChips(s);
  }
}

function updatePrepPhase(s, dt){
  /* Скорость курсора по окну ~100 мс: сглаживает пропуски событий мыши,
     чтобы дроп поллинга не считался «стойкой на месте» (ложные блямбы/прожоги) */
  s.speedAccum += s.moveDist;
  s.speedWinT += dt;
  let speedPx;
  if(s.speedWinT >= 0.1){
    speedPx = s.speedAccum / s.speedWinT;
    s.speedAccum = 0;
    s.speedWinT = 0;
    s.lastSpeedWin = speedPx;
  }else{
    speedPx = s.lastSpeedWin || 0;
  }
  s.moveDist = 0;

  /* Залипание: отсчёт 2.5 секунды до сгорания электрода */
  if(s.stuck){
    s.stuckT += dt;
    s.rodHeat = Math.min(1, 0.35 + s.stuckT / 2.5);
    $("wt-el-heat").style.width = Math.round(s.rodHeat * 100) + "%";
    if(s.stuckT >= 2.5){
      burnElectrode(s);
      return;
    }
  }

  /* ММА: курсор стоит на месте при слабом токе → залипание.
     Теперь это непрерывная функция тока, а не бинарный гейт «ниже минимума»:
     у верхней границы рабочего диапазона (opt) из холодного старта не липнет вовсе,
     у нижней (min) — липнет через ~1.6 сек стойки, на совсем слабом токе — почти сразу. */
  if(s.machineId === "mma" && s.mouseDown && !s.arcOn && !s.stuck && !s.rodBurned && s.overMetal){
    s.holdT += dt;
    const spec = MMA_SPEC[s.consumable] || MMA_SPEC["3.0"];
    if(s.current < spec.opt){
      const span = Math.max(1, spec.opt - spec.min * 0.5);
      const coldF = Math.max(0, Math.min(1, (spec.opt - s.current) / span));
      const stickTime = 0.35 + (1 - coldF) * 2.6;   // 0.35с на совсем слабом → ~2.95с у opt
      if(s.holdT > stickTime) stickElectrode(s);
    }
  }else{
    s.holdT = 0;
  }

  /* Физика дуги: движение мыши уже учло moveDist, добавляем idle-нагрев */
  if(s.arcOn){
    s.strikeT += dt;
    arcTick(s, speedPx, dt);
    /* Искры от дуги */
    if(Math.random() < 0.85) spawnArcSparks(s);
    if(Math.random() < 0.3 && s.arcPos) spawnSmoke(s, s.arcPos.x, s.arcPos.y - 10);
  }

  /* Непрерывная сварка → жар (дешёвые спецовка/рукавицы) */
  const cheapGear = (s.suitId === "old" || s.glovesId === "normal");
  if(s.arcOn){
    s.contWeldT += dt;
    if(cheapGear && s.contWeldT > 5){
      s.heat = Math.min(1, s.heat + dt * 0.25);
      s.shake = Math.min(3, s.shake + dt * 2);
      if(s.heat > 0.5 && Math.random() < dt * 0.5){
        sayMihalych(pickLine(MIHALICH.heat), "annoyed", 3);
      }
    }
  }else{
    s.contWeldT = Math.max(0, s.contWeldT - dt * 1.5);
    s.heat = Math.max(0, s.heat - dt * 0.3);
    s.shake = Math.max(0, s.shake - dt * 2);
  }

  /* Красный винъет и дрожание стола */
  $("wt-heat-vig").style.opacity = (s.heat * 0.85).toFixed(2);
  const wrap = $("wt-canvas-wrap");
  if(s.shake > 0.1){
    wrap.style.transform = "translate(" + ((Math.random() - 0.5) * s.shake) + "px," + ((Math.random() - 0.5) * s.shake) + "px)";
  }else{
    wrap.style.transform = "";
  }

  /* Остывание депозитов; когда валик схватывается — по нему встаёт корка шлака.
     Как в реальности: шлак появляется в процессе сварки, а не после её завершения */
  for(const d of s.deposits){
    if(d.heat > 0){
      d.heat = Math.max(0, d.heat - dt * 0.5);
      if(!d.slagged && d.heat <= SLAG_HEAT){
        d.slagged = true;
        spawnSeamSlag(s, d, 0);
      }
    }
  }

  /* Ванна остывает, когда дуга погашена — «подержал–остыл–подержал» работает */
  if(!s.arcOn) s.puddleHeat = Math.max(0, s.puddleHeat - dt * 0.9);

  /* Потёки с провисшего шва: падают под гравитацией и застывают */
  for(const p of s.drips){
    p.vy += 300 * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  if(s.drips.length) s.drips = s.drips.filter(p => p.life > 0);

  /* Лага проявляется плавно; покрытие для HUD — живое, по бакетам швов */
  if(s.seamIdx >= 1) s.strapT += dt;
  computeCoverage(s);

  /* Индикатор электрода */
  if(s.stuck || s.arcOn) updateElectrodeUI();
}

function updateCleanPhase(s, dt){
  for(const sh of s.shards) sh.life -= dt;
  s.shards = s.shards.filter(sh => sh.life > 0);
  for(const g of s.glowPolish) g.life -= dt;
  s.glowPolish = s.glowPolish.filter(g => g.life > 0);
  /* Таймеры инструментов зачистки: удар молотка, пыль от него, изгиб щетины */
  if(s.swingT > 0) s.swingT = Math.max(0, s.swingT - dt);
  if(s.hammerHit){
    s.hammerHit.t += dt;
    if(s.hammerHit.t > 0.25) s.hammerHit = null;
  }
  if(s.brushBend > 0) s.brushBend = Math.max(0, s.brushBend - dt * 2.5);
}

function refreshStatChips(s){
  const cov = $("wt-stat-cov"), acc = $("wt-stat-acc"), holesEl = $("wt-stat-holes");
  if(!cov || !acc) return;
  if(holesEl) holesEl.textContent = String(s.holes.length);
  if(s.phase === "prep"){
    computeCoverage(s);
    cov.textContent = Math.round(s.stats.coverage * 100) + "%";
    if(s.stats.samples.length > 8){
      let devSum = 0;
      for(const sm of s.stats.samples) devSum += sm.dev;
      const avg = devSum / s.stats.samples.length;
      acc.textContent = avg < 6 ? "отлично" : avg < 12 ? "норм" : "криво";
    }else{
      acc.textContent = "—";
    }
  }else if(s.phase === "clean"){
    cov.textContent = Math.round(s.cleanedFrac * 100) + "%";
    acc.textContent = Math.round(s.polishedFrac * 100) + "%";
  }
}

/* ---------- Частицы ---------- */
function spawnArcSparks(s){
  if(!s.arcPos) return;
  const n = 2 + Math.floor(Math.random() * 3);
  for(let i = 0; i < n; i++){
    const a = Math.random() * Math.PI * 2;
    const sp = 90 + Math.random() * 240;
    s.sparks.push({
      x: s.arcPos.x, y: s.arcPos.y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 120,
      life: 0.35 + Math.random() * 0.5,
      size: 1 + Math.random() * 2
    });
  }
  if(s.sparks.length > 260) s.sparks.splice(0, s.sparks.length - 260);
}

function spawnSmoke(s, x, y){
  s.smoke.push({ x: x + (Math.random() - 0.5) * 8, y, r: 4 + Math.random() * 5, life: 1.6, vy: -22 - Math.random() * 14 });
  if(s.smoke.length > 40) s.smoke.shift();
}

function updateParticles(s, dt){
  for(const p of s.sparks){
    p.life -= dt;
    p.vy += 520 * dt;          // гравитация
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  s.sparks = s.sparks.filter(p => p.life > 0 && p.y < WCH + 20);

  for(const p of s.smoke){
    p.life -= dt;
    p.y += p.vy * dt;
    p.r += dt * 9;
  }
  s.smoke = s.smoke.filter(p => p.life > 0);

  for(const sh of s.shards){
    sh.vy += 640 * dt;
    sh.x += sh.vx * dt;
    sh.y += sh.vy * dt;
    sh.rot += sh.vr * dt;
  }
}

/* ============================================================
   ОТРИСОВКА СЦЕНЫ
   ============================================================ */
function drawScene(s){
  const ctx = s.ctx;
  if(!ctx) return;
  ctx.clearRect(0, 0, WCW, WCH);

  drawBackground(ctx, s);
  drawPlates(ctx, s);
  drawHoles(ctx, s);
  drawDeposits(ctx, s);
  drawSlag(ctx, s);
  drawPolishGlow(ctx, s);
  drawSmoke(ctx, s);
  drawOverheatGlow(ctx, s);
  updateWeldCable(ctx, s);
  if(s.arcOn && s.arcPos) drawArc(ctx, s);
  drawSparks(ctx, s);
  drawShards(ctx, s);
  drawToolCursor(ctx, s);
  drawBlindSpots(ctx, s);
}

/* «Зайчики» после сварки без маски — цветные пятна перед глазами */
function drawBlindSpots(ctx, s){
  if(s.blindT <= 0 || !s.blindSpots) return;
  const a = Math.min(0.55, (s.blindT / 3.5) * 0.6);
  for(const sp of s.blindSpots){
    const ox = Math.sin(s.time * sp.sp + sp.ph) * 14;
    const oy = Math.cos(s.time * sp.sp * 0.8 + sp.ph) * 10;
    ctx.beginPath();
    ctx.fillStyle = "hsla(" + sp.hue + ",80%,60%," + a.toFixed(2) + ")";
    ctx.arc(sp.x + ox, sp.y + oy, sp.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBackground(ctx, s){
  /* Стена цеха */
  const g = ctx.createLinearGradient(0, 0, 0, WCH);
  g.addColorStop(0, "#3E4660");
  g.addColorStop(1, "#2B3247");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, WCW, WCH);

  /* Кирпичная кладка */
  ctx.strokeStyle = "rgba(51,65,85,.5)";
  ctx.lineWidth = 2;
  for(let y = 30; y < PLATE_T; y += 26){
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WCW, y); ctx.stroke();
    const off = (y / 26) % 2 ? 40 : 0;
    for(let x = off; x < WCW; x += 80){
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 26); ctx.stroke();
    }
  }

  /* Верстак */
  ctx.fillStyle = "#57534E";
  ctx.fillRect(0, PLATE_B + 14, WCW, WCH - PLATE_B - 14);
  ctx.fillStyle = "#44403C";
  ctx.fillRect(0, PLATE_B + 14, WCW, 10);

  /* Подпорки под пластинами */
  ctx.fillStyle = "#334155";
  ctx.fillRect(PLATE_L + 30, PLATE_B, 26, 16);
  ctx.fillRect(PLATE_R - 56, PLATE_B, 26, 16);

  /* Настенный ввод кабеля: кабель держателя приходит отсюда —
     со стороны «Пульта сварщика», где стоит аппарат РЕЗАНТА 2000 */
  const gl = CABLE_GLAND;
  ctx.fillStyle = "#1E293B";
  ctx.strokeStyle = "#0F172A";
  ctx.lineWidth = 2;
  if(ctx.roundRect){
    ctx.beginPath(); ctx.roundRect(gl.x, gl.y, gl.w, gl.h, 4);
    ctx.fill(); ctx.stroke();
  }else{
    ctx.fillRect(gl.x, gl.y, gl.w, gl.h);
    ctx.strokeRect(gl.x, gl.y, gl.w, gl.h);
  }
  ctx.fillStyle = "#475569";
  ctx.beginPath(); ctx.arc(gl.x + gl.w / 2, gl.y + 6, 2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(gl.x + gl.w / 2, gl.y + gl.h - 6, 2, 0, Math.PI * 2); ctx.fill();
}

/* ============================================================
   АППАРАТ «РЕЗАНТА 2000» — живёт в «Пульт сварщика».
   Рисуется на своём канвасе (PMCW × PMCH) внутри левой панели.
   Ручка тока крутится мышкой (тянуть по дуге) или колесом.
   ============================================================ */
function drawPanelMachine(ctx, s){
  if(!ctx) return;
  const m = MACHINE;
  const cur = s ? s.current : 90;
  const tNorm = (cur - CUR_MIN) / (CUR_MAX - CUR_MIN);
  const hover = !!(s && !s.knobDrag && s.mHover);

  ctx.save();
  ctx.clearRect(0, 0, PMCW, PMCH);

  /* Фон — «ниша» аппарата на пульте */
  const bgGrad = ctx.createLinearGradient(0, 0, 0, PMCH);
  bgGrad.addColorStop(0, "#EEF2F8");
  bgGrad.addColorStop(1, "#D9E1ED");
  ctx.fillStyle = bgGrad;
  ctx.strokeStyle = "#C3CEDD";
  ctx.lineWidth = 2;
  if(ctx.roundRect){
    ctx.beginPath(); ctx.roundRect(1, 1, PMCW - 2, PMCH - 2, 12);
    ctx.fill(); ctx.stroke();
  }else{
    ctx.fillRect(1, 1, PMCW - 2, PMCH - 2);
    ctx.strokeRect(1, 1, PMCW - 2, PMCH - 2);
  }

  /* Полка на стене */
  ctx.fillStyle = "#44403C";
  ctx.strokeStyle = "#292524";
  ctx.lineWidth = 2;
  if(ctx.roundRect){
    ctx.beginPath(); ctx.roundRect(m.x - 12, m.y + m.h, m.w + 24, 9, 3);
    ctx.fill(); ctx.stroke();
  }else{
    ctx.fillRect(m.x - 12, m.y + m.h, m.w + 24, 9);
    ctx.strokeRect(m.x - 12, m.y + m.h, m.w + 24, 9);
  }
  ctx.strokeStyle = "rgba(168,162,158,.35)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(m.x - 10, m.y + m.h + 2);
  ctx.lineTo(m.x + m.w + 10, m.y + m.h + 2);
  ctx.stroke();

  /* Тень аппарата на полке */
  ctx.fillStyle = "rgba(15,23,42,.35)";
  ctx.beginPath();
  ctx.ellipse(m.x + m.w / 2, m.y + m.h + 4, m.w * 0.52, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  /* Опорные ножки — аппарат стоит на полке, а не «висит» в ней */
  ctx.fillStyle = "#1E293B";
  ctx.strokeStyle = "#0F172A";
  ctx.lineWidth = 2;
  for(const fx of [m.x + 20, m.x + m.w - 42]){
    ctx.beginPath();
    if(ctx.roundRect) ctx.roundRect(fx, m.y + m.h - 2, 22, 8, 2);
    else ctx.rect(fx, m.y + m.h - 2, 22, 8);
    ctx.fill(); ctx.stroke();
  }

  /* Рука для переноски */
  ctx.strokeStyle = "#1E293B";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(m.x + 46, m.y + 4);
  ctx.quadraticCurveTo(m.x + m.w / 2, m.y - 18, m.x + m.w - 46, m.y + 4);
  ctx.stroke();
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(m.x + 50, m.y + 1);
  ctx.quadraticCurveTo(m.x + m.w / 2, m.y - 14, m.x + m.w - 50, m.y + 1);
  ctx.stroke();

  /* Корпус */
  const bodyGrad = ctx.createLinearGradient(0, m.y, 0, m.y + m.h);
  bodyGrad.addColorStop(0, "#4E5D7A");
  bodyGrad.addColorStop(1, "#333F58");
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = "#1E293B";
  ctx.lineWidth = 3;
  if(ctx.roundRect){
    ctx.beginPath(); ctx.roundRect(m.x, m.y, m.w, m.h, 9);
    ctx.fill(); ctx.stroke();
  }else{
    ctx.fillRect(m.x, m.y, m.w, m.h);
    ctx.strokeRect(m.x, m.y, m.w, m.h);
  }
  /* Блик сверху корпуса */
  ctx.strokeStyle = "rgba(148,163,184,.4)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(m.x + 12, m.y + 4);
  ctx.lineTo(m.x + m.w - 12, m.y + 4);
  ctx.stroke();

  /* Вентиляционные прорези на верхней полке корпуса */
  ctx.fillStyle = "rgba(15,23,42,.45)";
  for(let i = 0; i < 10; i++){
    const vx = m.x + 24 + i * 16;
    ctx.beginPath();
    if(ctx.roundRect) ctx.roundRect(vx, m.y + 4, 8, 5, 2);
    else ctx.rect(vx, m.y + 4, 8, 5);
    ctx.fill();
  }

  /* Штрих «материала» по корпусу — горизонтальная шлифовка */
  ctx.strokeStyle = "rgba(226,232,240,.05)";
  ctx.lineWidth = 1;
  for(let y = m.y + 12; y < m.y + m.h - 4; y += 4){
    ctx.beginPath(); ctx.moveTo(m.x + 4, y); ctx.lineTo(m.x + m.w - 4, y); ctx.stroke();
  }
  /* Тень правого торца и блик левого — объём корпуса */
  ctx.fillStyle = "rgba(15,23,42,.28)";
  ctx.fillRect(m.x + m.w - 9, m.y + 3, 6, m.h - 6);
  ctx.fillStyle = "rgba(226,232,240,.12)";
  ctx.fillRect(m.x + 3, m.y + 3, 3, m.h - 6);

  /* Передняя панель */
  ctx.fillStyle = "#242F47";
  ctx.strokeStyle = "#1B2436";
  ctx.lineWidth = 2;
  if(ctx.roundRect){
    ctx.beginPath(); ctx.roundRect(m.x + 8, m.y + 10, m.w - 16, m.h - 20, 6);
    ctx.fill(); ctx.stroke();
  }else{
    ctx.fillRect(m.x + 8, m.y + 10, m.w - 16, m.h - 20);
    ctx.strokeRect(m.x + 8, m.y + 10, m.w - 16, m.h - 20);
  }

  /* Винты по углам передней панели */
  for(const [sx, sy] of [[m.x + 14, m.y + 16], [m.x + m.w - 14, m.y + 16],
                         [m.x + 14, m.y + m.h - 16], [m.x + m.w - 14, m.y + m.h - 16]]){
    ctx.fillStyle = "#3B4A68";
    ctx.strokeStyle = "#16203A";
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(sx, sy, 2.6, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "rgba(15,23,42,.8)";
    ctx.beginPath();
    ctx.moveTo(sx - 1.6, sy - 1.6); ctx.lineTo(sx + 1.6, sy + 1.6);
    ctx.stroke();
  }

  /* ---- Шкала и ручка силы тока ---- */
  const kAng = knobAngleOf(cur);
  for(let i = 0; i <= 8; i++){
    const a = Math.PI * 0.75 + (i / 8) * KNOB_SWEEP;
    const r1 = KNOB.r + 4, r2 = KNOB.r + 8;
    ctx.strokeStyle = i / 8 <= tNorm + 0.001 ? "#FBBF24" : "#7C8DB0";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(KNOB.cx + Math.cos(a) * r1, KNOB.cy + Math.sin(a) * r1);
    ctx.lineTo(KNOB.cx + Math.cos(a) * r2, KNOB.cy + Math.sin(a) * r2);
    ctx.stroke();
  }
  /* Подсветка при наведении/захвате */
  if(hover || s.knobDrag){
    ctx.strokeStyle = s.knobDrag ? "rgba(251,191,36,.85)" : "rgba(251,191,36,.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(KNOB.cx, KNOB.cy, KNOB.r + 11, 0, Math.PI * 2);
    ctx.stroke();
  }
  /* Ободок и тело ручки */
  ctx.fillStyle = "#1B2436";
  ctx.beginPath(); ctx.arc(KNOB.cx, KNOB.cy, KNOB.r + 3, 0, Math.PI * 2); ctx.fill();
  const knobGrad = ctx.createRadialGradient(
    KNOB.cx - 5, KNOB.cy - 6, 2, KNOB.cx, KNOB.cy, KNOB.r);
  knobGrad.addColorStop(0, "#5A6B8C");
  knobGrad.addColorStop(1, "#2A3550");
  ctx.fillStyle = knobGrad;
  ctx.strokeStyle = "#1E293B";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(KNOB.cx, KNOB.cy, KNOB.r, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  /* Насечки на ручке — вращаются вместе со стрелкой */
  ctx.strokeStyle = "rgba(15,23,42,.55)";
  ctx.lineWidth = 1.6;
  for(let i = 0; i < 8; i++){
    const a = kAng + (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(KNOB.cx + Math.cos(a) * (KNOB.r - 6), KNOB.cy + Math.sin(a) * (KNOB.r - 6));
    ctx.lineTo(KNOB.cx + Math.cos(a) * (KNOB.r - 2), KNOB.cy + Math.sin(a) * (KNOB.r - 2));
    ctx.stroke();
  }
  /* Указатель тока */
  ctx.strokeStyle = "#FBBF24";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(KNOB.cx + Math.cos(kAng) * 4, KNOB.cy + Math.sin(kAng) * 4);
  ctx.lineTo(KNOB.cx + Math.cos(kAng) * (KNOB.r - 3), KNOB.cy + Math.sin(kAng) * (KNOB.r - 3));
  ctx.stroke();
  ctx.fillStyle = "#94A3B8";
  ctx.strokeStyle = "#1E293B";
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(KNOB.cx, KNOB.cy, 4, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();

  /* ---- Амперметр ---- */
  const gx = m.x + 104, gy = m.y + 30, gr = 16;
  ctx.fillStyle = "#F5F0E1";
  ctx.strokeStyle = "#1E293B";
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(gx, gy, gr, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  /* Красная зона перегруза */
  ctx.strokeStyle = "#DC2626";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(gx, gy, gr - 3.5, Math.PI * 0.75 + 0.8 * KNOB_SWEEP, Math.PI * 0.75 + KNOB_SWEEP);
  ctx.stroke();
  /* Деления шкалы */
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 1.4;
  for(let i = 0; i <= 4; i++){
    const a = Math.PI * 0.75 + (i / 4) * KNOB_SWEEP;
    ctx.beginPath();
    ctx.moveTo(gx + Math.cos(a) * (gr - 2.5), gy + Math.sin(a) * (gr - 2.5));
    ctx.lineTo(gx + Math.cos(a) * (gr - 6), gy + Math.sin(a) * (gr - 6));
    ctx.stroke();
  }
  /* Стрелка амперметра */
  const needleA = Math.PI * 0.75 + tNorm * KNOB_SWEEP;
  ctx.strokeStyle = "#DC2626";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(gx - Math.cos(needleA) * 3, gy - Math.sin(needleA) * 3);
  ctx.lineTo(gx + Math.cos(needleA) * (gr - 5), gy + Math.sin(needleA) * (gr - 5));
  ctx.stroke();
  ctx.fillStyle = "#1E293B";
  ctx.beginPath(); ctx.arc(gx, gy, 2.4, 0, Math.PI * 2); ctx.fill();

  /* ---- Цифровое табло ---- */
  const dx = m.x + 140, dy = m.y + 22, dw = 52, dh = 26;
  ctx.fillStyle = "#0B1220";
  ctx.strokeStyle = "#1E293B";
  ctx.lineWidth = 2;
  if(ctx.roundRect){
    ctx.beginPath(); ctx.roundRect(dx, dy, dw, dh, 4);
    ctx.fill(); ctx.stroke();
  }else{
    ctx.fillRect(dx, dy, dw, dh);
    ctx.strokeRect(dx, dy, dw, dh);
  }
  ctx.fillStyle = "#FBBF24";
  ctx.font = "700 17px 'Courier New', monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(String(cur), dx + dw - 13, dy + dh / 2 + 1);
  ctx.font = "700 11px 'Courier New', monospace";
  ctx.textAlign = "left";
  ctx.fillText("А", dx + dw - 10, dy + dh / 2 + 1);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  /* Вентиляционные прорези под табло */
  ctx.fillStyle = "rgba(15,23,42,.55)";
  for(let i = 0; i < 3; i++){
    ctx.beginPath();
    if(ctx.roundRect) ctx.roundRect(dx, dy + dh + 6 + i * 5, dw, 3, 1.5);
    else ctx.rect(dx, dy + dh + 6 + i * 5, dw, 3);
    ctx.fill();
  }

  /* ---- Ламинация: питание (зелёная, при дуге мигает) и перегрев (красная) ---- */
  const lampOn = s && s.running;
  const lampGlow = lampOn ? (s.arcOn ? 0.6 + Math.sin((s.time || 0) * 30) * 0.4 : 1) : 0.25;
  ctx.fillStyle = lampOn ? "rgba(74,222,128," + lampGlow.toFixed(2) + ")" : "rgba(74,222,128,.25)";
  ctx.strokeStyle = "#1E293B";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(m.x + 130, m.y + 18, 4.5, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  const overGlow = (s && (s.overheatT || 0) > 0.35)
    ? 0.55 + Math.sin((s.time || 0) * 18) * 0.35 : 0.18;
  ctx.fillStyle = "rgba(248,113,113," + overGlow.toFixed(2) + ")";
  ctx.beginPath(); ctx.arc(m.x + 130, m.y + 36, 4.5, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();

  /* ---- Шильдик модели: «РЕЗАНТА 2000» ---- */
  const modelName = s ? (s.machineId === "mig" ? "MIG-200" : "РЕЗАНТА 2000") : "РЕЗАНТА 2000";
  ctx.fillStyle = "#33415E";
  ctx.strokeStyle = "#1B2436";
  ctx.lineWidth = 1.5;
  if(ctx.roundRect){
    ctx.beginPath(); ctx.roundRect(m.x + 70, m.y + 66, 94, 18, 3);
    ctx.fill(); ctx.stroke();
  }else{
    ctx.fillRect(m.x + 70, m.y + 66, 94, 18);
    ctx.strokeRect(m.x + 70, m.y + 66, 94, 18);
  }
  ctx.fillStyle = "#C7D2E4";
  ctx.font = "700 10px Verdana";
  ctx.textAlign = "center";
  ctx.fillText(modelName, m.x + 117, m.y + 79);
  ctx.textAlign = "left";

  ctx.restore();
}

function drawPlates(ctx, s){
  if(s.mission && s.mission.fence){
    drawFenceScene(ctx, s);
  }else{
  /* Левая и правая пластины */
  const grad = ctx.createLinearGradient(0, PLATE_T, 0, PLATE_B);
  grad.addColorStop(0, "#B8C4D4");
  grad.addColorStop(0.5, "#94A3B8");
  grad.addColorStop(1, "#7C8AA0");

  ctx.fillStyle = grad;
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 4;

  /* Левая */
  ctx.beginPath();
  ctx.rect(PLATE_L, PLATE_T, SEAM_X - SEAM_HALF - PLATE_L, PLATE_B - PLATE_T);
  ctx.fill(); ctx.stroke();
  /* Правая */
  ctx.beginPath();
  ctx.rect(SEAM_X + SEAM_HALF, PLATE_T, PLATE_R - SEAM_X - SEAM_HALF, PLATE_B - PLATE_T);
  ctx.fill(); ctx.stroke();

  /* Шлифованный металл: мягкий блик + детерминированные вертикальные риски.
     Без случайности на кадр — текстура не мерцает */
  ctx.save();
  ctx.beginPath();
  ctx.rect(PLATE_L, PLATE_T, PLATE_R - PLATE_L, PLATE_B - PLATE_T);
  ctx.clip();
  const sheen = ctx.createLinearGradient(PLATE_L, 0, PLATE_R, 0);
  sheen.addColorStop(0, "rgba(255,255,255,0)");
  sheen.addColorStop(0.22, "rgba(255,255,255,.10)");
  sheen.addColorStop(0.42, "rgba(255,255,255,0)");
  sheen.addColorStop(0.68, "rgba(255,255,255,.08)");
  sheen.addColorStop(0.88, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(PLATE_L, PLATE_T, PLATE_R - PLATE_L, PLATE_B - PLATE_T);
  ctx.lineWidth = 1;
  for(let x = PLATE_L + 6; x < PLATE_R; x += 7){
    const a = 0.045 + 0.05 * Math.abs(Math.sin(x * 12.9898));
    ctx.strokeStyle = ((x - PLATE_L) % 14 === 0 ? "rgba(255,255,255," : "rgba(30,41,59,") + a.toFixed(3) + ")";
    ctx.beginPath();
    ctx.moveTo(x, PLATE_T + 2);
    ctx.lineTo(x + Math.sin(x * 0.7) * 1.6, PLATE_B - 2);
    ctx.stroke();
  }
  ctx.restore();

  /* Стык: тёмная полоса-зазор */
  ctx.fillStyle = "#1E293B";
  ctx.fillRect(SEAM_X - SEAM_HALF, PLATE_T, SEAM_HALF * 2, PLATE_B - PLATE_T);
  }

  /* Заводские надписи на пластинах (не для забора — там трафарет на лаге) */
  if(!(s.mission && s.mission.fence)){
    const stencil = "СТАЛЬ " + s.thickness.toFixed(1);
    ctx.fillStyle = "rgba(51,65,85,.55)";
    ctx.font = "700 15px Verdana";
    ctx.textAlign = "center";
    ctx.fillText(stencil, (PLATE_L + SEAM_X) / 2, PLATE_T + 30);
    ctx.fillText(stencil, (SEAM_X + PLATE_R) / 2, PLATE_T + 30);
    ctx.textAlign = "left";
  }

  /* Осевая метка активного шва: вертикальный стык или горизонтальная лага */
  const smG = activeSeam(s);
  ctx.strokeStyle = "rgba(253,224,71,.8)";
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  if(smG.type === "v"){
    ctx.moveTo(SEAM_X, PLATE_T - 14);
    ctx.lineTo(SEAM_X, PLATE_B + 8);
  }else{
    ctx.moveTo(smG.x0 - 8, STRAP.y);
    ctx.lineTo(smG.x1 + 8, STRAP.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

/* Забор тыльной стороной: балочный каркас — столбы и лаги, планки смотрят в другую сторону.
   Швы — стыки балок: вертикальный идёт по стыку двух балок центрального столба (варим стоя,
   гравитация тянет расплав вниз — отсюда выдержки), горизонтальный — по стыку лаги поперёк
   столбов (лежит, ванну держит полка) */
function drawFenceScene(ctx, s){
  /* Тень на земле под забором */
  ctx.fillStyle = "rgba(15,23,42,.30)";
  ctx.fillRect(PLATE_L - 6, PLATE_B + 2, PLATE_R - PLATE_L + 12, 7);

  /* Столбы каркаса: крайние одинарные, центральный — двойной (стык по x=480) */
  drawPost(ctx, 192, 16);
  drawPost(ctx, 752, 16);
  drawPost(ctx, 468, 11);
  drawPost(ctx, 481, 11);

  /* Зазор стыка между балками центрального столба */
  ctx.fillStyle = "#1E293B";
  ctx.fillRect(479, 126, 2, PLATE_B - 126);

  /* Лаги на тыльной стороне столбов: верхняя, средняя (со стыком), нижняя */
  drawRail(ctx, 186, false);
  drawRail(ctx, STRAP.y, true);
  drawRail(ctx, 326, false);

  /* Заводской трафарет на лаге слева от стыка */
  ctx.fillStyle = "rgba(51,65,85,.5)";
  ctx.font = "700 12px Verdana";
  ctx.textAlign = "center";
  ctx.fillText("ПРОФ " + s.thickness.toFixed(1), 250, STRAP.y + 4);
  ctx.textAlign = "left";
}

/* Столб: прямоугольная труба с шапочкой */
function drawPost(ctx, x, w){
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, "#6F7D92");
  g.addColorStop(.35, "#AEB9C9");
  g.addColorStop(1, "#5B6980");
  ctx.fillStyle = g;
  ctx.fillRect(x, 124, w, PLATE_B - 124);
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, 124, w, PLATE_B - 124);
  ctx.fillStyle = "#475569";
  ctx.fillRect(x - 2, 118, w + 4, 8);
}

/* Лага: горизонтальная балка поперёк столбов; у средней — накладка-стык */
function drawRail(ctx, ry, splice){
  const g = ctx.createLinearGradient(0, ry - 7, 0, ry + 7);
  g.addColorStop(0, "#94A3B8");
  g.addColorStop(.5, "#7C8AA0");
  g.addColorStop(1, "#5B6980");
  ctx.fillStyle = g;
  ctx.fillRect(PLATE_L - 4, ry - 7, PLATE_R - PLATE_L + 8, 14);
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 2;
  ctx.strokeRect(PLATE_L - 4, ry - 7, PLATE_R - PLATE_L + 8, 14);
  if(splice){
    /* Накладка-стык двух отрезков лаги: по ней идёт горизонтальный шов */
    ctx.fillStyle = "rgba(30,41,59,.22)";
    ctx.fillRect(350, ry - 9, 260, 18);
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(350, ry - 9, 260, 18);
    ctx.fillStyle = "#475569";
    for(const bx of [362, 598]){
      ctx.beginPath(); ctx.arc(bx, ry, 3.5, 0, Math.PI * 2); ctx.fill();
    }
  }else{
    /* Болты в узлах со столбами */
    ctx.fillStyle = "#475569";
    for(const bx of [200, 480, 760]){
      ctx.beginPath(); ctx.arc(bx, ry, 3.5, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawHoles(ctx, s){
  for(const h of s.holes){
    /* Горячий прожог: оранжевое свечение, тускнеет по мере остывания */
    if(h.hot > 0.02){
      const g = ctx.createRadialGradient(h.x, h.y, 2, h.x, h.y, h.r * 2.8);
      g.addColorStop(0, "rgba(255,140,50," + (h.hot * 0.8).toFixed(2) + ")");
      g.addColorStop(0.6, "rgba(234,88,12," + (h.hot * 0.4).toFixed(2) + ")");
      g.addColorStop(1, "rgba(200,60,10,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(h.x, h.y, h.r * 2.8, 0, Math.PI * 2); ctx.fill();
    }
    /* Обугленные края — плотные и тёмные */
    ctx.beginPath();
    ctx.strokeStyle = "rgba(67,20,7,.95)";
    ctx.lineWidth = 6;
    ctx.ellipse(h.x, h.y, h.r + 3, h.r * 0.8 + 3, 0, 0, Math.PI * 2);
    ctx.stroke();
    /* Чёрная сквозная дыра */
    ctx.beginPath();
    ctx.fillStyle = "#05070C";
    ctx.ellipse(h.x, h.y, h.r, h.r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    /* Трещины от прожога — детерминированные, чтобы не мерцали */
    ctx.strokeStyle = "rgba(24,16,8,.85)";
    ctx.lineWidth = 2;
    for(let i = 0; i < 5; i++){
      const a = (i / 5) * Math.PI * 2 + h.x * 0.7 + h.y * 0.3;
      const r1 = h.r + 4, r2 = h.r + 10 + (i % 3) * 5;
      ctx.beginPath();
      ctx.moveTo(h.x + Math.cos(a) * r1, h.y + Math.sin(a) * r1 * 0.8);
      ctx.lineTo(h.x + Math.cos(a) * r2, h.y + Math.sin(a) * r2 * 0.8);
      ctx.stroke();
    }
    /* Контур-подсветка, чтобы дыра читалась на тёмном металле */
    ctx.beginPath();
    ctx.strokeStyle = "rgba(251,191,36," + (0.3 + h.hot * 0.5).toFixed(2) + ")";
    ctx.lineWidth = 1.5;
    ctx.ellipse(h.x, h.y, h.r + 8, h.r * 0.8 + 8, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawDeposits(ctx, s){
  /* Коэффициент ширины валика: качание руки расширяет шов и «волнит» его кромки */
  const weaveF = d => 1 + Math.min(0.45, d.osc / 120)
                        + 0.16 * Math.sin(d.pl * 0.45) * Math.min(1, d.osc / 70);
  /* Провис: раскалённый вертикальный шов под гравитацией провисает вниз */
  const yo = d => (d.sag || 0) * 16;

  /* Проход 1 — тень под валиком: объём шва на стали */
  for(const d of s.deposits){
    ctx.save();
    ctx.translate(d.x, d.y + yo(d) + 1.6);
    ctx.rotate(d.ang);
    ctx.beginPath();
    ctx.fillStyle = "rgba(15,23,42,.35)";
    ctx.ellipse(0, 0, d.r * 1.05, d.r * 1.3 * weaveF(d), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* Проход 2 — тело валика лентой: эллипсы ориентированы поперёк направления
     ведения и перекрываются — шов читается как непрерывный, а не набор кружков */
  for(const d of s.deposits){
    /* Горячий металл: бело-жёлтое свечение → по остыванию тёмный валик.
       Цвет остывшего шва зависит от тока: непровар светлый, прожаренный тёмный. */
    let fill;
    if(d.heat > 0.55){
      fill = "#FFF7CC";
    }else if(d.heat > 0.25){
      fill = "#FB923C";
    }else if(d.H && d.H < 75){
      fill = "#71717A";                      // малый ток — непровар, рыхлый светлый шов
    }else if(d.H && d.H > 160){
      fill = "#3F3F46";                      // большой ток — пережог, тёмный обугленный
    }else{
      fill = d.kind === "blob" ? "#4B5563" : "#52525B";
    }
    ctx.save();
    ctx.translate(d.x, d.y + yo(d));
    ctx.rotate(d.ang);
    const wf = weaveF(d);
    /* Провисший валик раздувается и вытягивается вниз — «свечка» видна сразу.
       У вертикального шва локальная ось X эллипса смотрит вдоль стыка (вниз) */
    const sg = d.sag || 0;
    if(sg > 0.5) fill = "#44403C";   // переполненная ванна: рыхлый тёмный потёк
    ctx.beginPath();
    ctx.fillStyle = fill;
    ctx.ellipse(0, 0, d.r * (0.95 + sg * 1.0), d.r * 1.2 * wf, 0, 0, Math.PI * 2);
    ctx.fill();
    /* Спешка: узкий валик с резкой тёмной кромкой (поднутрение) —
       медленный шов остаётся мягким, без обводки */
    if(d.kind === "normal" && d.speed > 95){
      ctx.beginPath();
      ctx.strokeStyle = "rgba(39,39,42,.32)";
      ctx.lineWidth = 0.8;
      ctx.ellipse(0, 0, d.r * 0.95, d.r * 1.2 * wf, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    /* Блик по гребню валика — холодный металл ловит свет */
    if(d.heat <= 0.25 && d.kind === "normal"){
      ctx.beginPath();
      ctx.strokeStyle = "rgba(226,232,240,.14)";
      ctx.lineWidth = 1;
      ctx.ellipse(-d.r * 0.15, 0, d.r * 0.5, d.r * 0.95 * wf, 0, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* Проход 3 — детали шва: чешуйки видны и в раскалённом состоянии
     (тёплым обугленным оттенком), и после остывания */
  for(const d of s.deposits){
    const hot = d.heat > 0.25;

    /* Обугленная кромка у пережога — по остывшему металлу */
    if(!hot && d.H > 160){
      ctx.save();
      ctx.translate(d.x, d.y + yo(d));
      ctx.rotate(d.ang);
      ctx.beginPath();
      ctx.strokeStyle = "rgba(120,53,15,.55)";
      ctx.lineWidth = 2;
      ctx.ellipse(0, 0, d.r * 1.05, d.r * 1.3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    /* Чешуйки «елочки»: ритм задан длиной пути дуги. Ровное ведение — crisp-чешуя
       с частым шагом; качание руки — наклон чешуек зигзагом вбок; спешка — мелкая
       смазанная рябь; медленный ход — крупные чешуйки с широким шагом.
       Горячий шов читает метод сразу: чешуя тёплым обугленным оттенком */
    if(d.kind === "normal"){
      const spacing = Math.max(4.5, Math.min(13, 5 + d.r * 0.7 - d.speed * 0.035));
      const phase = ((d.pl % spacing) + spacing) % spacing;
      if(phase < 2.4){
        const good = d.speed >= 25 && d.speed <= 85;
        const tilt = d.oscSign * Math.min(0.7, d.osc / 110);
        ctx.save();
        ctx.translate(d.x, d.y + yo(d));
        ctx.rotate(d.ang + tilt);
        const cr = d.r * (good ? 1.0 : 0.7);
        ctx.beginPath();
        ctx.strokeStyle = hot ? "rgba(146,64,14,.5)"
                              : (good ? "rgba(30,41,59,.6)" : "rgba(30,41,59,.26)");
        ctx.lineWidth = good ? 1.5 : 1;
        ctx.arc(-d.r * 0.35, 0, cr, -Math.PI * 0.42, Math.PI * 0.42);
        ctx.stroke();
        /* Светлая кромка чешуйки позади гребня — по холодному металлу */
        if(!hot){
          ctx.beginPath();
          ctx.strokeStyle = "rgba(226,232,240,.16)";
          ctx.lineWidth = 0.9;
          ctx.arc(-d.r * 0.6, 0, cr * 1.05, -Math.PI * 0.34, Math.PI * 0.34);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    /* Брызги от ведения не по стыку */
    if(!hot && d.dev > 16){
      ctx.fillStyle = "rgba(41,37,36,.7)";
      for(let i = 0; i < 3; i++){
        const a = d.x * 0.37 + d.y * 0.71 + i * 2.1;
        const px = d.x + Math.cos(a) * (d.r + 6 + (i % 2) * 5);
        const py = d.y + Math.sin(a) * (d.r * 0.8 + 5);
        ctx.beginPath(); ctx.arc(px, py, 1.4 + (i % 2), 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  /* Проход 4 — потёки с провисшего шва: светящиеся капли, что падают и застывают */
  for(const p of s.drips){
    const a = Math.min(0.9, p.life);
    ctx.fillStyle = "rgba(251,146,60," + a.toFixed(2) + ")";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.r * 0.7, p.r * (1 + Math.min(1.2, p.vy / 260)), 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* Секунд полного появления кусочка шлака после начала остывания шва */
const SLAG_FADE = 0.5;

function drawSlag(ctx, s){
  /* Рисуем во всех фазах: корка шлака встаёт ещё в процессе сварки (prep),
     а не только на столе зачистки */
  for(const c of s.slagChunks){
    if(!c.alive) continue;
    const t = Math.min(1, (c.age || 0) / SLAG_FADE);
    if(t <= 0) continue;
    const e = 1 - (1 - t) * (1 - t);      /* ease-out: быстро встаёт, плавно усаживается */
    const r = c.r * (0.72 + 0.28 * e);    /* лёгкое «набухание» при остывании */
    /* Остывающее зарево: первое время шлак ещё тлеет оранжевым */
    if(t < 1){
      const glow = (1 - t) * (1 - t);
      ctx.save();
      ctx.globalAlpha = glow * 0.45;
      ctx.fillStyle = "#F97316";
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, r * 1.55, r * 1.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = glow * 0.55;
      ctx.fillStyle = "#FDBA74";
      ctx.beginPath();
      ctx.ellipse(c.x, c.y - r * 0.15, r * 0.6, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.globalAlpha = e;
    ctx.beginPath();
    ctx.fillStyle = "#1C1917";
    ctx.ellipse(c.x, c.y, r * 1.2, r, 0, 0, Math.PI * 2);
    ctx.fill();
    /* Бугристость шлака */
    ctx.beginPath();
    ctx.fillStyle = "#292524";
    ctx.ellipse(c.x - r * 0.3, c.y - r * 0.3, r * 0.5, r * 0.4, 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.strokeStyle = "rgba(87,83,78,.7)";
    ctx.lineWidth = 1.5;
    ctx.ellipse(c.x, c.y, r * 1.2, r, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawPolishGlow(ctx, s){
  if(s.phase !== "clean" && s.phase !== "done") return;

  /* Профиль шва по y-сегментам: где он реально прошёл, какой ширины и какой техники.
     Полировка следует за кривым швом, а не за идеальной линией: ширина учитывает
     качание руки, чешуйки повторяют ритм и наклон ведения */
  const prof = new Map();
  for(const d of s.deposits){
    const k = Math.round(d.y / 4);
    const wf = 1 + Math.min(0.45, (d.osc || 0) / 120);
    const e = prof.get(k);
    if(e){
      e.x = (e.x * e.n + d.x) / (e.n + 1); e.n++;
      e.r = Math.max(e.r, d.r);
      e.wf = Math.max(e.wf || 1, wf);
      e.osc = Math.max(e.osc || 0, d.osc || 0);
      e.sign = d.oscSign || e.sign;
      e.sp = d.speed; e.pl = d.pl;
    }else{
      prof.set(k, { x: d.x, n: 1, r: d.r, wf: wf, osc: d.osc || 0, sign: d.oscSign || 1, sp: d.speed, pl: d.pl });
    }
  }

  for(const [k, e] of prof){
    const y = k * 4;
    if(y < PLATE_T - 6 || y > PLATE_B + 6) continue;
    const p = s.polishMap.get(k) || 0;
    const nearSlag = s.slagChunks.some(c => c.alive && Math.abs(c.y - y) < 8);
    if(nearSlag) continue;

    /* Окислы (солома с лиловым) на непросополированном шве — видно, что шов dirty */
    if(p < 0.7){
      const t = (0.7 - p) / 0.7;
      ctx.beginPath();
      ctx.fillStyle = "rgba(146,64,14," + (t * 0.34).toFixed(2) + ")";
      ctx.ellipse(e.x, y, e.r * e.wf * 1.25 + 2, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.fillStyle = "rgba(88,28,135," + (t * 0.16).toFixed(2) + ")";
      ctx.ellipse(e.x + 2, y + 1.5, e.r * e.wf * 0.9 + 1, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    /* Блестящий полированный шов — по фактической траектории и технике */
    if(p > 0.05){
      const wSeg = 7 + e.r * 0.45 * (e.wf || 1) + p * 3;
      ctx.beginPath();
      ctx.fillStyle = "rgba(226,232,240," + (0.15 + p * 0.55).toFixed(2) + ")";
      ctx.ellipse(e.x, y, wSeg, 2.2 + p, 0, 0, Math.PI * 2);
      ctx.fill();

      /* Чешуйки на отчищенном шве: ритм по длине пути, зигзаг по качанию руки */
      const spacing = Math.max(4.5, Math.min(13, 5 + e.r * 0.7 - (e.sp || 0) * 0.035));
      const phase = ((e.pl % spacing) + spacing) % spacing;
      if(phase < 2.4){
        const good = (e.sp || 0) >= 25 && (e.sp || 0) <= 85;
        const tilt = (e.sign || 1) * Math.min(0.7, (e.osc || 0) / 110);
        ctx.save();
        ctx.translate(e.x, y);
        ctx.rotate(Math.PI / 2 + tilt);
        ctx.beginPath();
        ctx.strokeStyle = "rgba(30,41,59," + (good ? 0.4 : 0.22) + ")";
        ctx.lineWidth = good ? 1.4 : 1;
        ctx.arc(-e.r * 0.3, 0, e.r * (good ? 0.9 : 0.6), -Math.PI * 0.42, Math.PI * 0.42);
        ctx.stroke();
        ctx.restore();
      }

      /* Спешка: резкая тёмная кромка (поднутрение) по отчищенному валику */
      if((e.sp || 0) > 95){
        ctx.beginPath();
        ctx.strokeStyle = "rgba(39,39,42,.4)";
        ctx.lineWidth = 0.8;
        ctx.ellipse(e.x, y, wSeg, 2.6 + p, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    /* Тёмная сердцевина валика под бликом — объём чистого шва */
    if(p > 0.05){
      ctx.beginPath();
      ctx.fillStyle = "rgba(63,63,70," + (0.25 + p * 0.3).toFixed(2) + ")";
      ctx.ellipse(e.x, y, e.r * 0.8 * (e.wf || 1), 2.4 + p * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* Блики щётки */
  for(const g of s.glowPolish){
    ctx.beginPath();
    ctx.fillStyle = "rgba(255,255,255," + (g.life * 0.7).toFixed(2) + ")";
    ctx.arc(g.x, g.y, 6 + (0.5 - g.life) * 18, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSmoke(ctx, s){
  for(const p of s.smoke){
    ctx.beginPath();
    ctx.fillStyle = "rgba(148,163,184," + (p.life * 0.25).toFixed(2) + ")";
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ---------- Дуга: бело-голубая с радиальным свечением ---------- */
/* Раскалённое пятно при перегреве — видно, что металл вот-вот прогорит */
function drawOverheatGlow(ctx, s){
  if(!s.arcOn || !s.arcPos || s.overheatT < 0.12) return;
  const t = Math.min(1, s.overheatT / 1.15);
  const x = s.arcPos.x, y = s.arcPos.y;
  const r = 16 + t * 30 + Math.sin(s.time * 16) * 3;
  const g = ctx.createRadialGradient(x, y, 2, x, y, r);
  g.addColorStop(0, "rgba(255,120,40," + (0.35 + t * 0.45).toFixed(2) + ")");
  g.addColorStop(0.6, "rgba(220,60,20," + (0.22 + t * 0.3).toFixed(2) + ")");
  g.addColorStop(1, "rgba(180,40,10,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

/* ---------- Дуга и держак: реалистичная отрисовка ---------- */

/* Плавное нерегулярное мерцание дуги (слои noise вместо чистой синусоиды) */
function arcFlick(t, seed){
  return 0.8 +
    0.11 * Math.sin(t * 33.1 + seed) +
    0.06 * Math.sin(t * 61.7 + seed * 2.3) +
    0.04 * Math.sin(t * 97.3 + seed * 4.1);
}

/* Угол держания: локальная ось +X держака направлена от жала к ручке (вверх-вправо) */
const HOLDER_ANG = -0.92; // рад (~-53°) — ось держакa (от жала к кабельному вводу)
const ROD_TILT = -0.45;   // рад (~-26°): тонкий электрод наклонён относительно оси держакa —
                          // так его держат при сварке: стержень в губках уходит под углом,
                          // а ручка с яремом остаются на своей оси HOLDER_ANG
const ARC_TIP_OFF = 6;    // px: жало дуги висит вплотную к металлу (длина дуги ~2-3 мм),
                          // а не «разрядом за несколько сантиметров»

/* Геометрия держателя (общая для отрисовки и точки крепления кабеля).
   Локальная ось +X направлена от центра губок вдоль ручки к кабельному вводу. */
function holderGeom(rodUsed){
  const coreLen = 9;                           // открытый стержень у жала
  const stack = 60 - (rodUsed || 0) * 28;      // жало → центр губок: целый длинный, по расходу короче
  const handX = 44;                            // ручка после ярема и экрана
  const bootX = handX + 46;                    // конец ручки (кабельный ввод)
  return { coreLen, stack, handX, bootX };
}

/* Парковка держака, когда курсор вне стола: держак стоит на подставке у
   правого края верстака, жало в Y-образных рогах. Кабель идёт от настенного
   ввода вдоль верстака и коротко поднимается к держакy — без S-петель по плите */
const PARK_TIP = { x: 874, y: 376 };

function drawHolderStand(ctx){
  ctx.save();
  ctx.lineCap = "round";
  /* Основание на верстаке */
  ctx.fillStyle = "#44403C";
  ctx.strokeStyle = "#292524";
  ctx.lineWidth = 2;
  ctx.beginPath();
  if(ctx.roundRect) ctx.roundRect(856, 396, 38, 8, 3);
  else ctx.rect(856, 396, 38, 8);
  ctx.fill(); ctx.stroke();
  /* Стойка */
  ctx.fillStyle = "#57534E";
  ctx.strokeStyle = "#334155";
  ctx.beginPath(); ctx.rect(869, 372, 10, 26); ctx.fill(); ctx.stroke();
  /* Y-образные рога */
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(874, 378); ctx.lineTo(861, 358); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(874, 378); ctx.lineTo(887, 358); ctx.stroke();
  ctx.fillStyle = "#78716C";
  ctx.beginPath(); ctx.arc(861, 358, 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(887, 358, 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/* Электрододержатель рычажного типа: кабель → изолированная ручка с экраном →
   прижимной рычаг с пружиной → стальная щека-ярем → медные губки на оси-болте →
   тонкий электрод под наклоном. Губки и стержень лежат на одной наклонной оси
   (HOLDER_ANG + ROD_TILT), ручка и ярем — строго на оси HOLDER_ANG.
   Точка (tx,ty) — жало электрода (у дуги или у курсора). */
function drawElectrodeHolder(ctx, tx, ty, opts){
  opts = opts || {};
  const rodUsed = opts.rodUsed || 0;
  const hot = opts.hot || 0;        // 0..1 — раскалённое жало
  const stuck = !!opts.stuck;
  const burned = !!opts.burned;

  const g = holderGeom(rodUsed);
  const rodAng = HOLDER_ANG + ROD_TILT;
  /* Центр губок M: на оси стержня на расстоянии stack от жала */
  const mx = tx + Math.cos(rodAng) * g.stack;
  const my = ty + Math.sin(rodAng) * g.stack;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  /* ---- Электрод: покрытая часть смотрит в дугу, тонкий стержень зажат в губках ---- */
  ctx.save();
  ctx.translate(tx, ty);
  ctx.rotate(rodAng);
  const coatEnd = g.stack - 15;              // конец покрытой части у переднего края губок
  /* Покрытая флюсом часть — толстая, от жала к губкам */
  ctx.strokeStyle = burned ? "#3B3733" : (stuck ? "#7F1D1D" : "#9AA3AF");
  ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(coatEnd, 0); ctx.stroke();
  /* Тень по низу и блик по верху покрытого стержня */
  ctx.strokeStyle = "rgba(15,23,42,.4)";
  ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(1, 1.1); ctx.lineTo(coatEnd - 1, 1.1); ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,.25)";
  ctx.lineWidth = .9;
  ctx.beginPath(); ctx.moveTo(1, -1); ctx.lineTo(coatEnd - 1, -1); ctx.stroke();
  /* Тонкий голый стержень: зажат между губками, у переднего края губок виден тонкой шейкой */
  ctx.strokeStyle = burned ? "#292524" : "#767E88";
  ctx.lineWidth = 1.9;
  ctx.beginPath(); ctx.moveTo(coatEnd - 2, 0); ctx.lineTo(g.stack + 6, 0); ctx.stroke();
  ctx.restore();

  /* ---- Губки: медный зажим вдоль оси стержня (под наклоном ROD_TILT) ---- */
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(rodAng);
  const jawGrad = ctx.createLinearGradient(0, -6.5, 0, 6.5);
  jawGrad.addColorStop(0, "#D97706");
  jawGrad.addColorStop(.55, "#B45309");
  jawGrad.addColorStop(1, "#7C2D12");
  ctx.fillStyle = jawGrad;
  ctx.strokeStyle = "#78350F";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-12, -5.2); ctx.lineTo(5, -6.5); ctx.lineTo(5, 6.5); ctx.lineTo(-12, 5.2);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  /* Зубья по передней кромке — встречные треугольники, вгрызаются в стержень */
  ctx.fillStyle = "#78350F";
  for(let i = 0; i < 3; i++){
    const zx = -11.5 + i * 3;
    ctx.beginPath(); // верхний ряд — вниз
    ctx.moveTo(zx, -4.6); ctx.lineTo(zx + 1.5, -1.2); ctx.lineTo(zx + 3, -4.6);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); // нижний ряд — вверх (со сдвигом на полшага)
    ctx.moveTo(zx + 1.5, 4.6); ctx.lineTo(zx + 3, 1.2); ctx.lineTo(zx + 4.5, 4.6);
    ctx.closePath(); ctx.fill();
  }
  /* Прижимной башмак сверху губок */
  ctx.fillStyle = "#92400E";
  ctx.strokeStyle = "#78350F";
  ctx.lineWidth = 1;
  ctx.beginPath();
  if(ctx.roundRect) ctx.roundRect(-7, -8.6, 9, 3.4, 1.5);
  else ctx.rect(-7, -8.6, 9, 3.4);
  ctx.fill(); ctx.stroke();
  /* Блик на меди */
  ctx.strokeStyle = "rgba(253,230,138,.55)";
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(-9, -4.2); ctx.lineTo(3, -4.6); ctx.stroke();
  ctx.restore();

  /* ---- Держак: ручка и ярем строго на оси HOLDER_ANG ---- */
  ctx.translate(mx, my);
  ctx.rotate(HOLDER_ANG);

  /* Стальная щека-ярем: суженная, с градиентом и прорезью */
  const handX = g.handX;
  const yokeGrad = ctx.createLinearGradient(0, -7, 0, 7);
  yokeGrad.addColorStop(0, "#8494A7");
  yokeGrad.addColorStop(.5, "#5B6B7E");
  yokeGrad.addColorStop(1, "#3C4A5C");
  ctx.fillStyle = yokeGrad;
  ctx.strokeStyle = "#263244";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(2, -4.6);
  ctx.lineTo(handX + 2, -7);
  ctx.lineTo(handX + 2, 7);
  ctx.lineTo(2, 5.4);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  /* Прорезь в щеке — как у настоящего держателя */
  ctx.fillStyle = "rgba(15,23,42,.35)";
  ctx.beginPath();
  if(ctx.roundRect) ctx.roundRect(10, -2.2, handX - 16, 4.4, 2.2);
  else ctx.rect(10, -2.2, handX - 16, 4.4);
  ctx.fill();
  /* Блик кромки щеки */
  ctx.strokeStyle = "rgba(226,232,240,.4)";
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(5, -4); ctx.lineTo(handX, -5.6); ctx.stroke();

  /* Прижимной рычаг сверху: шток + витки пружины + башмак на ручке */
  ctx.strokeStyle = "#374151";
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(-2, -7.2); ctx.lineTo(handX + 8, -9.2); ctx.stroke();
  ctx.strokeStyle = "#4B5563";
  ctx.lineWidth = 1.1;
  for(let i = 0; i < 4; i++){
    const sx = 2 + i * 3.2;
    ctx.beginPath(); ctx.moveTo(sx, -6.4); ctx.lineTo(sx + 1.8, -9.6); ctx.stroke();
  }
  ctx.fillStyle = "#1F2937";
  ctx.strokeStyle = "#0B0F19";
  ctx.lineWidth = 1;
  ctx.beginPath();
  if(ctx.roundRect) ctx.roundRect(handX + 4, -12.2, 10, 5.6, 2);
  else ctx.rect(handX + 4, -12.2, 10, 5.6);
  ctx.fill(); ctx.stroke();

  /* Ось-болт губок — насквозь через щеку и медные пластины */
  ctx.fillStyle = "#9AA6B5";
  ctx.strokeStyle = "#1E293B";
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#1E293B";
  ctx.beginPath(); ctx.arc(0, 0, 1.5, 0, Math.PI * 2); ctx.fill();

  /* Изолированная ручка: узкая, с градиентом и подпальцевыми выемками */
  const hGrad = ctx.createLinearGradient(0, -7.5, 0, 7.5);
  hGrad.addColorStop(0, "#E23B3B");
  hGrad.addColorStop(.45, "#B91C1C");
  hGrad.addColorStop(1, "#7F1D1D");
  ctx.fillStyle = hGrad;
  ctx.strokeStyle = "#641414";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  if(ctx.roundRect) ctx.roundRect(handX, -7.5, 46, 15, 6);
  else ctx.rect(handX, -7.5, 46, 15);
  ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "rgba(69,10,10,.85)";
  ctx.lineWidth = 1.5;
  for(let i = 0; i < 3; i++){
    const rx = handX + 12 + i * 10;
    ctx.beginPath(); ctx.moveTo(rx, -5.6); ctx.quadraticCurveTo(rx + 2.2, 0, rx, 5.6); ctx.stroke();
  }
  /* Блик сверху ручки */
  ctx.strokeStyle = "rgba(254,202,202,.4)";
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(handX + 6, -5); ctx.lineTo(handX + 40, -5); ctx.stroke();

  /* Защитный экран (крестовина) у основания ручки */
  ctx.fillStyle = "#450A0A";
  ctx.strokeStyle = "#270606";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  if(ctx.roundRect) ctx.roundRect(handX - 3, -9.2, 6, 18.4, 2);
  else ctx.rect(handX - 3, -9.2, 6, 18.4);
  ctx.fill(); ctx.stroke();

  /* Торцевой колпачок и кабельный ввод с рёбрами */
  ctx.fillStyle = "#1C1917";
  ctx.strokeStyle = "#0C0A09";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  if(ctx.roundRect) ctx.roundRect(g.bootX - 2, -5.4, 12, 10.8, 3);
  else ctx.rect(g.bootX - 2, -5.4, 12, 10.8);
  ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "#44403C";
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(g.bootX + 2, -4); ctx.lineTo(g.bootX + 2, 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(g.bootX + 5.5, -4); ctx.lineTo(g.bootX + 5.5, 4); ctx.stroke();

  ctx.restore();

  /* Раскалённое жало: красное при залипании, оранжево-белое при горении */
  if(hot > 0 || stuck){
    const pulse = 0.6 + Math.sin(performance.now() / 90) * 0.25;
    const g = ctx.createRadialGradient(tx, ty, 0, tx, ty, 10);
    if(stuck){
      g.addColorStop(0, "rgba(248,113,113," + (0.75 * pulse).toFixed(2) + ")");
      g.addColorStop(0.5, "rgba(220,38,38,.4)");
    }else{
      g.addColorStop(0, "rgba(255,237,160," + (0.85 * hot).toFixed(2) + ")");
      g.addColorStop(0.5, "rgba(251,146,60," + (0.5 * hot).toFixed(2) + ")");
    }
    g.addColorStop(1, "rgba(251,146,60,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(tx, ty, 10, 0, Math.PI * 2); ctx.fill();
  }
}

/* ---------- Кабель держака: гибкая верёвка (Verlet) от настенного ввода кабеля ---------- */
const CABLE_N = 16;                       // узлов верёвки
let cablePts = null;
let cableLastT = 0;

/* Мировые координаты заднего конца держака (та же геометрия, что в drawElectrodeHolder):
   жало → центр губок по оси стержня → назад по оси держакa к кабельному вводу */
function holderBootWorld(tx, ty, rodUsed){
  const g = holderGeom(rodUsed);
  const rodAng = HOLDER_ANG + ROD_TILT;
  const mx = tx + Math.cos(rodAng) * g.stack;
  const my = ty + Math.sin(rodAng) * g.stack;
  const backX = g.bootX + 4; // середина кабельного ввода
  return { x: mx + Math.cos(HOLDER_ANG) * backX, y: my + Math.sin(HOLDER_ANG) * backX };
}

/* Верёвка: гравитация, лёгкое «дыхание» и маршрут вдоль верстака — кабель идёт
   вниз по левой стене, по переднему краю верстака и коротко поднимается к держакy.
   Мягкая притяжка узлов к маршруту убирает S-провис по плите */
function stepCable(bx, by, dt, t){
  /* Маршрут: настенный ввод → вниз по стене → край верстака → подъём к держакy */
  const gx = Math.min(Math.max(bx, 130), 895);
  const ROUTE = [
    { x: CABLE_ANCHOR.x, y: CABLE_ANCHOR.y },
    { x: 15, y: 290 },
    { x: 44, y: 434 },
    { x: gx, y: 446 },
    { x: bx, y: by }
  ];
  let routeLen = 0;
  const segLens = [];
  for(let i = 0; i < ROUTE.length - 1; i++){
    const d = Math.hypot(ROUTE[i + 1].x - ROUTE[i].x, ROUTE[i + 1].y - ROUTE[i].y);
    segLens.push(d); routeLen += d;
  }
  if(!cablePts){
    cablePts = [];
    for(let i = 0; i < CABLE_N; i++){
      const k = i / (CABLE_N - 1);
      const x = CABLE_ANCHOR.x + (bx - CABLE_ANCHOR.x) * k;
      const y = CABLE_ANCHOR.y + (by - CABLE_ANCHOR.y) * k + Math.sin(k * Math.PI) * 12;
      cablePts.push({ x, y, px: x, py: y });
    }
  }
  const pts = cablePts;
  for(let i = 1; i < CABLE_N - 1; i++){
    const p = pts[i];
    const vx = (p.x - p.px) * 0.94;
    const vy = (p.y - p.py) * 0.94;
    p.px = p.x; p.py = p.y;
    p.x += vx + Math.sin(t * 2.3 + i * 0.8) * 160 * dt * dt;
    p.y += vy + 900 * dt * dt;
  }
  /* Концы: первый прибит к настенному вводу, последний следует за держателем */
  pts[0].x = CABLE_ANCHOR.x; pts[0].y = CABLE_ANCHOR.y;
  const end = pts[CABLE_N - 1];
  end.px = end.x; end.py = end.y;
  end.x = bx; end.y = by;
  /* Мягкая притяжка средних узлов к маршруту (равномерно по длине дуги) */
  let si = 0, acc = 0;
  for(let i = 1; i < CABLE_N - 1; i++){
    const target = routeLen * i / (CABLE_N - 1);
    while(si < segLens.length - 1 && acc + segLens[si] < target){ acc += segLens[si]; si++; }
    const k = segLens[si] > 0 ? (target - acc) / segLens[si] : 0;
    const rx = ROUTE[si].x + (ROUTE[si + 1].x - ROUTE[si].x) * k;
    const ry = ROUTE[si].y + (ROUTE[si + 1].y - ROUTE[si].y) * k;
    const p = pts[i];
    p.x += (rx - p.x) * 0.30;
    p.y += (ry - p.y) * 0.30;
  }
  /* Ограничения длин сегментов: верёвка чуть длиннее маршрута (6%) — мягкий провис, без петель */
  const segLen = (routeLen * 1.06) / (CABLE_N - 1);
  for(let iter = 0; iter < 6; iter++){
    for(let i = 0; i < CABLE_N - 1; i++){
      const a = pts[i], b = pts[i + 1];
      let dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.0001;
      const diff = (d - segLen) / d;
      dx *= diff; dy *= diff;
      if(i === 0){ b.x -= dx; b.y -= dy; }                    // край неподвижен
      else if(i + 1 === CABLE_N - 1){ a.x += dx; a.y += dy; } // держак неподвижен
      else { a.x += dx * 0.5; a.y += dy * 0.5; b.x -= dx * 0.5; b.y -= dy * 0.5; }
    }
  }
}

/* Кабель рисуется под держателем и заканчивается в его патрубке */
function updateWeldCable(ctx, s){
  let tx, ty;
  if(s.arcOn && s.arcPos){
    /* Та же точка жала, что в drawArc: ось стержня с учётом изгиба у губок */
    tx = s.arcPos.x + Math.cos(HOLDER_ANG + ROD_TILT) * ARC_TIP_OFF;
    ty = s.arcPos.y + Math.sin(HOLDER_ANG + ROD_TILT) * ARC_TIP_OFF;
  }else if(s.phase === "prep" && s.stuck && s.stuckPos){
    /* Электрод залип — кабель тянется к примёрзшему держакy, а не за курсором */
    tx = s.stuckPos.x; ty = s.stuckPos.y;
  }else if(s.phase === "prep" && !s.knobDrag && s.cursorIn && s.mx > -100){
    tx = s.mx; ty = s.my;
  }else if(s.phase === "prep" && !s.knobDrag && !s.cursorIn){
    /* Держак на подставке — кабель идёт за ним, без провиса по плите */
    tx = PARK_TIP.x; ty = PARK_TIP.y;
  }else{
    cablePts = null; // держака нет (чистка шлака, рука у ручки тока) — кабеля тоже нет
    return;
  }
  const now = performance.now() / 1000;
  let dt = cableLastT ? now - cableLastT : 0.016;
  cableLastT = now;
  dt = Math.min(0.033, Math.max(0.001, dt));
  const boot = holderBootWorld(tx, ty, s.rodUsed);
  stepCable(boot.x, boot.y, dt, s.time || now);

  const pts = cablePts;
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for(let i = 1; i < pts.length - 1; i++){
      ctx.quadraticCurveTo(pts[i].x, pts[i].y,
        (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
    }
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  };
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.strokeStyle = "#1C1917";
  ctx.lineWidth = 6.5;
  trace(); ctx.stroke();
  /* Тонкий блик сверху — объём гибкого кабеля */
  ctx.translate(0, -1.6);
  ctx.strokeStyle = "rgba(168,162,158,.35)";
  ctx.lineWidth = 1.6;
  trace(); ctx.stroke();
  ctx.restore();
}

function drawArc(ctx, s){
  const x = s.arcPos.x, y = s.arcPos.y;
  const t = s.time;
  const flick = arcFlick(t, 1.7);
  const flick2 = arcFlick(t * 1.3 + 5, 4.2);

  /* Жало электрода висит вплотную к точке дуги (ARC_TIP_OFF ~2-3 мм) — вдоль оси
     самого стержня; между жалом и металлом короткий плотный столб дуги */
  const tipX = x + Math.cos(HOLDER_ANG + ROD_TILT) * ARC_TIP_OFF;
  const tipY = y + Math.sin(HOLDER_ANG + ROD_TILT) * ARC_TIP_OFF;

  ctx.save();

  /* 1. Световой ореол дуги — освещает стол под маской */
  const glowR = 150 * flick;
  let g = ctx.createRadialGradient(x, y, 3, x, y, glowR);
  g.addColorStop(0, "rgba(224,242,254," + (0.6 * flick).toFixed(2) + ")");
  g.addColorStop(0.3, "rgba(147,197,253,.28)");
  g.addColorStop(0.65, "rgba(96,165,250,.1)");
  g.addColorStop(1, "rgba(96,165,250,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, glowR, 0, Math.PI * 2); ctx.fill();

  /* 2. Сварочная ванна: жидкий металл с застывающей коркой и рябью */
  const poolR = 13 + flick2 * 2.5;
  g = ctx.createRadialGradient(x, y + 3, 1, x, y + 3, poolR * 1.4);
  g.addColorStop(0, "#FFF7CC");
  g.addColorStop(0.4, "#FDBA74");
  g.addColorStop(0.75, "#EA580C");
  g.addColorStop(1, "rgba(234,88,12,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y + 3, poolR * 1.4, poolR * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  /* Застывающая корка — мягкие пятна вокруг ванны, без жёсткого «обруча» */
  ctx.fillStyle = "rgba(68,40,12,.25)";
  for(let i = 0; i < 5; i++){
    const a = (i / 5) * Math.PI * 2 + Math.sin(t * 0.7 + i) * 0.3;
    ctx.beginPath();
    ctx.ellipse(x + Math.cos(a) * poolR * 1.2, y + 3 + Math.sin(a) * poolR * 0.6,
      poolR * 0.45, poolR * 0.26, a, 0, Math.PI * 2);
    ctx.fill();
  }
  /* Рябь на жидком металле */
  ctx.strokeStyle = "rgba(255,247,204,.35)";
  ctx.lineWidth = 1.2;
  for(let i = 0; i < 2; i++){
    const rr = poolR * (0.4 + i * 0.35) + Math.sin(t * (9 + i * 5)) * 2;
    ctx.beginPath();
    ctx.ellipse(x, y + 3, rr * 1.3, rr * 0.6, 0, Math.PI * 0.1, Math.PI * 0.9);
    ctx.stroke();
  }

  /* 3. Вспышка у ванны: белое ядро + лёгкий горизонтальный блик (как на фото дуги) */
  const coreR = 4 + flick * 3;
  g = ctx.createRadialGradient(x, y + 2, 0, x, y + 2, coreR * 3.2);
  g.addColorStop(0, "rgba(255,255,255,.95)");
  g.addColorStop(0.4, "rgba(224,242,254,.5)");
  g.addColorStop(1, "rgba(191,219,254,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y + 2, coreR * 3.2, 0, Math.PI * 2); ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255," + (0.22 * flick).toFixed(2) + ")";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x - coreR * 5.5, y + 2);
  ctx.lineTo(x + coreR * 5.5, y + 2);
  ctx.stroke();

  /* 4. Столб дуги поверх вспышки: короткий рваный корень от жала к ванне */
  const segs = 5;
  const pts = [];
  for(let i = 0; i <= segs; i++){
    const k = i / segs;
    const edge = (i === 0 || i === segs);
    const jx = edge ? 0 : (Math.random() - 0.5) * 2.2;
    const jy = edge ? 0 : (Math.random() - 0.5) * 2.2;
    pts.push([tipX + (x - tipX) * k + jx, tipY + (y + 2 - tipY) * k + jy]);
  }
  const column = (width, color, alpha) => {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.lineWidth = width;
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.moveTo(pts[0][0], pts[0][1]);
    for(let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  column(7, "rgba(129,140,248,.55)", flick * 0.8); // фиолетово-синее свечение плазмы
  column(4, "rgba(191,219,254,.95)", flick);       // голубая плазма
  column(2.2, "#FFFFFF", 1);                       // белое ядро дуги

  /* Короткие филаменты-ответвления — дуга нестабильна и «стреляет» */
  if(Math.random() < 0.65){
    const b = pts[1 + Math.floor(Math.random() * (segs - 1))];
    ctx.beginPath();
    ctx.strokeStyle = "rgba(224,242,254,.85)";
    ctx.lineWidth = 1.2;
    ctx.moveTo(b[0], b[1]);
    ctx.lineTo(b[0] + (Math.random() - 0.5) * 9, b[1] + (Math.random() - 0.5) * 9);
    ctx.stroke();
  }

  /* 5. Электрод в держателе (кабель, ручка, губки, флюс, раскалённое жало) */
  drawElectrodeHolder(ctx, tipX, tipY, { rodUsed: s.rodUsed, hot: flick * 0.9 });

  ctx.restore();
}

function drawSparks(ctx, s){
  for(const p of s.sparks){
    const a = Math.min(1, p.life * 2);
    ctx.beginPath();
    ctx.fillStyle = "rgba(253,224,71," + a.toFixed(2) + ")";
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    /* Хвост искры */
    ctx.strokeStyle = "rgba(251,191,36," + (a * 0.6).toFixed(2) + ")";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.02);
    ctx.stroke();
  }
}

function drawShards(ctx, s){
  for(const sh of s.shards){
    ctx.save();
    ctx.translate(sh.x, sh.y);
    ctx.rotate(sh.rot);
    ctx.fillStyle = "rgba(28,25,23," + Math.min(1, sh.life * 1.4).toFixed(2) + ")";
    ctx.fillRect(-sh.size, -sh.size * 0.6, sh.size * 2, sh.size * 1.2);
    ctx.restore();
  }
}

/* ---------- Курсор-инструмент ---------- */
function drawToolCursor(ctx, s){
  /* Держак припаркован на подставке: курсор вне стола (или ещё не заходил).
     Залипший электрод не паркуется — он примёрз к точке на плите */
  if(s.phase === "prep" && !s.arcOn && !s.cursorIn && !s.knobDrag && !s.stuck){
    drawHolderStand(ctx);
    drawElectrodeHolder(ctx, PARK_TIP.x, PARK_TIP.y, {
      rodUsed: s.rodUsed,
      burned: s.rodBurned,
      hot: 0
    });
    return;
  }
  if(s.mx < -100) return;
  const x = s.mx + (s.shake > 0.1 ? (Math.random() - 0.5) * s.shake * 2 : 0);
  const y = s.my + (s.shake > 0.1 ? (Math.random() - 0.5) * s.shake * 2 : 0);

  if(s.phase === "clean"){
    /* Инструмент «взят со стенда» — короткое появление,
       без резкой подмены держака на молоток/щётку */
    const ta = Math.min(1, (s.cleanT || 0) / 0.35);
    ctx.save();
    ctx.globalAlpha = ta;
    if(s.tool === "hammer"){
      drawChippingHammer(ctx, x, y, s);
    }else{
      drawWireBrush(ctx, x, y, s);
    }
    ctx.restore();
    /* Облачко пыли в точке удара */
    if(s.hammerHit){
      const q = Math.min(1, s.hammerHit.t / 0.25);
      ctx.save();
      ctx.globalAlpha = (1 - q) * 0.85;
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.hammerHit.x, s.hammerHit.y, 4 + q * 16, 0, Math.PI * 2);
      ctx.stroke();
      for(let i = 0; i < 6; i++){
        const ang = i * 1.05 + 0.4;
        const d = 6 + q * 18;
        ctx.fillStyle = "rgba(148,163,184,.75)";
        ctx.beginPath();
        ctx.arc(s.hammerHit.x + Math.cos(ang) * d, s.hammerHit.y + Math.sin(ang) * d * 0.6 - q * 7, 3 * (1 - q) + 1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    return;
  }

  /* Режим сварки: держак в руке. Пока горит дуга — держак уже нарисован в drawArc,
     второй раз его рисовать нельзя (иначе «два держака» на экране). */
  if(s.phase === "prep" && !s.arcOn){
    /* Залипший электрод стоит примёрзшим к точке прилипания: держак не едет
       за курсором, только лёгкая дрожь от жара. «Дёргание» мыши копится
       в jiggle (onMove) — после порога электрод отрывается */
    let hx = x, hy = y;
    if(s.stuck && s.stuckPos){
      hx = s.stuckPos.x + Math.sin(s.time * 42) * 0.7 * s.rodHeat;
      hy = s.stuckPos.y + Math.cos(s.time * 37) * 0.5 * s.rodHeat;
    }
    drawElectrodeHolder(ctx, hx, hy, {
      rodUsed: s.rodUsed,
      stuck: s.stuck,
      burned: s.rodBurned,
      hot: s.stuck ? 0.8 : 0
    });
  }
}

/* Молоток-шлакоотбойник: деревянная ручка, стальная головка с конусным пиком
   и плоской выбойной частью. Поворот вокруг кисти: замах–удар–возврат по swingT */
function drawChippingHammer(ctx, x, y, s){
  const SWING = 0.26;
  let a = -0.5; /* покой: головка чуть закинут назад */
  if(s.swingT > 0){
    const p = 1 - s.swingT / SWING; /* 0..1 по времени замаха */
    if(p < 0.3){
      const q = p / 0.3;
      a = -1.15 + 1.23 * q * q;      /* резкий сход вниз */
    }else if(p < 0.45){
      a = 0.08;                      /* удержание в точке удара */
    }else{
      const q = (p - 0.45) / 0.55;
      a = 0.08 - 0.58 * q;           /* плавный возврат */
    }
  }
  const L = 46;                      /* длина от кисти до головки */
  ctx.save();
  ctx.translate(x, y + L);
  ctx.rotate(-a);
  /* Ручка: дерево с бликом */
  const hg = ctx.createLinearGradient(-3, 0, 3, 0);
  hg.addColorStop(0, "#6E451E");
  hg.addColorStop(.45, "#B07A40");
  hg.addColorStop(1, "#8B5A2B");
  ctx.fillStyle = hg;
  ctx.strokeStyle = "#3F2A12";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.rect(-3.5, -L + 8, 7, L - 4);
  ctx.fill();
  ctx.stroke();
  /* Оглушение на конце ручки */
  ctx.fillStyle = "#475569";
  ctx.fillRect(-4.5, -4, 9, 6);
  /* Головка: выбойная часть слева, конусный пик справа */
  const sg = ctx.createLinearGradient(0, -L - 8, 0, -L + 6);
  sg.addColorStop(0, "#D6DEE8");
  sg.addColorStop(.5, "#8A97A8");
  sg.addColorStop(1, "#5B6980");
  ctx.fillStyle = sg;
  ctx.strokeStyle = "#2F3B4C";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-20, -L - 5);          /* плоская выбойная грань */
  ctx.lineTo(-10, -L - 7);
  ctx.lineTo(7, -L - 6);            /* тело головки */
  ctx.lineTo(25, -L - 1);           /* конусный пик */
  ctx.lineTo(7, -L + 5);
  ctx.lineTo(-10, -L + 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  /* Блик на теле головки */
  ctx.strokeStyle = "rgba(255,255,255,.45)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-8, -L - 4);
  ctx.lineTo(5, -L - 4);
  ctx.stroke();
  ctx.restore();
}

/* Металлическая щётка: деревянная ручка, стальная обойма, веер проволоки.
   Щетина отклоняется при быстрой протяжке (brushBend) */
function drawWireBrush(ctx, x, y, s){
  const bend = s.brushBend || 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.25 + bend * 0.2);
  /* Ручка */
  const hg = ctx.createLinearGradient(-4, 0, 4, 0);
  hg.addColorStop(0, "#6E451E");
  hg.addColorStop(.45, "#B07A40");
  hg.addColorStop(1, "#8B5A2B");
  ctx.fillStyle = hg;
  ctx.strokeStyle = "#3F2A12";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.rect(-4, -40, 8, 28);
  ctx.fill();
  ctx.stroke();
  /* Заклёпка на ручке */
  ctx.fillStyle = "#475569";
  ctx.beginPath();
  ctx.arc(0, -34, 1.6, 0, Math.PI * 2);
  ctx.fill();
  /* Обойма (феррул) */
  const fg = ctx.createLinearGradient(0, -14, 0, -6);
  fg.addColorStop(0, "#CBD5E1");
  fg.addColorStop(1, "#64748B");
  ctx.fillStyle = fg;
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.rect(-9, -14, 18, 8);
  ctx.fill();
  ctx.stroke();
  /* Веер щетины: два тона для объёма, изгиб от скорости */
  for(let i = 0; i < 13; i++){
    const t = i / 12 - 0.5;
    const x0 = t * 16;
    const spread = t * (9 + bend * 9);
    const len = 13 + Math.abs(t) * 3 + bend * 3;
    ctx.strokeStyle = i % 2 ? "#9AA7B5" : "#C7D0DB";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x0, -6);
    ctx.quadraticCurveTo(x0 + spread * 0.4, len * 0.5, x0 + spread + bend * 6, len);
    ctx.stroke();
  }
  ctx.restore();
}
