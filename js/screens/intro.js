"use strict";

/* ============================================================
   === INTRO COMIC === КАБИНЕТ МИХАЛЫЧА
   Анимация-комикс при ЗАПУСКЕ ПЕРВОЙ миссии (m1 «Обучение»).
   Весь комикс живёт здесь: сценарий, SVG-сцены, движок, интерактив.
   Стили и keyframes — в css/intro.css.

   КАК УСТРОЕНО:
   1) launchMission(mission)  — точка входа (вызывается из missions.js):
      если m1 ещё не пройдена и интро не просмотрено — играет комикс, иначе обычный диалог.
   2) runIntroComic()         — раскадровка: последовательность битов
      (реплики, сцены, эффекты). Читать как сценарий.
   3) INTRO_SCENES            — SVG-разметка сцен: офис, урна, коридор, крупный план.
   4) Движок                  — оверлей, печать текста, эффекты (дверь, хлопушка, СТОЙ!).
   ============================================================ */

/* ------------------------------------------------------------
   1. ТОЧКА ВХОДА
   ------------------------------------------------------------ */

function launchMission(mission){
  const firstRun = mission.id === "m1" &&
                   !save.missionsDone.includes("m1") &&
                   !save.introM1Seen;
  if(firstRun){
    startIntroComic(mission);
  }else{
    startDialogue(mission); // повтор миссии или m2/m3 — обычный диалог
  }
}

/* ------------------------------------------------------------
   2. СОСТОЯНИЕ ИНТРО
   ------------------------------------------------------------ */

let introRun = 0;          // токен запуска: каждый старт инкрементит,
                           // старые цепочки битов по нему понимают, что они «мертвы»
let introAbort = false;    // true после skip/выхода — биты сразу завершаются
let introMission = null;   // миссия, ради которой играет комикс
let introTyping = false;   // идёт печать реплики
let introTypeTimer = null;
let introTimers = [];      // все setTimeout интро — чистятся при выходе
let introKeyHandler = null;

function introAfter(ms, fn){
  const id = setTimeout(fn, ms);
  introTimers.push(id);
  return id;
}

function startIntroComic(mission){
  introMission = mission;
  const token = ++introRun;
  introAbort = false;
  buildIntroOverlay();
  officeAmbienceStart();   // кабинет: комнатный тон + часы тик-так
  runIntroComic(token).catch(() => { /* пропуск — цепь битов просто обрывается */ });
}

/* ------------------------------------------------------------
   3. РАСКАДРОВКА (СЦЕНАРИЙ КОМИКСА)
   Все реплики и порядок событий — здесь.
   ------------------------------------------------------------ */

async function runIntroComic(token){
  const alive = () => token === introRun && !introAbort;
  const wait = ms => new Promise(res => introAfter(ms, res));

  /* --- Бит 1. Заходим в кабинет --- */
  setIntroScene("office");
  await introCaption(
    "Цех №3. Кабинет мастера.\nТы заходишь — за столом сидит Михалыч.", 3400);
  if(!alive()) return;

  /* Дверь открывается, он поднимает голову */
  introDoorOpen();
  await wait(1000);
  if(!alive()) return;

  /* --- Бит 2. «Как тебя зовут?» + окно ввода --- */
  await introSay("Ооо, зелёный пришёл... Как тебя зовут?", { input: true });
  if(!alive()) return;

  /* --- Бит 3. Окно захлопнулось: «мне не интересно» + выбор Да/Нет --- */
  introSlam();
  await wait(650);
  if(!alive()) return;
  const answer = await introSay("Да впрочем, мне не интересно.\nТы варить хоть умеешь?", {
    choices: [
      { label: "Да", value: "yes" },
      { label: "Нет", value: "no" }
    ]
  });
  if(!alive()) return;

  /* --- Бит 4. Реакция на ответ --- */
  if(answer === "yes"){
    await introSay("Отлично. Тогда посмотрим, что ты умеешь.");
  }else{
    await introSay("Тогда научишься.");
  }
  if(!alive()) return;

  /* --- Бит 5. Лекция о сварке (чертёжные карточки на сцене) --- */
  introLectureCard(true);
  await wait(500);
  if(!alive()) return;

  await introSay("Итак, теория. Пластины у тебя трёхмиллиметровые.\nБери электрод три миллиметра — диаметр равен толщине металла. И не спорь со старшим.", { diagram: "d1" });
  if(!alive()) return;

  await introSay("Дугу зажигают чирком, как спичкой: короткое касание — и отрыв на два-три миллиметра.\nВеди ровно, под небольшим углом. И не дави: давишь — прилипнет намертво.", { diagram: "d2" });
  if(!alive()) return;

  await introSay("Прилипнет? Не дёргай панически — покачай из стороны в сторону, отпустит.\nИ маску надень! Без маски к дуге не подходишь — хочешь, звёзды увидишь даже в полдень?", { diagram: "d3" });
  if(!alive()) return;

  await introSay("Шов веди «ёлочкой», колебаниями. Затарахтишься на одном месте — прожжёшь насквозь.\nВсё, теория кончилась. Дальше — руки.", { diagram: "d4" });
  if(!alive()) return;

  /* --- Бит 6. «Понял?» --- */
  await introSay("Понял?", { nextLabel: "Всё понятно" });
  if(!alive()) return;
  introLectureCard(false);

  /* --- Бит 7. История про предыдущего сварщика + урна с формой --- */
  setIntroScene("barrel");
  await introSay("Вот до тебя тут сварщик работал. Хороший был мужик... Правда, отсидел — и его на зоне опустили. Ну, это не важно...", { nextLabel: "Далее ▶" });
  if(!alive()) return;

  await introSay("Вон его форма лежит, возьмёшь её. Правда, дырявая...", { nextLabel: "Далее ▶" });
  if(!alive()) return;

  /* --- Бит 8. Уходишь... «СТОЙ!» --- */
  setIntroScene("walk");
  await introCaption("Ты берёшь форму и идёшь к выходу.", 2600);
  if(!alive()) return;

  introWalkStop();          // шагаешь → СТОЙ! → оборачиваешься
  await wait(2400);
  if(!alive()) return;

  /* --- Бит 9. Крупный план: подмигивание и панчлайн --- */
  setIntroScene("closeup");
  introWink();
  await introSay("Дырявая — от прожогов.");
  if(!alive()) return;

  /* --- Бит 10. Iris-out и финальная карточка миссии --- */
  await wait(900);
  if(!alive()) return;
  introIrisOut();
  await wait(1300);
  if(!alive()) return;
  introShowEndCard();       // ждём кнопку «На верстак» — она завершает интро
}

/* ------------------------------------------------------------
   4. SVG-СЦЕНЫ (весь визуал комикса)
   Каждая сцена — <g class="intro-scene"> с id "in-scene-<имя>".
   ------------------------------------------------------------ */

