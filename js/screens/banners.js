"use strict";

/* ============================================================
   DLC-БАННЕРЫ — небольшая карусель в левом верхнем углу меню.
   Данные — в папке banners/ (по файлу на каждый DLC, только текст).
   Здесь только движок: сборка, ротация, клик. Стили — css/banners.css.
   ============================================================ */

const DLC_ROTATE_MS = 4200;  /* как часто менять баннер */
const DLC_FADE_MS   = 260;   /* длительность фейда (синхронить с .dlc-card в css) */

let dlcIndex = 0;
let dlcTimer = null;
let dlcSwapTimer = null;

/* Карусель строится один раз при старте (вызывается из initGame после buildMenu) */
function buildDlcBanners(){
  const host = $("screen-menu");
  const defs = window.DLC_BANNERS || [];
  if(!host || !defs.length) return;   /* нет данных — нет и баннеров */

  const wrap = document.createElement("div");
  wrap.id = "dlc-banners";
  wrap.innerHTML =
    '<div class="dlc-card" id="dlc-card" role="button" tabindex="0">' +
      '<div class="dlc-head"><span class="dlc-chip">DLC</span><span class="dlc-name"></span></div>' +
      '<div class="dlc-tagline"></div>' +
      '<div class="dlc-note"></div>' +
    '</div>' +
    '<div class="dlc-dots"></div>';
  host.appendChild(wrap);

  /* Точки-индикаторы: клик — перейти к баннеру */
  const dots = wrap.querySelector(".dlc-dots");
  defs.forEach((d, i) => {
    const dot = document.createElement("i");
    dot.title = d.name;
    dot.addEventListener("click", ev => { ev.stopPropagation(); showDlc(i); startDlcRotation(); });
    dots.appendChild(dot);
  });

  const card = $("dlc-card");
  card.addEventListener("click", () => dlcClicked());
  card.addEventListener("keydown", ev => {
    if(ev.key === "Enter" || ev.key === " "){ ev.preventDefault(); dlcClicked(); }
  });
  /* Под курсором не крутится — удобно читать */
  wrap.addEventListener("mouseenter", stopDlcRotation);
  wrap.addEventListener("mouseleave", startDlcRotation);

  showDlc(0, true);
  startDlcRotation();
}

/* Заполняет карточку баннером №i; instant=true — без фейда */
function showDlc(i, instant){
  const defs = window.DLC_BANNERS || [];
  if(!defs.length) return;
  dlcIndex = ((i % defs.length) + defs.length) % defs.length;

  const card = $("dlc-card");
  if(!card) return;
  clearTimeout(dlcSwapTimer);

  const paint = () => {
    const d = defs[dlcIndex];
    card.querySelector(".dlc-name").textContent = d.name;
    /* Слоган может отсутствовать ("" ) — тогда строка скрывается */
    const tag = card.querySelector(".dlc-tagline");
    tag.textContent = d.tagline ? "«" + d.tagline + "»" : "";
    tag.style.display = d.tagline ? "" : "none";
    const note = card.querySelector(".dlc-note");
    note.textContent = d.note || "";
    note.style.display = d.note ? "" : "none";
    document.querySelectorAll("#dlc-banners .dlc-dots i")
      .forEach((dot, k) => dot.classList.toggle("on", k === dlcIndex));
  };

  if(instant){ paint(); return; }
  card.classList.add("dlc-out");
  dlcSwapTimer = setTimeout(() => { paint(); card.classList.remove("dlc-out"); }, DLC_FADE_MS);
}

function startDlcRotation(){
  stopDlcRotation();
  if((window.DLC_BANNERS || []).length < 2) return;   /* один баннер крутить не за чем */
  dlcTimer = setInterval(() => showDlc(dlcIndex + 1), DLC_ROTATE_MS);
}
function stopDlcRotation(){ if(dlcTimer){ clearInterval(dlcTimer); dlcTimer = null; } }

/* Клик по баннеру: тост + звук (DLC ещё недоступен) */
function dlcClicked(){
  const d = (window.DLC_BANNERS || [])[dlcIndex];
  if(!d) return;
  playError();
  const title = d.tagline ? d.name + ". " + d.tagline : d.name;
  toast("🔧 DLC «" + title + "» — " + (d.note || "скоро выйдет") + "!");
}
