"use strict";

/* ============================================================
   ИНИЦИАЛИЗАЦИЯ: сборка экранов, рендер, привязка событий.
   Порядок подключения скриптов задан в index.html.
   ============================================================ */

function renderAll(){
  renderBalances();
  $("volume-slider").value = save.volume;
  $("volume-value").textContent = save.volume + "%";
}

function bindGlobalEvents(){
  // Главное меню
  $("btn-start").onclick = () => { playClick(); showScreen("missions"); };
  $("btn-coop").onclick = () => { playError(); toast("🔒 Кооператив скоро! Михалыч ещё шов не одобрил."); };
  $("btn-shop").onclick = () => { playClick(); renderShop(); showScreen("shop"); };
  $("btn-settings").onclick = () => { playClick(); showScreen("settings"); };

  // Навигация «назад»
  document.querySelectorAll("[data-goto]").forEach(btn => {
    btn.onclick = () => {
      playClick();
      const target = btn.dataset.goto;
      if(target === "shop") renderShop();
      showScreen(target);
    };
  });

  // Модалка подтверждения
  $("confirm-yes").onclick = () => {
    playClick();
    $("confirm-modal").classList.remove("active");
    if(confirmCallback) confirmCallback();
    confirmCallback = null;
  };
  $("confirm-no").onclick = () => {
    playClick();
    $("confirm-modal").classList.remove("active");
    confirmCallback = null;
  };
}

function initGame(){
  buildOverlays();        // модалка + тост
  buildDialogueOverlay(); // оверлей Михалыча
  buildMenu();            // экран 1
  buildDlcBanners();      // DLC-карусель в углу меню (данные — banners/)
  buildShopScreens();     // экраны 2 и 4
  buildMissionsScreen();  // экран 3
  buildSettingsScreen();  // настройки
  buildTableScreen();     // экран 5

  bindGlobalEvents();
  bindSettings();

  renderAll();
  showScreen("menu");
}

initGame();