const INTRO_SCENES = {

  /* ---- Кабинет: дверь, окно, постер, стол, Михалыч, урна в углу ---- */
  office: `
  <g id="in-scene-office" class="intro-scene">
    <!-- Стена, плинтур, пол -->
    <rect x="0" y="0" width="960" height="432" fill="#FEF3C7"/>
    <rect x="0" y="418" width="960" height="14" fill="#E7D8A8"/>
    <line x1="0" y1="418" x2="960" y2="418" stroke="#D9C98F" stroke-width="3"/>
    <rect x="0" y="432" width="960" height="108" fill="#D6D3D1"/>
    <line x1="0" y1="432" x2="960" y2="432" stroke="#A8A29E" stroke-width="4"/>
    <line x1="0" y1="470" x2="960" y2="470" stroke="#C9C4BE" stroke-width="3" opacity=".6"/>
    <line x1="0" y1="502" x2="960" y2="502" stroke="#C9C4BE" stroke-width="3" opacity=".6"/>
    <path d="M300 486 q14 4 28 0 M700 514 q12 4 24 0 M140 522 q10 3 20 0" fill="none" stroke="#BFBAB4" stroke-width="3" opacity=".6" stroke-linecap="round"/>
    <!-- Пятно и трещина на стене -->
    <ellipse cx="900" cy="410" rx="24" ry="7" fill="#D9C98F" opacity=".3"/>
    <path d="M474 56 l10 14 l-6 10 l8 12" fill="none" stroke="#D9C98F" stroke-width="3" opacity=".5" stroke-linecap="round"/>
    <!-- Выключатель у двери и розетка у стола -->
    <g>
      <rect x="186" y="246" width="16" height="24" rx="3" fill="#E2E8F0" stroke="#334155" stroke-width="3"/>
      <rect x="191" y="252" width="6" height="10" rx="2" fill="#94A3B8"/>
      <rect x="404" y="386" width="18" height="26" rx="3" fill="#E2E8F0" stroke="#334155" stroke-width="3"/>
      <circle cx="410" cy="396" r="2" fill="#334155"/>
      <circle cx="416" cy="396" r="2" fill="#334155"/>
    </g>
    <!-- Потолочная лампа над столом -->
    <g>
      <rect x="588" y="0" width="8" height="26" fill="#64748B"/>
      <rect x="548" y="26" width="88" height="12" rx="5" fill="#E2E8F0" stroke="#334155" stroke-width="3"/>
      <rect x="556" y="32" width="72" height="4" rx="2" fill="#FDE047"/>
      <polygon points="552,38 636,38 700,330 488,330" fill="#FDE047" opacity=".07"/>
    </g>
    <!-- Коврик перед дверью -->
    <rect x="40" y="440" width="120" height="26" rx="6" fill="#A8A29E" stroke="#334155" stroke-width="3"/>
    <rect x="52" y="447" width="96" height="12" rx="4" fill="none" stroke="#8B8680" stroke-width="2.5"/>

    <!-- Дверь (слева): табличка, петли, створка с окошком и порожком -->
    <g id="in-door">
      <rect x="76" y="96" width="52" height="18" rx="3" fill="#E2E8F0" stroke="#334155" stroke-width="3"/>
      <text x="102" y="109" text-anchor="middle" font-size="12" font-weight="900" fill="#334155" font-family="inherit">101</text>
      <rect x="34" y="118" width="136" height="314" rx="8" fill="#57534E" stroke="#334155" stroke-width="5"/>
      <g fill="#334155">
        <rect x="38" y="156" width="7" height="18" rx="2"/>
        <rect x="38" y="376" width="7" height="18" rx="2"/>
      </g>
      <rect id="in-door-light" x="44" y="128" width="116" height="294" fill="#FEF9C3" opacity="0"/>
      <g id="in-door-panel">
        <rect x="44" y="128" width="116" height="294" rx="5" fill="#B45309" stroke="#334155" stroke-width="4"/>
        <rect x="62" y="146" width="80" height="40" rx="3" fill="#BFDBFE" opacity=".8" stroke="#92400E" stroke-width="3"/>
        <line x1="102" y1="146" x2="102" y2="186" stroke="#92400E" stroke-width="2.5"/>
        <rect x="62" y="200" width="80" height="90" rx="4" fill="none" stroke="#92400E" stroke-width="3.5"/>
        <rect x="62" y="304" width="80" height="80" rx="4" fill="none" stroke="#92400E" stroke-width="3.5"/>
        <rect x="48" y="392" width="108" height="26" rx="3" fill="#92400E" opacity=".5"/>
        <circle cx="148" cy="286" r="6" fill="#FDE047" stroke="#334155" stroke-width="3"/>
        <rect x="126" y="282" width="22" height="8" rx="4" fill="#FDE047" stroke="#334155" stroke-width="3"/>
      </g>
    </g>

    <!-- Постер «Охрана труда» на скотче -->
    <g id="in-poster">
      <rect x="212" y="86" width="122" height="152" rx="6" fill="#FFFFFF" stroke="#334155" stroke-width="4"/>
      <rect x="204" y="78" width="24" height="10" rx="2" fill="#FFFFFF" opacity=".75" transform="rotate(-40 216 83)"/>
      <rect x="318" y="78" width="24" height="10" rx="2" fill="#FFFFFF" opacity=".75" transform="rotate(40 330 83)"/>
      <text x="273" y="114" text-anchor="middle" font-size="15" font-weight="900" fill="#334155" font-family="inherit">ОХРАНА</text>
      <text x="273" y="132" text-anchor="middle" font-size="15" font-weight="900" fill="#334155" font-family="inherit">ТРУДА</text>
      <rect x="238" y="146" width="70" height="48" rx="9" fill="#FBBF24" stroke="#334155" stroke-width="3.5"/>
      <rect x="248" y="158" width="50" height="18" rx="4" fill="#1E293B"/>
      <path d="M252 186 l10 -8 M262 188 l10 -8" stroke="#94A3B8" stroke-width="2" opacity=".6" stroke-linecap="round"/>
      <line x1="240" y1="210" x2="306" y2="210" stroke="#94A3B8" stroke-width="4" stroke-linecap="round"/>
      <line x1="240" y1="222" x2="288" y2="222" stroke="#94A3B8" stroke-width="4" stroke-linecap="round"/>
    </g>

    <!-- Часы с делениями и бликом -->
    <g id="in-clock">
      <circle cx="392" cy="118" r="30" fill="#FFFFFF" stroke="#334155" stroke-width="4"/>
      <g stroke="#94A3B8" stroke-width="3" stroke-linecap="round">
        <line x1="392" y1="94" x2="392" y2="100"/>
        <line x1="392" y1="136" x2="392" y2="142"/>
        <line x1="368" y1="118" x2="374" y2="118"/>
        <line x1="410" y1="118" x2="416" y2="118"/>
      </g>
      <path d="M374 102 Q380 95 389 93" fill="none" stroke="#FFFFFF" stroke-width="3" opacity=".6" stroke-linecap="round"/>
      <line x1="392" y1="118" x2="392" y2="100" stroke="#334155" stroke-width="3.5" stroke-linecap="round"/>
      <line x1="392" y1="118" x2="407" y2="124" stroke="#334155" stroke-width="3" stroke-linecap="round"/>
      <circle cx="392" cy="118" r="3" fill="#334155"/>
      <line id="in-clock-second" x1="392" y1="124" x2="392" y2="96" stroke="#F87171" stroke-width="2" stroke-linecap="round"/>
    </g>

    <!-- Окно с солнечным светом: подоконник, облако, блики -->
    <g id="in-window">
      <polygon points="646,232 858,232 918,432 586,432" fill="#FDE68A" opacity=".28"/>
      <polygon points="676,232 830,232 878,432 628,432" fill="#FDE68A" opacity=".15"/>
      <rect x="646" y="72" width="212" height="160" rx="8" fill="#BFDBFE" stroke="#334155" stroke-width="5"/>
      <circle cx="700" cy="112" r="16" fill="#FDE047" opacity=".9"/>
      <g fill="#FFFFFF" opacity=".75">
        <ellipse cx="806" cy="196" rx="22" ry="8"/>
        <ellipse cx="824" cy="189" rx="14" ry="7"/>
      </g>
      <path d="M782 92 l-22 32 M802 92 l-22 32" stroke="#FFFFFF" stroke-width="4" opacity=".3" stroke-linecap="round"/>
      <line x1="752" y1="72" x2="752" y2="232" stroke="#334155" stroke-width="4"/>
      <line x1="646" y1="152" x2="858" y2="152" stroke="#334155" stroke-width="4"/>
      <rect x="744" y="146" width="16" height="9" rx="3" fill="#57534E" stroke="#334155" stroke-width="2.5"/>
      <rect x="640" y="232" width="224" height="12" rx="4" fill="#94A3B8" stroke="#334155" stroke-width="4"/>
    </g>

    <!-- Полка с банками над угловой урной -->
    <g id="in-shelf">
      <rect x="866" y="232" width="88" height="10" rx="3" fill="#94A3B8" stroke="#334155" stroke-width="3.5"/>
      <path d="M876 242 l-6 12 M944 242 l6 12" stroke="#64748B" stroke-width="4" stroke-linecap="round"/>
      <rect x="876" y="204" width="18" height="28" rx="3" fill="#EF4444" stroke="#334155" stroke-width="3"/>
      <rect x="900" y="210" width="16" height="22" rx="3" fill="#3B82F6" stroke="#334155" stroke-width="3"/>
      <rect x="922" y="206" width="20" height="26" rx="4" fill="#CBD5E1" stroke="#334155" stroke-width="3"/>
      <line x1="922" y1="212" x2="942" y2="212" stroke="#334155" stroke-width="2.5"/>
    </g>

    <!-- Урна со снарягой (справа, видна весь диалог — Михалыч укажет на неё) -->
    <ellipse cx="859" cy="470" rx="62" ry="9" fill="#334155" opacity=".13"/>
    <g id="in-barrel-corner">
      <rect x="806" y="322" width="106" height="146" rx="10" fill="#64748B" stroke="#334155" stroke-width="4"/>
      <rect x="812" y="328" width="10" height="134" rx="5" fill="#94A3B8" opacity=".35"/>
      <rect x="886" y="328" width="20" height="134" rx="8" fill="#475569" opacity=".4"/>
      <line x1="806" y1="360" x2="912" y2="360" stroke="#475569" stroke-width="4"/>
      <line x1="806" y1="424" x2="912" y2="424" stroke="#475569" stroke-width="4"/>
      <g fill="#334155">
        <circle cx="820" cy="360" r="2.5"/><circle cx="859" cy="360" r="2.5"/><circle cx="898" cy="360" r="2.5"/>
        <circle cx="820" cy="424" r="2.5"/><circle cx="859" cy="424" r="2.5"/><circle cx="898" cy="424" r="2.5"/>
      </g>
      <path d="M812 322 Q836 300 862 314 Q884 300 906 322 Z" fill="#78716C" stroke="#334155" stroke-width="3.5"/>
      <path d="M846 312 q14 -6 26 0" fill="none" stroke="#57534E" stroke-width="4" stroke-linecap="round"/>
      <circle cx="838" cy="310" r="9" fill="#FBBF24" stroke="#334155" stroke-width="3"/>
      <rect x="832" y="306" width="12" height="5" rx="2" fill="#1E293B"/>
    </g>
      <path d="M812 322 Q836 300 862 314 Q884 300 906 322 Z" fill="#78716C" stroke="#334155" stroke-width="3.5"/>
      <circle cx="838" cy="310" r="9" fill="#FBBF24" stroke="#334155" stroke-width="3"/>
      <rect x="832" y="306" width="12" height="5" rx="2" fill="#1E293B"/>
    </g>

    <!-- Михалыч (корпус и голова — за столом): планка, значок, карман с ручкой -->
    <g id="in-mihalych">
      <path d="M520 336 L528 244 Q536 216 592 212 Q648 216 656 244 L664 336 Z" fill="#78716C" stroke="#334155" stroke-width="4"/>
      <path d="M566 224 L592 246 L618 224" fill="none" stroke="#334155" stroke-width="3.5"/>
      <path d="M592 246 L592 336" fill="none" stroke="#57534E" stroke-width="3"/>
      <g fill="#57534E" stroke="#334155" stroke-width="2">
        <circle cx="592" cy="268" r="4"/><circle cx="592" cy="292" r="4"/><circle cx="592" cy="316" r="4"/>
      </g>
      <path d="M540 240 q10 -8 22 -6 M644 240 q-10 -8 -22 -6" fill="none" stroke="#57534E" stroke-width="3" stroke-linecap="round"/>
      <g transform="rotate(4 624 260)">
        <rect x="612" y="252" width="24" height="15" rx="2" fill="#F8FAFC" stroke="#334155" stroke-width="2.5"/>
        <line x1="616" y1="257" x2="632" y2="257" stroke="#94A3B8" stroke-width="2"/>
        <line x1="616" y1="262" x2="628" y2="262" stroke="#94A3B8" stroke-width="2"/>
      </g>
      <rect x="550" y="254" width="22" height="18" rx="3" fill="#69625C" stroke="#334155" stroke-width="3"/>
      <line x1="558" y1="248" x2="558" y2="260" stroke="#EF4444" stroke-width="3" stroke-linecap="round"/>
      <g id="in-mh-head">
        <circle cx="550" cy="180" r="7" fill="#FCD9B8" stroke="#334155" stroke-width="3.5"/>
        <circle cx="634" cy="180" r="7" fill="#FCD9B8" stroke="#334155" stroke-width="3.5"/>
        <ellipse cx="592" cy="176" rx="40" ry="38" fill="#FCD9B8" stroke="#334155" stroke-width="4"/>
        <path d="M576 148 q16 -4 32 0" fill="none" stroke="#E8B48C" stroke-width="2.5" opacity=".8" stroke-linecap="round"/>
        <path d="M548 158 Q548 112 592 110 Q636 112 636 158 L636 164 L548 164 Z" fill="#FBBF24" stroke="#334155" stroke-width="4"/>
        <path d="M592 112 Q590 136 592 158" fill="none" stroke="#F59E0B" stroke-width="4" opacity=".8"/>
        <circle cx="556" cy="150" r="2.5" fill="#B45309"/>
        <circle cx="628" cy="150" r="2.5" fill="#B45309"/>
        <rect x="540" y="158" width="104" height="12" rx="6" fill="#F59E0B" stroke="#334155" stroke-width="4"/>
        <rect x="580" y="100" width="24" height="12" rx="5" fill="#F59E0B" stroke="#334155" stroke-width="3.5"/>
        <g id="in-mh-eyes">
          <circle cx="576" cy="176" r="7.5" fill="#FFFFFF" stroke="#334155" stroke-width="2.5"/>
          <circle cx="608" cy="176" r="7.5" fill="#FFFFFF" stroke="#334155" stroke-width="2.5"/>
          <circle cx="574" cy="175" r="2.8" fill="#334155"/>
          <circle cx="606" cy="175" r="2.8" fill="#334155"/>
        </g>
        <path d="M566 164 Q576 158 585 164" fill="none" stroke="#57534E" stroke-width="3.5" stroke-linecap="round"/>
        <path d="M599 164 Q608 158 618 164" fill="none" stroke="#57534E" stroke-width="3.5" stroke-linecap="round"/>
        <path d="M592 180 Q597 189 591 192" fill="none" stroke="#334155" stroke-width="3" stroke-linecap="round"/>
        <path d="M562 192 Q577 185 592 192 Q607 185 622 192 Q613 203 592 200 Q571 203 562 192 Z" fill="#57534E" stroke="#334155" stroke-width="3"/>
      </g>
    </g>

    <!-- Стол (перекрывает низ корпуса): ящики, шкафчка, табличка -->
    <ellipse cx="596" cy="458" rx="180" ry="10" fill="#334155" opacity=".12"/>
    <g id="in-desk">
      <rect x="428" y="330" width="336" height="26" rx="8" fill="#94A3B8" stroke="#334155" stroke-width="4"/>
      <line x1="432" y1="352" x2="760" y2="352" stroke="#64748B" stroke-width="3"/>
      <rect x="450" y="356" width="292" height="98" fill="#64748B" stroke="#334155" stroke-width="4"/>
      <rect x="468" y="372" width="112" height="30" rx="4" fill="#475569" stroke="#334155" stroke-width="3"/>
      <circle cx="524" cy="387" r="4" fill="#FDE047" stroke="#334155" stroke-width="2.5"/>
      <rect x="468" y="406" width="112" height="32" rx="4" fill="#475569" stroke="#334155" stroke-width="3"/>
      <circle cx="524" cy="422" r="4" fill="#FDE047" stroke="#334155" stroke-width="2.5"/>
      <rect x="600" y="372" width="120" height="66" rx="4" fill="#475569" stroke="#334155" stroke-width="3"/>
      <rect x="648" y="380" width="24" height="6" rx="3" fill="#FDE047" stroke="#334155" stroke-width="2"/>
      <rect x="596" y="336" width="88" height="16" rx="3" fill="#E2E8F0" stroke="#334155" stroke-width="3"/>
      <text x="640" y="348" text-anchor="middle" font-size="10" font-weight="900" fill="#334155" font-family="inherit">МИХАЛЫЧ</text>
    </g>

    <!-- Руки Михалыча на столе + кружка + бумаги -->
    <g id="in-mh-arms">
      <path d="M648 258 Q692 278 690 318 L664 324 Q658 292 636 278 Z" fill="#78716C" stroke="#334155" stroke-width="4"/>
      <path d="M666 312 q12 6 22 0" fill="none" stroke="#57534E" stroke-width="4" stroke-linecap="round"/>
      <circle cx="678" cy="320" r="9" fill="#FCD9B8" stroke="#334155" stroke-width="3.5"/>
      <path d="M672 322 q6 4 12 0" fill="none" stroke="#E8B48C" stroke-width="2" stroke-linecap="round"/>
      <path d="M536 258 Q498 280 502 318 L528 324 Q532 292 550 278 Z" fill="#78716C" stroke="#334155" stroke-width="4"/>
      <path d="M504 312 q12 6 24 2" fill="none" stroke="#57534E" stroke-width="4" stroke-linecap="round"/>
      <circle cx="512" cy="320" r="9" fill="#FCD9B8" stroke="#334155" stroke-width="3.5"/>
      <path d="M506 322 q6 4 12 0" fill="none" stroke="#E8B48C" stroke-width="2" stroke-linecap="round"/>
    </g>
    <g id="in-desk-items">
      <rect x="556" y="314" width="66" height="14" rx="3" fill="#FFFFFF" stroke="#334155" stroke-width="3" transform="rotate(-3 589 321)"/>
      <rect x="560" y="306" width="58" height="12" rx="3" fill="#F8FAFC" stroke="#334155" stroke-width="3" transform="rotate(2 589 312)"/>
      <rect x="630" y="320" width="34" height="5" rx="2.5" fill="#EF4444" stroke="#334155" stroke-width="2" transform="rotate(-6 647 322)"/>
      <g id="in-mug">
        <rect x="700" y="298" width="34" height="30" rx="6" fill="#93C5FD" stroke="#334155" stroke-width="4"/>
        <path d="M734 304 Q748 310 734 320" fill="none" stroke="#334155" stroke-width="4"/>
        <g id="in-steam">
          <path d="M708 290 Q704 282 710 276 Q716 270 712 262" fill="none" stroke="#94A3B8" stroke-width="3" stroke-linecap="round"/>
          <path d="M722 290 Q718 282 724 276 Q730 270 726 262" fill="none" stroke="#94A3B8" stroke-width="3" stroke-linecap="round"/>
        </g>
      </g>
    </g>

    <!-- Игрок (зелёный): заходит из двери и остаётся стоять слева -->
    <g id="in-player" class="intro-player">
      <g id="in-player-fig">
        <ellipse cx="272" cy="426" rx="34" ry="6" fill="#334155" opacity=".15"/>
        <rect x="252" y="330" width="16" height="86" rx="6" fill="#475569" stroke="#334155" stroke-width="3.5"/>
        <rect x="276" y="330" width="16" height="86" rx="6" fill="#475569" stroke="#334155" stroke-width="3.5"/>
        <rect x="246" y="410" width="26" height="14" rx="5" fill="#334155"/>
        <rect x="272" y="410" width="26" height="14" rx="5" fill="#334155"/>
        <line x1="248" y1="420" x2="270" y2="420" stroke="#1E293B" stroke-width="2.5"/>
        <line x1="274" y1="420" x2="296" y2="420" stroke="#1E293B" stroke-width="2.5"/>
        <path d="M244 336 L248 262 Q252 240 272 238 Q292 240 296 262 L300 336 Z" fill="#86EFAC" stroke="#334155" stroke-width="4"/>
        <path d="M246 262 Q238 292 242 316 L254 314 Q252 290 256 268 Z" fill="#86EFAC" stroke="#334155" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M298 262 Q306 292 302 316 L290 314 Q292 290 288 268 Z" fill="#86EFAC" stroke="#334155" stroke-width="3.5" stroke-linejoin="round"/>
        <line x1="272" y1="242" x2="272" y2="332" stroke="#334155" stroke-width="3"/>
        <path d="M246 330 h52" stroke="#4ADE80" stroke-width="2.5"/>
        <circle cx="272" cy="216" r="24" fill="#FCD9B8" stroke="#334155" stroke-width="4"/>
        <path d="M262 240 q10 6 20 0" fill="none" stroke="#4ADE80" stroke-width="3" stroke-linecap="round"/>
        <path d="M248 210 Q250 190 272 190 Q294 190 296 210 L296 214 L248 214 Z" fill="#4ADE80" stroke="#334155" stroke-width="3.5"/>
        <circle cx="272" cy="190" r="3" fill="#22C55E" stroke="#334155" stroke-width="2"/>
        <rect x="288" y="206" width="16" height="7" rx="3.5" fill="#22C55E" stroke="#334155" stroke-width="2.5"/>
        <circle cx="264" cy="220" r="2.6" fill="#334155"/>
        <circle cx="282" cy="220" r="2.6" fill="#334155"/>
        <path d="M266 230 Q272 234 278 230" fill="none" stroke="#334155" stroke-width="2.5" stroke-linecap="round"/>
      </g>
    </g>

    <!-- Чертёжная карточка для лекции (появляется поверх сцены).
         Внутренний g со смещением: карточка стоит «трибуной» по центру,
         головы Михалыча и игрока остаются.visible над ней.
         Внешний g анимирует CSS (выезд), внутренний держит позицию. -->
    <g id="in-lecture" class="intro-lecture">
     <g transform="translate(90 186)">
      <rect x="240" y="60" width="480" height="252" rx="14" fill="#1E293B" stroke="#334155" stroke-width="5"/>
      <rect x="256" y="76" width="448" height="220" rx="8" fill="none" stroke="#475569" stroke-width="2" stroke-dasharray="8 6"/>

      <!-- d1: электрод в держакe и пластина, 3.0 мм -->
      <g id="in-diagram-d1" class="intro-diagram">
        <!-- Пластина: вид сбоку, шлифовка -->
        <rect x="330" y="200" width="200" height="32" fill="#94A3B8" stroke="#E2E8F0" stroke-width="3"/>
        <line x1="336" y1="205" x2="524" y2="205" stroke="#CBD5E1" stroke-width="3" opacity=".7"/>
        <path d="M342 214 h44 M402 220 h56 M474 214 h40 M356 226 h60 M440 227 h52" stroke="#7C8BA1" stroke-width="2" opacity=".55" stroke-linecap="round"/>
        <!-- Держак с кабелем -->
        <path d="M444 126 Q472 116 490 128" fill="none" stroke="#475569" stroke-width="5" stroke-linecap="round"/>
        <rect x="416" y="120" width="28" height="18" rx="4" fill="#57534E" stroke="#E2E8F0" stroke-width="3"/>
        <circle cx="430" cy="129" r="3" fill="#94A3B8"/>
        <!-- Электрод: флюс, голый конец, сердечник -->
        <line x1="430" y1="138" x2="430" y2="188" stroke="#FDE047" stroke-width="10" stroke-linecap="round"/>
        <line x1="427" y1="142" x2="427" y2="184" stroke="#FACC15" stroke-width="1.5" opacity=".7"/>
        <line x1="433" y1="142" x2="433" y2="184" stroke="#FACC15" stroke-width="1.5" opacity=".7"/>
        <line x1="430" y1="188" x2="430" y2="199" stroke="#CBD5E1" stroke-width="6" stroke-linecap="round"/>
        <circle cx="430" cy="198" r="2" fill="#94A3B8"/>
        <!-- Размер толщины пластины -->
        <line x1="536" y1="200" x2="552" y2="200" stroke="#7DD3FC" stroke-width="2.5"/>
        <line x1="536" y1="232" x2="552" y2="232" stroke="#7DD3FC" stroke-width="2.5"/>
        <line x1="548" y1="202" x2="548" y2="230" stroke="#7DD3FC" stroke-width="3"/>
        <path d="M548 198 L544 206 L552 206 Z M548 234 L544 226 L552 226 Z" fill="#7DD3FC"/>
        <text x="560" y="222" font-size="20" font-weight="900" fill="#7DD3FC" font-family="inherit">3.0 мм</text>
        <!-- Выноска диаметра электрода -->
        <text x="336" y="156" font-size="16" font-weight="800" fill="#FDBA74" font-family="inherit">Ø 3 мм</text>
        <path d="M398 151 L423 160" fill="none" stroke="#FDBA74" stroke-width="2.5" stroke-linecap="round"/>
        <circle cx="424" cy="160" r="2.5" fill="#FDBA74"/>
        <text x="430" y="106" text-anchor="middle" font-size="17" font-weight="800" fill="#E2E8F0" font-family="inherit">Электрод = толщине металла</text>
      </g>

      <!-- d2: чиркаем как спичкой, угол, дуга -->
      <g id="in-diagram-d2" class="intro-diagram">
        <!-- Пластина -->
        <rect x="330" y="226" width="220" height="16" fill="#94A3B8" stroke="#E2E8F0" stroke-width="3"/>
        <line x1="336" y1="230" x2="544" y2="230" stroke="#CBD5E1" stroke-width="2.5" opacity=".7"/>
        <path d="M398 236 h48 M470 236 h44" stroke="#7C8BA1" stroke-width="2" opacity=".55" stroke-linecap="round"/>
        <!-- Спичка для сравнения -->
        <g transform="rotate(-4 362 221)">
          <rect x="344" y="218" width="34" height="5" rx="2.5" fill="#D97706" stroke="#334155" stroke-width="2"/>
          <circle cx="381" cy="220.5" r="4" fill="#EF4444" stroke="#334155" stroke-width="2"/>
        </g>
        <!-- Электрод под 45°, держак и кабель -->
        <path d="M368 130 Q344 120 326 130" fill="none" stroke="#475569" stroke-width="5" stroke-linecap="round"/>
        <g transform="rotate(45 380 142)">
          <rect x="366" y="124" width="28" height="18" rx="4" fill="#57534E" stroke="#E2E8F0" stroke-width="3"/>
          <circle cx="380" cy="133" r="3" fill="#94A3B8"/>
        </g>
        <line x1="382" y1="146" x2="440" y2="204" stroke="#FDE047" stroke-width="9" stroke-linecap="round"/>
        <line x1="440" y1="204" x2="451" y2="215" stroke="#CBD5E1" stroke-width="5" stroke-linecap="round"/>
        <!-- Вспышка дуги и искры -->
        <g id="in-arc-star">
          <circle cx="453" cy="220" r="6" fill="#FEF9C3"/>
          <path d="M453 208 L453 214 M453 226 L453 232 M441 220 L447 220 M459 220 L465 220 M444 211 l4 4 M462 211 l-4 4 M444 229 l4 -4 M462 229 l-4 -4" stroke="#FDBA74" stroke-width="3" stroke-linecap="round"/>
        </g>
        <g fill="#FDE047">
          <circle cx="468" cy="198" r="2"/>
          <circle cx="478" cy="206" r="2"/>
          <circle cx="462" cy="190" r="1.6"/>
          <circle cx="436" cy="206" r="1.6"/>
        </g>
        <!-- Траектория чирканья -->
        <path d="M414 222 Q452 208 488 221" fill="none" stroke="#7DD3FC" stroke-width="3" stroke-dasharray="6 5" stroke-linecap="round"/>
        <path d="M492 223 L479 216 L482 228 Z" fill="#7DD3FC"/>
        <!-- Размер зазора дуги -->
        <text x="478" y="200" font-size="16" font-weight="800" fill="#7DD3FC" font-family="inherit">дуга 2–3 мм</text>
        <path d="M476 204 L459 216" fill="none" stroke="#7DD3FC" stroke-width="2.5" stroke-linecap="round"/>
        <text x="330" y="112" font-size="17" font-weight="800" fill="#E2E8F0" font-family="inherit">Чиркаем, как спичкой. Не давим!</text>
      </g>

      <!-- d3: опущенная маска и отбиваемая дуга -->
      <g id="in-diagram-d3" class="intro-diagram">
        <!-- Плечи и шея -->
        <path d="M318 252 Q360 240 402 252 L406 270 L314 270 Z" fill="#86EFAC" stroke="#E2E8F0" stroke-width="3"/>
        <rect x="348" y="228" width="24" height="20" rx="4" fill="#FCD9B8" stroke="#E2E8F0" stroke-width="3"/>
        <!-- Голова в опущенной маске -->
        <path d="M312 182 Q310 140 360 138 Q410 140 408 182 L408 212 Q406 236 360 238 Q314 236 312 212 Z" fill="#FBBF24" stroke="#334155" stroke-width="3.5"/>
        <rect x="322" y="170" width="76" height="30" rx="6" fill="#1E293B" stroke="#E2E8F0" stroke-width="3"/>
        <path d="M330 194 l20 -16 M340 196 l16 -13" stroke="#94A3B8" stroke-width="2.5" opacity=".55" stroke-linecap="round"/>
        <g fill="#B45309">
          <circle cx="322" cy="148" r="2.5"/><circle cx="398" cy="148" r="2.5"/>
          <circle cx="322" cy="220" r="2.5"/><circle cx="398" cy="220" r="2.5"/>
          <circle cx="350" cy="228" r="2"/><circle cx="360" cy="229" r="2"/><circle cx="370" cy="228" r="2"/>
        </g>
        <!-- Headgear с храповиком по бокам -->
        <path d="M312 184 Q294 188 290 200 M408 184 Q426 188 430 200" fill="none" stroke="#57534E" stroke-width="5" stroke-linecap="round"/>
        <circle cx="290" cy="202" r="6" fill="#57534E" stroke="#E2E8F0" stroke-width="2.5"/>
        <circle cx="430" cy="202" r="6" fill="#57534E" stroke="#E2E8F0" stroke-width="2.5"/>
        <!-- Дуга: звёзды, ореол и зигзаги, отбиваемые от визора -->
        <g fill="#FDE047">
          <path d="M492 140 L497 154 L511 159 L497 164 L492 178 L487 164 L473 159 L487 154 Z"/>
          <path d="M540 176 L544 186 L554 190 L544 194 L540 204 L536 194 L526 190 L536 186 Z"/>
          <path d="M508 216 L511 224 L519 227 L511 230 L508 238 L505 230 L497 227 L505 224 Z"/>
        </g>
        <circle cx="492" cy="159" r="18" fill="none" stroke="#FDE047" stroke-width="2.5" opacity=".5" stroke-dasharray="5 6"/>
        <path d="M470 162 L452 170 L462 178 L444 186 M524 190 L506 196 L514 204 L498 210 M496 226 L480 230 L488 236 L474 240" fill="none" stroke="#FDE047" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="414" cy="186" r="3.5" fill="#FDE047"/>
        <text x="440" y="112" text-anchor="middle" font-size="17" font-weight="800" fill="#E2E8F0" font-family="inherit">Без маски к дуге — нельзя!</text>
      </g>

      <!-- d4: шов «ёлочкой» -->
      <g id="in-diagram-d4" class="intro-diagram">
        <rect x="320" y="212" width="240" height="16" fill="#94A3B8" stroke="#E2E8F0" stroke-width="3"/>
        <path d="M330 212 Q345 190 360 212 Q375 190 390 212 Q405 190 420 212 Q435 190 450 212 Q465 190 480 212 Q495 190 510 212 Q525 190 540 212" fill="none" stroke="#FDE047" stroke-width="6" stroke-linecap="round"/>
        <path d="M560 170 L560 208 M560 208 L552 196 M560 208 L568 196" fill="none" stroke="#7DD3FC" stroke-width="3.5" stroke-linecap="round"/>
        <text x="440" y="112" text-anchor="middle" font-size="17" font-weight="800" fill="#E2E8F0" font-family="inherit">Ведём «ёлочкой», не задерживаемся</text>
      </g>
     </g>
    </g>
  </g>`,

  /* ---- Урна со снарягой: крупный план ---- */
  barrel: `
  <g id="in-scene-barrel" class="intro-scene">
    <rect x="0" y="0" width="960" height="432" fill="#FEF3C7"/>
    <rect x="0" y="432" width="960" height="108" fill="#D6D3D1"/>
    <line x1="0" y1="432" x2="960" y2="432" stroke="#A8A29E" stroke-width="4"/>
    <!-- Пятно света из окна -->
    <polygon points="620,432 900,432 950,300 660,300" fill="#FDE68A" opacity=".25"/>
    <!-- Тень бака на полу -->
    <ellipse cx="420" cy="476" rx="190" ry="15" fill="#334155" opacity=".13"/>

    <!-- Бак: детализированный, с трафаретом МУСОР -->
    <g id="in-barrel-big">
      <rect x="280" y="170" width="280" height="300" rx="18" fill="#64748B" stroke="#334155" stroke-width="5"/>
      <!-- Тонировка: подсветка слева, тень справа -->
      <rect x="292" y="184" width="24" height="272" rx="12" fill="#94A3B8" opacity=".45"/>
      <rect x="508" y="184" width="40" height="272" rx="14" fill="#475569" opacity=".5"/>
      <!-- Вмятина -->
      <polygon points="498,302 540,288 548,330 510,344" fill="#475569" opacity=".35"/>
      <!-- Обручи с заклёпками -->
      <rect x="280" y="222" width="280" height="20" fill="#475569" stroke="#334155" stroke-width="3.5"/>
      <rect x="280" y="424" width="280" height="20" fill="#475569" stroke="#334155" stroke-width="3.5"/>
      <g fill="#334155">
        <circle cx="306" cy="232" r="3"/><circle cx="352" cy="232" r="3"/><circle cx="398" cy="232" r="3"/>
        <circle cx="444" cy="232" r="3"/><circle cx="490" cy="232" r="3"/><circle cx="534" cy="232" r="3"/>
        <circle cx="306" cy="434" r="3"/><circle cx="352" cy="434" r="3"/><circle cx="398" cy="434" r="3"/>
        <circle cx="444" cy="434" r="3"/><circle cx="490" cy="434" r="3"/><circle cx="534" cy="434" r="3"/>
      </g>
      <!-- Трафаретная надпись -->
      <text x="420" y="406" text-anchor="middle" font-size="36" font-weight="900" letter-spacing="10"
            fill="#E2E8F0" opacity=".85" font-family="inherit" transform="rotate(-2 420 406)">МУСОР</text>
      <!-- Ржавчина и потёки -->
      <ellipse cx="318" cy="270" rx="14" ry="9" fill="#B45309" opacity=".4"/>
      <ellipse cx="526" cy="378" rx="16" ry="10" fill="#B45309" opacity=".45"/>
      <path d="M526 386 q4 14 -2 26" fill="none" stroke="#B45309" stroke-width="4" opacity=".4" stroke-linecap="round"/>
      <ellipse cx="302" cy="452" rx="12" ry="7" fill="#92400E" opacity=".35"/>
    </g>

    <!-- Хлам из-за края бака: уголок -->
    <g id="in-barrel-scrap">
      <polygon points="336,178 318,96 332,92 350,172" fill="#94A3B8" stroke="#334155" stroke-width="3.5" stroke-linejoin="round"/>
    </g>

    <!-- Верхний край бака -->
    <ellipse cx="420" cy="172" rx="140" ry="26" fill="#94A3B8" stroke="#334155" stroke-width="5"/>
    <ellipse cx="420" cy="172" rx="118" ry="19" fill="#334155"/>
    <ellipse cx="420" cy="174" rx="118" ry="17" fill="#1E293B"/>

    <!-- Обтирка, торчит из горловины -->
    <g id="in-barrel-rag">
      <path d="M356 176 q-8 -30 8 -38 q10 -6 18 2 q10 -8 16 2 q8 12 -2 34 Z" fill="#E7E5E4" stroke="#334155" stroke-width="3" stroke-linejoin="round"/>
      <path d="M364 148 q6 10 4 24 M380 146 q-4 12 -2 26" fill="none" stroke="#A8A29E" stroke-width="2.5" stroke-linecap="round"/>
    </g>

    <!-- Маска сварщика, надвинута на край -->
    <g id="in-barrel-mask" transform="rotate(7 470 140)">
      <path d="M432 128 q-14 10 -12 26" fill="none" stroke="#57534E" stroke-width="5" stroke-linecap="round"/>
      <rect x="428" y="104" width="96" height="70" rx="12" fill="#FBBF24" stroke="#334155" stroke-width="4.5"/>
      <rect x="442" y="122" width="68" height="26" rx="6" fill="#1E293B" stroke="#334155" stroke-width="3"/>
      <path d="M448 142 l18 -14 M456 144 l14 -11" stroke="#94A3B8" stroke-width="2.5" opacity=".55" stroke-linecap="round"/>
      <rect x="460" y="90" width="30" height="15" rx="6" fill="#F59E0B" stroke="#334155" stroke-width="3.5"/>
      <circle cx="436" cy="166" r="3" fill="#B45309" opacity=".7"/>
    </g>

    <!-- Спецовка: детализированная, дырявая, свисает с края -->
    <g id="in-suit">
      <!-- Левый рукав, свисает сбоку бака -->
      <path d="M302 182 q-26 34 -22 78 q2 26 14 40 l26 -10 q-10 -26 -8 -52 q2 -28 12 -50 Z" fill="#8A7A68" stroke="#334155" stroke-width="4" stroke-linejoin="round"/>
      <rect x="278" y="292" width="30" height="14" rx="5" fill="#57534E" stroke="#334155" stroke-width="3" transform="rotate(-14 293 299)"/>
      <!-- Правый рукав, короче -->
      <path d="M416 184 q22 30 20 66 q-2 22 -12 34 l-22 -8 q10 -22 8 -46 q-2 -24 -10 -42 Z" fill="#8A7A68" stroke="#334155" stroke-width="4" stroke-linejoin="round"/>
      <rect x="404" y="276" width="26" height="13" rx="5" fill="#57534E" stroke="#334155" stroke-width="3" transform="rotate(12 417 282)"/>
      <!-- Вороте, закинутое на край -->
      <path d="M300 176 q60 -26 122 0 q-16 22 -61 24 q-45 -2 -61 -24 Z" fill="#57534E" stroke="#334155" stroke-width="4" stroke-linejoin="round"/>
      <!-- Основное полотно туловища -->
      <path d="M304 186 q-14 60 -6 122 q6 48 22 74 q30 10 62 2 q26 -6 34 -14 q10 -52 4 -104 q-6 -50 -14 -80 Z" fill="#8A7A68" stroke="#334155" stroke-width="4.5" stroke-linejoin="round"/>
      <!-- Потёртости и копоть -->
      <ellipse cx="330" cy="210" rx="16" ry="10" fill="#44403C" opacity=".3"/>
      <ellipse cx="392" cy="352" rx="20" ry="12" fill="#44403C" opacity=".28"/>
      <path d="M312 300 q10 6 22 4 M398 236 q8 8 6 18" fill="none" stroke="#6B5D4F" stroke-width="2.5" opacity=".7" stroke-linecap="round"/>
      <!-- Планка с пуговицами -->
      <path d="M356 190 q4 90 0 186" fill="none" stroke="#57534E" stroke-width="3"/>
      <g fill="#D6D3D1" stroke="#334155" stroke-width="2">
        <circle cx="356" cy="214" r="4"/><circle cx="357" cy="254" r="4"/><circle cx="357" cy="294" r="4"/><circle cx="356" cy="334" r="4"/>
      </g>
      <!-- Нагрудные карманы с клапанами -->
      <g>
        <rect x="316" y="220" width="30" height="30" rx="4" fill="#7A6A58" stroke="#334155" stroke-width="3"/>
        <rect x="314" y="214" width="34" height="12" rx="4" fill="#6B5D4F" stroke="#334155" stroke-width="3"/>
        <circle cx="331" cy="220" r="2.5" fill="#D6D3D1" stroke="#334155" stroke-width="1.5"/>
        <rect x="368" y="220" width="30" height="30" rx="4" fill="#7A6A58" stroke="#334155" stroke-width="3"/>
        <rect x="366" y="214" width="34" height="12" rx="4" fill="#6B5D4F" stroke="#334155" stroke-width="3"/>
        <circle cx="383" cy="220" r="2.5" fill="#D6D3D1" stroke="#334155" stroke-width="1.5"/>
      </g>
      <!-- Нашивной знак с обстрочкой -->
      <rect x="318" y="262" width="30" height="20" rx="3" fill="#D6D3D1" stroke="#334155" stroke-width="2.5" transform="rotate(-5 333 272)"/>
      <rect x="322" y="266" width="22" height="12" rx="2" fill="none" stroke="#94A3B8" stroke-width="1.5" stroke-dasharray="3 3" transform="rotate(-5 333 272)"/>
      <!-- Прожоги: обугленные кольца + дырки + нитки -->
      <g>
        <circle cx="332" cy="316" r="14" fill="#7C2D12" opacity=".55"/>
        <circle cx="332" cy="316" r="9" fill="#1E293B" stroke="#92400E" stroke-width="3.5"/>
        <path d="M325 324 q-6 8 -4 14 M338 325 q4 8 2 13" fill="none" stroke="#57534E" stroke-width="2" stroke-linecap="round"/>
        <circle cx="388" cy="300" r="10" fill="#7C2D12" opacity=".5"/>
        <circle cx="388" cy="300" r="6" fill="#1E293B" stroke="#92400E" stroke-width="3"/>
        <circle cx="348" cy="356" r="11" fill="#7C2D12" opacity=".5"/>
        <circle cx="348" cy="356" r="7" fill="#1E293B" stroke="#92400E" stroke-width="3"/>
        <path d="M342 364 q-4 8 -2 12" fill="none" stroke="#57534E" stroke-width="2" stroke-linecap="round"/>
        <circle cx="398" cy="252" r="7" fill="#7C2D12" opacity=".5"/>
        <circle cx="398" cy="252" r="4" fill="#1E293B" stroke="#92400E" stroke-width="2.5"/>
        <circle cx="312" cy="352" r="8" fill="#7C2D12" opacity=".5"/>
        <circle cx="312" cy="352" r="5" fill="#1E293B" stroke="#92400E" stroke-width="2.5"/>
        <circle cx="372" cy="206" r="6" fill="#7C2D12" opacity=".5"/>
        <circle cx="372" cy="206" r="3.5" fill="#1E293B" stroke="#92400E" stroke-width="2.5"/>
      </g>
      <!-- Рваный подол с нитками -->
      <path d="M320 382 l8 -8 l8 8 l8 -8 l8 8 l8 -8 l8 8 l8 -8 l8 8" fill="none" stroke="#57534E" stroke-width="3" stroke-linejoin="round"/>
      <path d="M330 384 q-2 10 2 16 M366 386 q2 10 -2 15 M398 382 q4 8 2 14" fill="none" stroke="#57534E" stroke-width="2" stroke-linecap="round"/>
    </g>

    <!-- Краги лежат на полу слева от бака: ладонь, палец, манжета -->
    <g id="in-barrel-gloves">
      <!-- задняя крага -->
      <path d="M222 448 q-4 -14 10 -18 q16 -4 26 6 q8 10 0 20 q-10 12 -24 8 q-12 -4 -12 -16 Z" fill="#B45309" stroke="#334155" stroke-width="4" stroke-linejoin="round"/>
      <path d="M246 442 q10 -8 18 -2 q6 6 0 12 q-6 6 -14 4" fill="#B45309" stroke="#334155" stroke-width="3.5" stroke-linejoin="round"/>
      <!-- передняя крага -->
      <path d="M204 452 q-20 -4 -32 4 q-8 8 -2 16 q8 8 28 6 l30 -2 q14 -2 14 -14 q0 -12 -14 -14 Z" fill="#A16207" stroke="#334155" stroke-width="4" stroke-linejoin="round"/>
      <path d="M198 446 q4 -12 16 -10 q10 2 8 12 q-2 8 -12 8" fill="#A16207" stroke="#334155" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M186 458 q8 4 18 4 M190 466 q8 4 16 3" fill="none" stroke="#713F12" stroke-width="2.5" stroke-linecap="round"/>
      <rect x="232" y="450" width="24" height="14" rx="5" fill="#713F12" stroke="#334155" stroke-width="3" transform="rotate(6 244 457)"/>
    </g>

    <!-- Отбивочный молоток, воткнут в край -->
    <g id="in-barrel-hammer" transform="rotate(34 560 150)">
      <rect x="552" y="96" width="14" height="76" rx="6" fill="#A16207" stroke="#334155" stroke-width="3.5"/>
      <rect x="536" y="82" width="46" height="18" rx="5" fill="#78716C" stroke="#334155" stroke-width="3.5"/>
      <path d="M582 91 l14 -6 l-2 12 Z" fill="#78716C" stroke="#334155" stroke-width="3" stroke-linejoin="round"/>
    </g>

    <!-- Труба, прислонена к баку справа -->
    <g id="in-barrel-pipe" transform="rotate(-10 580 420)">
      <rect x="566" y="352" width="26" height="118" rx="6" fill="#64748B" stroke="#334155" stroke-width="3.5"/>
      <ellipse cx="579" cy="354" rx="12" ry="5" fill="#1E293B" stroke="#334155" stroke-width="3"/>
    </g>

    <!-- Резиновый сапог у основания бака -->
    <g id="in-barrel-boot">
      <path d="M596 470 q-4 -26 6 -40 l26 2 q8 16 24 20 q14 4 14 12 q0 8 -12 8 l-46 0 q-10 0 -12 -2 Z" fill="#57534E" stroke="#334155" stroke-width="4" stroke-linejoin="round"/>
      <path d="M596 462 l68 0" stroke="#334155" stroke-width="3"/>
      <path d="M604 434 q10 4 20 4" fill="none" stroke="#44403C" stroke-width="2.5" opacity=".8"/>
    </g>

    <!-- Мухи: три, с крыльями -->
    <g id="in-flies">
      <g transform="translate(352 84)">
        <g class="fly fly-a">
          <ellipse cx="0" cy="0" rx="5" ry="3.5" fill="#334155"/>
          <circle cx="-5.5" cy="-1" r="2.6" fill="#334155"/>
          <ellipse cx="0" cy="-4.5" rx="5" ry="2.2" fill="#94A3B8" opacity=".65" transform="rotate(-20)"/>
          <ellipse cx="4" cy="-4.5" rx="5" ry="2.2" fill="#94A3B8" opacity=".65" transform="rotate(16 4 -4.5)"/>
        </g>
      </g>
      <g transform="translate(472 64)">
        <g class="fly fly-b">
          <ellipse cx="0" cy="0" rx="4.4" ry="3" fill="#334155"/>
          <circle cx="-5" cy="-1" r="2.3" fill="#334155"/>
          <ellipse cx="0" cy="-4" rx="4.4" ry="2" fill="#94A3B8" opacity=".65" transform="rotate(-20)"/>
          <ellipse cx="3.6" cy="-4" rx="4.4" ry="2" fill="#94A3B8" opacity=".65" transform="rotate(16 3.6 -4)"/>
        </g>
      </g>
      <g transform="translate(528 112)">
        <g class="fly fly-c">
          <ellipse cx="0" cy="0" rx="4" ry="2.8" fill="#334155"/>
          <circle cx="-4.6" cy="-1" r="2.1" fill="#334155"/>
          <ellipse cx="0" cy="-3.6" rx="4" ry="1.8" fill="#94A3B8" opacity=".65" transform="rotate(-20)"/>
          <ellipse cx="3.2" cy="-3.6" rx="4" ry="1.8" fill="#94A3B8" opacity=".65" transform="rotate(16 3.2 -3.6)"/>
        </g>
      </g>
    </g>

    <!-- Чётко проработанная указывающая рука Михалыча -->
    <g id="in-point-arm">
      <!-- Рукав тунники -->
      <path d="M960 288 Q872 270 806 248 L792 292 Q862 320 950 340 Z" fill="#78716C" stroke="#334155" stroke-width="4" stroke-linejoin="round"/>
      <path d="M880 276 q10 14 8 30 M912 284 q8 12 8 26" fill="none" stroke="#57534E" stroke-width="2.5" opacity=".7" stroke-linecap="round"/>
      <!-- Манжета -->
      <rect x="776" y="240" width="26" height="52" rx="8" fill="#57534E" stroke="#334155" stroke-width="3.5" transform="rotate(-16 789 266)"/>
      <!-- Кисть: ладонь, вытянутый указательный, сжатые пальцы, большой палец -->
      <path d="M742 252 q-4 -12 6 -16 q8 -3 14 2 l16 -2 q12 0 14 10 q2 12 -6 20 l-4 16 q-2 10 -12 10 l-18 0 q-10 0 -12 -10 Z" fill="#FCD9B8" stroke="#334155" stroke-width="4" stroke-linejoin="round"/>
      <path d="M748 250 q-24 -8 -42 -4 q-8 2 -8 8 q0 6 8 7 q18 3 40 8 Z" fill="#FCD9B8" stroke="#334155" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M742 272 q8 6 16 2 M744 282 q8 6 16 2 M748 292 q7 5 14 2" fill="none" stroke="#334155" stroke-width="3" stroke-linecap="round"/>
      <path d="M760 246 q10 -8 18 -4 q6 4 2 10 q-4 6 -12 6" fill="#FCD9B8" stroke="#334155" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M752 262 q6 4 12 2" fill="none" stroke="#E8B48C" stroke-width="2.5" stroke-linecap="round"/>
    </g>
  </g>`,

  /* ---- Коридор: уходишь... «СТОЙ!» ---- */
  walk: `
  <g id="in-scene-walk" class="intro-scene">
    <rect x="0" y="0" width="960" height="432" fill="#FEF3C7"/>
    <rect x="0" y="432" width="960" height="108" fill="#D6D3D1"/>
    <line x1="0" y1="432" x2="960" y2="432" stroke="#A8A29E" stroke-width="4"/>
    <!-- Плинтур и швы линолеума -->
    <rect x="0" y="418" width="960" height="14" fill="#E7D8A8"/>
    <line x1="0" y1="418" x2="960" y2="418" stroke="#D9C98F" stroke-width="3"/>
    <line x1="0" y1="468" x2="960" y2="468" stroke="#C9C4BE" stroke-width="3" opacity=".7"/>
    <line x1="0" y1="502" x2="960" y2="502" stroke="#C9C4BE" stroke-width="3" opacity=".7"/>
    <path d="M320 486 q14 4 28 0 M600 512 q12 4 24 0 M140 520 q10 3 20 0" fill="none" stroke="#BFBAB4" stroke-width="3" opacity=".6" stroke-linecap="round"/>
    <!-- Пятна и трещина на стене -->
    <ellipse cx="760" cy="410" rx="26" ry="8" fill="#D9C98F" opacity=".35"/>
    <ellipse cx="240" cy="414" rx="18" ry="6" fill="#D9C98F" opacity=".3"/>
    <path d="M520 300 l10 14 l-6 10 l8 12" fill="none" stroke="#D9C98F" stroke-width="3" opacity=".5" stroke-linecap="round"/>

    <!-- Труба вдоль стены -->
    <g id="in-walk-pipe">
      <rect x="200" y="84" width="580" height="12" rx="6" fill="#94A3B8" stroke="#334155" stroke-width="3"/>
      <g fill="#64748B" stroke="#334155" stroke-width="2.5">
        <rect x="268" y="80" width="10" height="20" rx="3"/>
        <rect x="452" y="80" width="10" height="20" rx="3"/>
        <rect x="636" y="80" width="10" height="20" rx="3"/>
      </g>
    </g>

    <!-- Потолочные лампы с конусами света -->
    <g id="in-walk-lamps">
      <g>
        <rect x="296" y="0" width="8" height="34" fill="#64748B"/>
        <rect x="255" y="34" width="90" height="14" rx="5" fill="#E2E8F0" stroke="#334155" stroke-width="3"/>
        <rect x="263" y="40" width="74" height="5" rx="2.5" fill="#FDE047"/>
        <polygon points="259,48 341,48 396,432 204,432" fill="#FDE047" opacity=".10"/>
        <ellipse cx="300" cy="470" rx="110" ry="13" fill="#FDE047" opacity=".12"/>
      </g>
      <g>
        <rect x="636" y="0" width="8" height="34" fill="#64748B"/>
        <rect x="595" y="34" width="90" height="14" rx="5" fill="#E2E8F0" stroke="#334155" stroke-width="3"/>
        <rect x="603" y="40" width="74" height="5" rx="2.5" fill="#FDE047"/>
        <polygon points="599,48 681,48 736,432 544,432" fill="#FDE047" opacity=".10"/>
        <ellipse cx="640" cy="470" rx="110" ry="13" fill="#FDE047" opacity=".12"/>
      </g>
    </g>

    <!-- Стенные принадлежности: щиток, огнетушитель, доска, плакат, часы -->
    <g id="in-walk-wallgear">
      <rect x="250" y="140" width="64" height="88" rx="6" fill="#94A3B8" stroke="#334155" stroke-width="4"/>
      <line x1="282" y1="140" x2="282" y2="228" stroke="#64748B" stroke-width="3"/>
      <circle cx="266" cy="162" r="4" fill="#334155"/>
      <circle cx="266" cy="180" r="4" fill="#EF4444"/>
      <circle cx="298" cy="162" r="4" fill="#334155"/>
      <path d="M298 196 l10 18 l-20 0 Z" fill="#FDE047" stroke="#334155" stroke-width="2.5" stroke-linejoin="round"/>
      <rect x="296.5" y="202" width="3" height="7" rx="1.5" fill="#334155"/>
      <g id="in-walk-ext">
        <rect x="344" y="252" width="26" height="56" rx="10" fill="#EF4444" stroke="#334155" stroke-width="4"/>
        <rect x="348" y="272" width="18" height="14" rx="2" fill="#F8FAFC" stroke="#334155" stroke-width="2"/>
        <rect x="352" y="240" width="10" height="12" rx="3" fill="#57534E" stroke="#334155" stroke-width="2.5"/>
        <path d="M362 244 q16 2 14 18 q-2 12 -10 14" fill="none" stroke="#334155" stroke-width="4" stroke-linecap="round"/>
      </g>
      <rect x="430" y="130" width="110" height="80" rx="6" fill="#D6D3D1" stroke="#334155" stroke-width="4"/>
      <rect x="440" y="140" width="40" height="52" rx="2" fill="#F8FAFC" stroke="#94A3B8" stroke-width="2.5" transform="rotate(-2 460 166)"/>
      <rect x="488" y="142" width="40" height="50" rx="2" fill="#FEF3C7" stroke="#94A3B8" stroke-width="2.5" transform="rotate(2 508 167)"/>
      <circle cx="460" cy="142" r="3" fill="#EF4444"/>
      <circle cx="508" cy="144" r="3" fill="#3B82F6"/>
      <rect x="576" y="136" width="76" height="96" rx="4" fill="#FFFFFF" stroke="#334155" stroke-width="3"/>
      <path d="M596 178 Q596 156 614 156 Q632 156 632 178 Z" fill="#FBBF24" stroke="#334155" stroke-width="2.5"/>
      <rect x="590" y="178" width="48" height="7" rx="3.5" fill="#F59E0B" stroke="#334155" stroke-width="2.5"/>
      <text x="614" y="202" text-anchor="middle" font-size="11" font-weight="900" fill="#334155" font-family="inherit">НАДЕНЬ</text>
      <text x="614" y="216" text-anchor="middle" font-size="11" font-weight="900" fill="#334155" font-family="inherit">КАСКУ!</text>
      <circle cx="706" cy="122" r="22" fill="#FFFFFF" stroke="#334155" stroke-width="4"/>
      <line x1="706" y1="122" x2="706" y2="108" stroke="#334155" stroke-width="3" stroke-linecap="round"/>
      <line x1="706" y1="122" x2="716" y2="126" stroke="#334155" stroke-width="3" stroke-linecap="round"/>
      <circle cx="706" cy="122" r="2.5" fill="#EF4444"/>
    </g>

    <!-- Край кабинета слева: стол, papers, банка, стул и Михалыч -->
    <g id="in-walk-office">
      <rect x="74" y="246" width="58" height="64" rx="10" fill="#57534E" stroke="#334155" stroke-width="4"/>
      <rect x="-40" y="300" width="240" height="22" rx="8" fill="#94A3B8" stroke="#334155" stroke-width="4"/>
      <rect x="-20" y="322" width="200" height="110" fill="#64748B" stroke="#334155" stroke-width="4"/>
      <rect x="30" y="344" width="70" height="52" rx="4" fill="#475569" stroke="#334155" stroke-width="3.5"/>
      <circle cx="65" cy="370" r="4" fill="#FDE047" stroke="#334155" stroke-width="2"/>
      <rect x="52" y="290" width="44" height="10" rx="2" fill="#F8FAFC" stroke="#334155" stroke-width="3"/>
      <rect x="58" y="282" width="36" height="8" rx="2" fill="#E2E8F0" stroke="#334155" stroke-width="2.5"/>
      <g>
        <line x1="146" y1="270" x2="146" y2="286" stroke="#334155" stroke-width="3"/>
        <line x1="151" y1="266" x2="151" y2="286" stroke="#334155" stroke-width="3"/>
        <line x1="156" y1="272" x2="156" y2="286" stroke="#334155" stroke-width="3"/>
        <rect x="140" y="284" width="22" height="16" rx="3" fill="#94A3B8" stroke="#334155" stroke-width="3"/>
      </g>
      <g transform="translate(-262 102) scale(.62)">
        <path d="M520 336 L528 244 Q536 216 592 212 Q648 216 656 244 L664 336 Z" fill="#78716C" stroke="#334155" stroke-width="4"/>
        <ellipse cx="592" cy="176" rx="40" ry="38" fill="#FCD9B8" stroke="#334155" stroke-width="4"/>
        <path d="M548 158 Q548 112 592 110 Q636 112 636 158 L636 164 L548 164 Z" fill="#FBBF24" stroke="#334155" stroke-width="4"/>
        <rect x="540" y="158" width="104" height="12" rx="6" fill="#F59E0B" stroke="#334155" stroke-width="4"/>
        <circle cx="576" cy="176" r="7.5" fill="#FFFFFF" stroke="#334155" stroke-width="2.5"/>
        <circle cx="608" cy="176" r="7.5" fill="#FFFFFF" stroke="#334155" stroke-width="2.5"/>
        <circle cx="574" cy="175" r="2.8" fill="#334155"/>
        <circle cx="606" cy="175" r="2.8" fill="#334155"/>
        <path d="M562 192 Q577 185 592 192 Q607 185 622 192 Q613 203 592 200 Q571 203 562 192 Z" fill="#57534E" stroke="#334155" stroke-width="3"/>
      </g>
    </g>

    <!-- Дверь выхода справа: окошко, ручка-рычаг, порожок -->
    <g id="in-exit-door">
      <rect x="800" y="118" width="130" height="314" rx="8" fill="#57534E" stroke="#334155" stroke-width="5"/>
      <rect x="810" y="128" width="110" height="294" rx="5" fill="#B45309" stroke="#334155" stroke-width="4"/>
      <rect x="830" y="150" width="70" height="42" rx="4" fill="#BFDBFE" opacity=".85" stroke="#334155" stroke-width="3"/>
      <line x1="865" y1="150" x2="865" y2="192" stroke="#334155" stroke-width="2.5"/>
      <line x1="830" y1="171" x2="900" y2="171" stroke="#334155" stroke-width="2.5"/>
      <rect x="812" y="382" width="106" height="40" rx="4" fill="#92400E" opacity=".55"/>
      <circle cx="826" cy="286" r="8" fill="#FDE047" stroke="#334155" stroke-width="3"/>
      <rect x="826" y="282" width="26" height="8" rx="4" fill="#FDE047" stroke="#334155" stroke-width="3"/>
      <g fill="#334155">
        <circle cx="922" cy="150" r="3.5"/><circle cx="922" cy="286" r="3.5"/><circle cx="922" cy="410" r="3.5"/>
      </g>
      <rect x="812" y="86" width="106" height="30" rx="6" fill="#34D399" stroke="#334155" stroke-width="3.5"/>
      <text x="865" y="107" text-anchor="middle" font-size="15" font-weight="900" fill="#064E3B" font-family="inherit">ВЫХОД</text>
    </g>

    <!-- Игрок идёт слева направо с формкой под мышкой; тень и пылинки -->
    <g id="in-walk-player" class="intro-walk-player">
      <ellipse cx="472" cy="426" rx="36" ry="6" fill="#334155" opacity=".15"/>
      <g id="in-walk-dust" fill="#E7E5E4">
        <circle class="dust d1" cx="448" cy="418" r="5"/>
        <circle class="dust d2" cx="462" cy="422" r="4"/>
        <circle class="dust d3" cx="452" cy="414" r="3"/>
      </g>
      <g id="in-walk-fig">
        <g id="in-walk-legs">
          <rect class="leg leg-l" x="452" y="330" width="16" height="86" rx="6" fill="#475569" stroke="#334155" stroke-width="3.5"/>
          <rect class="leg leg-r" x="476" y="330" width="16" height="86" rx="6" fill="#475569" stroke="#334155" stroke-width="3.5"/>
          <rect class="foot foot-l" x="446" y="410" width="26" height="14" rx="5" fill="#334155"/>
          <rect class="foot foot-r" x="472" y="410" width="26" height="14" rx="5" fill="#334155"/>
        </g>
        <path d="M444 336 L448 262 Q452 240 472 238 Q492 240 496 262 L500 336 Z" fill="#86EFAC" stroke="#334155" stroke-width="4"/>
        <path d="M446 268 q26 6 34 2 M452 300 h40" fill="none" stroke="#4ADE80" stroke-width="2.5" opacity=".8"/>
        <!-- Рука держит формку -->
        <path d="M486 256 Q506 260 514 274 L502 284 Q492 270 482 266 Z" fill="#86EFAC" stroke="#334155" stroke-width="3.5" stroke-linejoin="round"/>
        <!-- Формка под мышкой -->
        <g id="in-carry-suit">
          <path d="M494 268 Q524 260 536 282 Q546 302 530 316 Q512 328 496 314 Z" fill="#78716C" stroke="#334155" stroke-width="3.5"/>
          <circle cx="514" cy="288" r="5" fill="#1E293B" stroke="#92400E" stroke-width="2.5"/>
          <circle cx="526" cy="304" r="4" fill="#1E293B" stroke="#92400E" stroke-width="2.5"/>
        </g>
        <circle cx="472" cy="216" r="24" fill="#FCD9B8" stroke="#334155" stroke-width="4"/>
        <path d="M448 210 Q450 190 472 190 Q494 190 496 210 L496 214 L448 214 Z" fill="#4ADE80" stroke="#334155" stroke-width="3.5"/>
        <rect x="488" y="206" width="16" height="7" rx="3.5" fill="#22C55E" stroke="#334155" stroke-width="2.5"/>
        <circle cx="464" cy="220" r="2.6" fill="#334155"/>
        <circle cx="482" cy="220" r="2.6" fill="#334155"/>
        <path d="M466 230 Q472 234 478 230" fill="none" stroke="#334155" stroke-width="2.5" stroke-linecap="round"/>
      </g>
    </g>
  </g>`,

  /* ---- Крупный план: Михалыч подмигивает (панчлайн) ---- */
  closeup: `
  <g id="in-scene-closeup" class="intro-scene">
    <!-- Лучи на фоне -->
    <g id="in-rays">
      <path d="M480 270 L440 -140 L520 -140 Z" fill="#FDE68A"/>
      <path d="M480 270 L680 -100 L740 -40 Z" fill="#FDE68A"/>
      <path d="M480 270 L880 120 L900 200 Z" fill="#FDE68A"/>
      <path d="M480 270 L900 380 L860 460 Z" fill="#FDE68A"/>
      <path d="M480 270 L700 620 L620 680 Z" fill="#FDE68A"/>
      <path d="M480 270 L420 700 L340 680 Z" fill="#FDE68A"/>
      <path d="M480 270 L180 560 L120 480 Z" fill="#FDE68A"/>
      <path d="M480 270 L60 340 L40 260 Z" fill="#FDE68A"/>
      <path d="M480 270 L80 100 L140 40 Z" fill="#FDE68A"/>
      <path d="M480 270 L260 -120 L340 -160 Z" fill="#FDE68A"/>
    </g>
    <rect x="0" y="0" width="960" height="540" fill="#FBBF24" opacity=".18"/>

    <!-- Огромная голова Михалыча -->
    <g id="in-closeup-head">
      <ellipse cx="480" cy="300" rx="170" ry="160" fill="#FCD9B8" stroke="#334155" stroke-width="6"/>
      <!-- Каска -->
      <path d="M300 240 Q300 96 480 92 Q660 96 660 240 L660 252 L300 252 Z" fill="#FBBF24" stroke="#334155" stroke-width="6"/>
      <rect x="286" y="240" width="388" height="40" rx="18" fill="#F59E0B" stroke="#334155" stroke-width="6"/>
      <rect x="440" y="72" width="80" height="34" rx="12" fill="#F59E0B" stroke="#334155" stroke-width="5"/>
      <!-- Усы -->
      <path d="M360 356 Q420 330 480 356 Q540 330 600 356 Q570 396 480 388 Q390 396 360 356 Z" fill="#57534E" stroke="#334155" stroke-width="5"/>
      <!-- Нос -->
      <path d="M480 296 Q500 330 476 340" fill="none" stroke="#334155" stroke-width="6" stroke-linecap="round"/>
      <!-- Левый глаз открыт -->
      <g id="in-cu-eye-open">
        <circle cx="410" cy="286" r="30" fill="#FFFFFF" stroke="#334155" stroke-width="5"/>
        <circle cx="418" cy="284" r="11" fill="#334155"/>
        <path d="M378 246 Q410 232 440 246" fill="none" stroke="#57534E" stroke-width="7" stroke-linecap="round"/>
      </g>
      <!-- Правой глаз подмигивает (показывается в introWink) -->
      <g id="in-cu-eye-wink" style="display:none">
        <path d="M520 288 Q550 268 580 288" fill="none" stroke="#334155" stroke-width="7" stroke-linecap="round"/>
        <path d="M520 296 Q550 306 580 296" fill="none" stroke="#334155" stroke-width="4" stroke-linecap="round" opacity=".4"/>
      </g>
      <!-- Открытый правый глаз (скрывается в introWink) -->
      <g id="in-cu-eye-open-r">
        <circle cx="550" cy="286" r="30" fill="#FFFFFF" stroke="#334155" stroke-width="5"/>
        <circle cx="558" cy="284" r="11" fill="#334155"/>
        <path d="M518 246 Q550 232 580 246" fill="none" stroke="#57534E" stroke-width="7" stroke-linecap="round"/>
      </g>
      <!-- Искорка у подмигнувшего глаза -->
      <g id="in-wink-spark" style="display:none" fill="#FDE047" stroke="#334155" stroke-width="2.5">
        <path d="M614 250 L620 266 L636 272 L620 278 L614 294 L608 278 L592 272 L608 266 Z"/>
      </g>
    </g>
  </g>`
};

