"use strict";

/* ============================================================
   === UI & SCREENS ===
   Роутер экранов, чип баланса, тосты, модалка подтверждения.
   Оверлеи (модалка и тост) строятся здесь же.
   ============================================================ */
const $ = id => document.getElementById(id);

/* Оболочки оверлеев создаются один раз при старте */
function buildOverlays(){
  const modal = document.createElement("div");
  modal.id = "confirm-modal";
  modal.innerHTML =
    '<div class="confirm-box">' +
      '<p id="confirm-text">Точно сбросить прогресс?</p>' +
      '<div class="confirm-buttons">' +
        '<button class="btn secondary small" id="confirm-no">Отмена</button>' +
        '<button class="btn danger small" id="confirm-yes">Да, стереть всё</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(modal);

  const toastEl = document.createElement("div");
  toastEl.id = "toast";
  document.body.appendChild(toastEl);

  /* мягкий тик на наведении любой кнопки (троттлинг — внутри playHover) */
  document.addEventListener("mouseover", e => {
    const b = e.target && e.target.closest ? e.target.closest(".btn") : null;
    if(b) playHover();
  });
}

function showScreen(name){
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
  const el = $("screen-" + name);
  if(el) el.classList.add("active");
  /* фоновая атмосфера: в меню — вечерняя промзона, на остальных экранах — тишина
     (во время пролога #preload ещё висит — стартует preload сам после себя) */
  if(name === "menu" && !$("preload")) menuAmbienceStart();
  else menuAmbienceStop();
  if(name === "menu") renderMenu();
  if(name === "missions") renderMissions();
}

function renderBalances(){
  const txt = save.balance.toLocaleString("ru-RU") + " ₽";
  ["balance-menu","balance-shop","balance-missions"].forEach(id => {
    const el = $(id);
    if(el) el.textContent = txt;
  });
}

let toastTimer = null;
function toast(msg){
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

/* Подтверждение (модалка) */
let confirmCallback = null;
function askConfirm(text, onYes){
  $("confirm-text").textContent = text;
  confirmCallback = onYes;
  $("confirm-modal").classList.add("active");
}
