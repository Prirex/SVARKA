"use strict";

/* ============================================================
   ЭКРАН 3: ВЫБОР ЗАДАНИЯ
   Список нарядов-заданий; запуск диалога Михалыча.
   У каждой миссии — своя иконка; под карточками — прогресс
   и Михалыч у верстака, чтобы список не висел в пустоте.
   ============================================================ */

function buildMissionsScreen(){
  $("screen-missions").innerHTML =
    '<div class="screen-header">' +
      '<button class="btn secondary small" data-goto="menu">← В меню</button>' +
      '<div class="screen-title">Наряды-задания</div>' +
      '<div class="balance-chip" style="position:static;">' +
        '<svg width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#FDE047" stroke="#334155" stroke-width="2.5"/><text x="12" y="17" text-anchor="middle" font-size="13" font-weight="900" fill="#334155">₽</text></svg>' +
        '<span id="balance-missions">1500 ₽</span>' +
      '</div>' +
    '</div>' +
    '<div class="mission-list" id="mission-list"></div>';
}

/* Иконка миссии: у каждой своя, чтобы карточки не были копиями */
function missionIcon(id){
  if(id === "m2"){
    /* Соседский забор: штакетник с остриями за лагами */
    return '<svg width="56" height="56" viewBox="0 0 80 80">' +
      '<rect x="6" y="34" width="68" height="7" rx="2" fill="#94A3B8" stroke="#334155" stroke-width="3"/>' +
      '<rect x="6" y="54" width="68" height="7" rx="2" fill="#CBD5E1" stroke="#334155" stroke-width="3"/>' +
      '<path d="M14 66 V28 L20 19 L26 28 V66 Z" fill="#B45309" stroke="#334155" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M37 66 V28 L43 19 L49 28 V66 Z" fill="#D97706" stroke="#334155" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M60 66 V28 L66 19 L72 28 V66 Z" fill="#B45309" stroke="#334155" stroke-width="3" stroke-linejoin="round"/>' +
    '</svg>';
  }
  if(id === "m3"){
    /* Гаражные ворота: секционные створки с окнами */
    return '<svg width="56" height="56" viewBox="0 0 80 80">' +
      '<rect x="10" y="12" width="60" height="58" rx="5" fill="#94A3B8" stroke="#334155" stroke-width="4"/>' +
      '<line x1="10" y1="28" x2="70" y2="28" stroke="#334155" stroke-width="3"/>' +
      '<line x1="10" y1="42" x2="70" y2="42" stroke="#334155" stroke-width="3"/>' +
      '<line x1="10" y1="56" x2="70" y2="56" stroke="#334155" stroke-width="3"/>' +
      '<rect x="16" y="17" width="12" height="7" rx="2" fill="#7DD3FC" stroke="#334155" stroke-width="2"/>' +
      '<rect x="34" y="17" width="12" height="7" rx="2" fill="#7DD3FC" stroke="#334155" stroke-width="2"/>' +
      '<rect x="52" y="17" width="12" height="7" rx="2" fill="#7DD3FC" stroke="#334155" stroke-width="2"/>' +
    '</svg>';
  }
  /* m1 и прочие: стопка пластин с дугой */
  return '<svg width="56" height="56" viewBox="0 0 80 80">' +
    '<rect x="10" y="34" width="60" height="12" rx="4" fill="#94A3B8" stroke="#334155" stroke-width="4"/>' +
    '<rect x="10" y="52" width="60" height="12" rx="4" fill="#CBD5E1" stroke="#334155" stroke-width="4"/>' +
    '<path d="M20 28 Q40 14 60 28" fill="none" stroke="#F59E0B" stroke-width="5" stroke-linecap="round"/>' +
  '</svg>';
}

/* Реплика Михалыча под карточками — зависит от прогресса */
function missionFootQuote(doneCount, total){
  if(doneCount >= total) return "Всё сварено! Завод гордится вами. Вероятно. Отдыхайте, заслужили.";
  if(doneCount > 0) return "Хорошо держите дугу. Ещё один наряд — и смена закрыта. Кофе я сам сварию.";
  return "Все наряды на мне. Табурет моё, верстак тоже. Выбирайте, с чего начнём.";
}