/* ------------------------------------------------------------
   5. ДВИЖОК: оверлей, сцены, печать текста, биты
   ------------------------------------------------------------ */

function buildIntroOverlay(){
  destroyIntroOverlay(); // на случай повторного запуска

  const overlay = document.createElement("div");
  overlay.id = "intro-overlay";
  overlay.innerHTML =
    '<div id="intro-stage-wrap">' +
      '<svg id="intro-svg" viewBox="0 0 960 540" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' +
        INTRO_SCENES.office +
        INTRO_SCENES.barrel +
        INTRO_SCENES.walk +
        INTRO_SCENES.closeup +
      '</svg>' +
      '<div id="intro-caption" style="display:none"></div>' +
      '<div id="intro-stamp">СТОЙ!</div>' +
      '<button id="intro-skip" type="button">Пропустить ≫</button>' +
      '<div id="intro-iris"></div>' +
      '<div id="intro-endcard" style="display:none">' +
        '<div class="endcard-kicker">МИССИЯ 1</div>' +
        '<div class="endcard-title">ОБУЧЕНИЕ</div>' +
        '<div class="endcard-sub">Две пластины 3.0 мм. Держак к столу не привари.</div>' +
        '<button class="btn" id="intro-start-btn" type="button">На верстак ▶</button>' +
      '</div>' +
    '</div>' +
    '<div id="intro-panel">' +
      '<div class="intro-speaker" id="intro-speaker">Мастер Михалыч</div>' +
      '<div class="intro-text" id="intro-text"><span id="intro-line"></span><span class="intro-caret" id="intro-caret"></span></div>' +
      '<div class="intro-actions" id="intro-actions"></div>' +
    '</div>';
  document.body.appendChild(overlay);

  $("intro-skip").onclick = () => skipIntro();
  $("intro-start-btn").onclick = () => { playClick(); finishIntro(); };
  $("intro-text").onclick = () => { if(introTyping) introFinishTyping(); };

  // Esc — пропустить (как в прологе)
  introKeyHandler = e => { if(e.key === "Escape") skipIntro(); };
  document.addEventListener("keydown", introKeyHandler);

  requestAnimationFrame(() => overlay.classList.add("active"));
}

