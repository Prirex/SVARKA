"use strict";

/* ============================================================
   ЭКРАН НАСТРОЕК
   Громкость звука (слайдер) и сброс прогресса с подтверждением.
   ============================================================ */

function buildSettingsScreen(){
  $("screen-settings").innerHTML =
    '<div class="screen-header">' +
      '<button class="btn secondary small" data-goto="menu">← В меню</button>' +
      '<div class="screen-title">Настройки</div>' +
      '<div></div>' +
    '</div>' +
    '<div class="card settings-card">' +
      '<div class="setting-row">' +
        '<label for="volume-slider">🔊 Громкость звука: <span id="volume-value">50%</span></label>' +
        '<input type="range" id="volume-slider" min="0" max="100" value="50">' +
      '</div>' +
      '<div class="setting-row">' +
        '<button class="btn danger" id="btn-reset">🗑 Сбросить прогресс</button>' +
        '<p style="font-size:12.5px;color:#64748B;font-style:italic;">Удалит всё: деньги, покупки и ваши precious зайчики в глазах.</p>' +
      '</div>' +
    '</div>';
}

/* Привязка управляющих элементов настроек */
function bindSettings(){
  $("volume-slider").oninput = e => {
    save.volume = parseInt(e.target.value, 10);
    $("volume-value").textContent = save.volume + "%";
    setAudioVolume(save.volume);   // громкость меняется на лету, даже в циклах дуги/щётки
    persist();
  };
  $("volume-slider").onchange = () => playClick();

  $("btn-reset").onclick = () => {
    playClick();
    askConfirm("Точно сбросить весь прогресс? Деньги, покупки и всё-всё-всё исчезнут. Как смена без выходных.", () => {
      resetProgress();
    });
  };
}