function renderMissions(){
  renderBalances();
  const list = $("mission-list");
  list.innerHTML = "";
  MISSIONS.forEach(m => {
    const done = save.missionsDone.includes(m.id);
    const best = save.missionBest && save.missionBest[m.id];
    const card = document.createElement("div");
    card.className = "mission-card card" + (done ? " mission-done" : "");
    card.innerHTML =
      '<div class="mission-icon">' + missionIcon(m.id) + '</div>' +
      '<div class="mission-info">' +
        '<div class="mission-name">' + m.title + (done ? " ✔" : "") + '</div>' +
        '<div class="mission-meta">' +
          '<span class="meta-chip">🔩 ' + m.metal + '</span>' +
          '<span class="meta-chip">💰 ' + m.reward.toLocaleString("ru-RU") + ' ₽</span>' +
          (typeof best === "number"
            ? '<span class="meta-chip meta-best">★ лучший шов: ' + best + '%</span>'
            : "") +
        '</div>' +
        '<div class="mission-desc">«' + m.desc + '»</div>' +
      '</div>' +
      '<button class="btn small">' + (done ? "Повторить" : "Взяться за дело") + '</button>';
    /* launchMission (js/screens/intro.js): для первой m1 играет интро-комикс,
       остальные миссии и повторы — обычный диалог Михалыча */
    card.querySelector("button").onclick = () => { playClick(); launchMission(m); };
    list.appendChild(card);
  });

  /* Низ списка: Михалыч у верстака + прогресс — заполняем пустоту под карточками.
     ВНИМАНИЕ: внутри конкатенации не оставлять JS-комментарии между «+» —
     второй «+» станет унарным и элемент превратится в NaN */
  const doneCount = save.missionsDone.length;
  const foot = document.createElement("div");
  foot.className = "missions-foot card";
  /* Сцена: верстак, заготовка с искрой, Михалыч в каске */
  const footSvg =
    '<svg class="foot-scene" width="120" height="86" viewBox="0 0 120 86" aria-hidden="true">' +
    '<rect x="8" y="58" width="104" height="10" rx="3" fill="#78716C" stroke="#334155" stroke-width="3"/>' +
    '<rect x="16" y="68" width="8" height="16" fill="#57534E" stroke="#334155" stroke-width="2.5"/>' +
    '<rect x="96" y="68" width="8" height="16" fill="#57534E" stroke="#334155" stroke-width="2.5"/>' +
    '<rect x="52" y="50" width="34" height="8" rx="2" fill="#94A3B8" stroke="#334155" stroke-width="2.5"/>' +
    '<circle cx="69" cy="50" r="4" fill="#FDE68A"/>' +
    '<path d="M30 58 Q28 40 40 36 Q52 32 56 42 Q58 50 56 58 Z" fill="#6B4A35" stroke="#334155" stroke-width="3" stroke-linejoin="round"/>' +
    '<circle cx="44" cy="30" r="11" fill="#E8B48C" stroke="#334155" stroke-width="3"/>' +
    '<path d="M32 28 Q33 16 44 16 Q55 16 56 28 L52 26 Q44 22 36 26 Z" fill="#F59E0B" stroke="#334155" stroke-width="2.5" stroke-linejoin="round"/>' +
    '<path d="M38 35 Q44 38 50 35" fill="none" stroke="#334155" stroke-width="3" stroke-linecap="round"/>' +
    '</svg>';
  foot.innerHTML =
    footSvg +
    '<div class="foot-text">' +
      '<b>Михалыч, мастер участка:</b> «' + missionFootQuote(doneCount, MISSIONS.length) + '»' +
      '<div class="foot-progress">Выполнено нарядов: ' + doneCount + ' из ' + MISSIONS.length + '</div>' +
    '</div>';
  list.appendChild(foot);
}