function destroyIntroOverlay(){
  const old = $("intro-overlay");
  if(old) old.remove();
  clearInterval(introTypeTimer);
  introTyping = false;
  // В браузерах id таймаутов и интервалов из одного пула, поэтому чистим обоими
  introTimers.forEach(id => { clearTimeout(id); clearInterval(id); });
  introTimers = [];
  if(introKeyHandler){
    document.removeEventListener("keydown", introKeyHandler);
    introKeyHandler = null;
  }
}

/* Переключение сцены: показываем нужную <g>, остальные скрываются */
function setIntroScene(name){
  document.querySelectorAll("#intro-svg .intro-scene").forEach(g => {
    g.classList.toggle("active", g.id === "in-scene-" + name);
  });
  // штамп «СТОЙ!» не должен переживать смену сцены
  const stamp = $("intro-stamp");
  if(stamp) stamp.classList.remove("show");
}

/* Печать реплики (как в dialogue.js): 26 мс/буква, «пиканье» через три */
function introType(text){
  const el = $("intro-line");
  clearInterval(introTypeTimer);
  introTyping = true;
  el.textContent = "";
  let i = 0;
  introTypeTimer = setInterval(() => {
    if(i < text.length){
      el.textContent += text.charAt(i);
      i++;
      if(i % 3 === 0) playTypeKey();   // клавиши печатной машинки
    }else{
      introFinishTyping();
    }
  }, 26);
}

function introFinishTyping(){
  clearInterval(introTypeTimer);
  introTyping = false;
  // Показать полный текст, если прервали на середине
  const span = $("intro-line");
  const full = span.getAttribute("data-full") || "";
  if(span.textContent !== full) span.textContent = full;
}

/* Бит «реплика»: печать + действия (кнопка «Далее», выбор, ввод имени).
   Возвращает Promise: значение выбора или null. */
function introSay(text, opts){
  opts = opts || {};
  return new Promise(resolve => {
    const actions = $("intro-actions");
    actions.innerHTML = "";
    const span = $("intro-line");
    span.setAttribute("data-full", text);
    $("intro-caret").style.display = "inline-block";

    // Схемы лекции на сцене
    if(opts.diagram){
      document.querySelectorAll(".intro-diagram").forEach(g => {
        g.style.display = (g.id === "in-diagram-" + opts.diagram) ? "" : "none";
      });
    }

    introType(text);

    const enable = () => actions.querySelectorAll("button, input").forEach(b => b.disabled = false);

    if(opts.input){
      /* Окно ввода имени: кликнул — тут же захлопнулось (шутка) */
      const box = document.createElement("div");
      box.className = "intro-input-box";
      box.innerHTML =
        '<input id="intro-name" type="text" maxlength="24" placeholder="Твоё имя..." autocomplete="off">' +
        '<button class="btn small" id="intro-name-btn" type="button" disabled>Представиться</button>';
      actions.appendChild(box);
      const input = $("intro-name");
      const btn = $("intro-name-btn");
      let slammed = false;
      const slam = () => {
        if(slammed) return;
        slammed = true;
        playClick();
        resolve(null);
      };
      input.addEventListener("click", slam);   // кликнул по полю — окно уже закрыто
      input.addEventListener("keydown", slam); // и нажатие клавиши тоже
      btn.onclick = slam;
      introTypeThenEnable(() => { btn.disabled = false; });
    }else if(opts.choices){
      const row = document.createElement("div");
      row.className = "intro-choices";
      opts.choices.forEach(ch => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn small" + (ch.value === "no" ? " secondary" : "");
        b.textContent = ch.label;
        b.disabled = true;
        b.onclick = () => { playClick(); resolve(ch.value); };
        row.appendChild(b);
      });
      actions.appendChild(row);
      introTypeThenEnable(enable);
    }else{
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn small";
      b.textContent = opts.nextLabel || "Далее ▶";
      b.disabled = true;
      b.onclick = () => { playClick(); resolve(null); };
      actions.appendChild(b);
      introTypeThenEnable(enable);
    }

    function introTypeThenEnable(fn){
      // Кнопки включаются, когда реплика допечатана
      const check = setInterval(() => {
        if(!introTyping){ clearInterval(check); fn(); }
      }, 120);
      introTimers.push(check);
    }
  });
}

/* Бит «титр»: Narration-плашка сверху сцены, авто-далее по таймеру */
function introCaption(text, ms){
  return new Promise(resolve => {
    const cap = $("intro-caption");
    cap.textContent = "";
    cap.style.display = "block";
    cap.classList.remove("show");
    void cap.offsetWidth; // рестарт анимации
    cap.classList.add("show");
    let i = 0;
    const typer = setInterval(() => {
      if(i < text.length){
        cap.textContent += text.charAt(i); i++;
        if(i % 4 === 0) playTypeKey();   // титры тоже «печатает» машинка
      }
      else clearInterval(typer);
    }, 22);
    introTimers.push(typer);
    introAfter(ms, () => {
      cap.classList.remove("show");
      introAfter(300, resolve);
    });
    // Клик по сцене — пропустить титр досрочно
    const wrap = $("intro-stage-wrap");
    const skipper = () => {
      clearInterval(typer);
      cap.textContent = text;
      cap.classList.remove("show");
      wrap.removeEventListener("click", skipper);
      introAfter(250, resolve);
    };
    wrap.addEventListener("click", skipper);
    introTimers.push(setTimeout(() => wrap.removeEventListener("click", skipper), ms + 400));
  });
}

/* ------------------------------------------------------------
   6. ЭФФЕКТЫ СЦЕН
   ------------------------------------------------------------ */

function introDoorOpen(){
  const panel = $("in-door-panel");
  const light = $("in-door-light");
  const player = $("in-player");
  if(panel) panel.classList.add("open");
  if(light) light.classList.add("on");
  if(player) player.classList.add("entering"); // зелёный входит и встаёт у стола
  playDoorCreak();   // скрип двери с щелчком засова
}

function introSlam(){
  /* Окно ввода захлопывается: низкий удар + короткий «шорох» */
  const box = document.querySelector(".intro-input-box");
  if(box) box.classList.add("slam");
  playSlam();        // захлопывание окна: удар + дробь стёкол
  const input = $("intro-name");
  if(input) input.blur();
}

function introLectureCard(show){
  const card = $("in-lecture");
  if(card) card.classList.toggle("show", !!show);
  if(show){
    playPaperRustle();   // разворачивание чертёжной карточки
    // первая схема — d1
    document.querySelectorAll(".intro-diagram").forEach(g => { g.style.display = "none"; });
    const d1 = $("in-diagram-d1");
    if(d1) d1.style.display = "";
  }
}

function introWalkStop(){
  /* Шагаешь → «СТОЙ!» → тряска → оборачиваешься */
  const player = $("in-walk-player");
  const fig = $("in-walk-fig");
  const stamp = $("intro-stamp");
  const wrap = $("intro-stage-wrap");

  if(player) player.classList.add("walking");
  // шаги по коридору: три шага за полторы секунды
  introAfter(120, () => playFootstep(380));
  introAfter(560, () => playFootstep(460));
  introAfter(1000, () => playFootstep(540));
  introAfter(1500, () => {
    // СТОЙ!: шаг замораживается на середине коридора
    if(stamp) stamp.classList.add("show");
    if(wrap) wrap.classList.add("shake");
    playStamp();         // тяжёлый штамп «СТОЙ!»
    if(player) player.classList.add("stopped"); // .walking остаётся — позиция держится
    introAfter(700, () => { if(stamp) stamp.classList.remove("show"); });
    introAfter(900, () => {
      if(wrap) wrap.classList.remove("shake");
      // Оборот: фигура разворачивается к Михалычу
      if(fig) fig.classList.add("turned");
      playTurnSwish();   // свист-взмах оборота
    });
  });
}

function introWink(){
  /* Крупный план: правый глаз закрывается (подмигивание) + искра + динь */
  const openR = $("in-cu-eye-open-r");
  const wink = $("in-cu-eye-wink");
  const spark = $("in-wink-spark");
  if(openR) openR.style.display = "none";
  if(wink) wink.style.display = "";
  introAfter(260, () => {
    if(spark) spark.style.display = "";
    playWinkSparkle();   // искра + восходящий блик + «динь»
  });
}

function introIrisOut(){
  const iris = $("intro-iris");
  if(iris) iris.classList.add("run");
  playIrisOut();         // диафрагма захлопывается
}

function introShowEndCard(){
  const card = $("intro-endcard");
  const skip = $("intro-skip");
  const panel = $("intro-panel");
  if(skip) skip.style.display = "none";
  if(panel) panel.classList.add("gone"); // реплика последняя — панель убираем под iris-out
  if(card){
    card.style.display = "flex";
    requestAnimationFrame(() => card.classList.add("show"));
  }
}

/* ------------------------------------------------------------
   7. ЗАВЕРШЕНИЕ И ПРОПУСК
   ------------------------------------------------------------ */

function finishIntro(){
  if(!introMission) return;
  const mission = introMission;
  introRun++;            // обрываем все цепочки битов
  introAbort = true;
  officeAmbienceStop();  // кабинет покидаем — часы замолкают
  destroyIntroOverlay();
  save.introM1Seen = true;
  persist();
  introMission = null;
  openPrep(mission);     // миссия начинается: верстак подготовки
}

function skipIntro(){
  if(!introMission) return;
  playClick();
  finishIntro();
}
