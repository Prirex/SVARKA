"use strict";

/* ============================================================
   === DIALOGUE ===
   Диалоговый оверлей мастера Михалыча: печатная машинка,
   «Далее» / «Пропустить», переход к верстаку после финала.
   ============================================================ */

function buildDialogueOverlay(){
  const overlay = document.createElement("div");
  overlay.id = "dialogue-overlay";
  overlay.innerHTML =
    '<div class="dialogue-box">' +
      '<svg class="mihalych-portrait" viewBox="0 0 150 190" aria-hidden="true">' +
        '<!-- Тело/роба -->' +
        '<path d="M30 190 L34 130 Q40 108 75 106 Q110 108 116 130 L120 190 Z" fill="#78716C" stroke="#334155" stroke-width="4"/>' +
        '<path d="M60 112 L75 130 L90 112" fill="none" stroke="#334155" stroke-width="3"/>' +
        '<!-- Зайчики/прожженности на робе -->' +
        '<circle cx="52" cy="150" r="5" fill="#57534E" stroke="#334155" stroke-width="2"/>' +
        '<circle cx="98" cy="165" r="4" fill="#57534E" stroke="#334155" stroke-width="2"/>' +
        '<!-- Лицо -->' +
        '<ellipse cx="75" cy="78" rx="34" ry="32" fill="#FCD9B8" stroke="#334155" stroke-width="4"/>' +
        '<!-- Усы -->' +
        '<path d="M50 90 Q62 84 75 90 Q88 84 100 90 Q92 100 75 97 Q58 100 50 90 Z" fill="#57534E" stroke="#334155" stroke-width="3"/>' +
        '<!-- Глаза-зайчики -->' +
        '<circle cx="62" cy="72" r="7" fill="#FFFFFF" stroke="#334155" stroke-width="2.5"/>' +
        '<circle cx="88" cy="72" r="7" fill="#FFFFFF" stroke="#334155" stroke-width="2.5"/>' +
        '<circle cx="60" cy="70" r="2.6" fill="#334155"/>' +
        '<circle cx="86" cy="70" r="2.6" fill="#334155"/>' +
        '<!-- Нос -->' +
        '<path d="M75 76 Q79 84 74 86" fill="none" stroke="#334155" stroke-width="3" stroke-linecap="round"/>' +
        '<!-- Каска -->' +
        '<path d="M38 58 Q38 22 75 20 Q112 22 112 58 L112 62 L38 62 Z" fill="#FBBF24" stroke="#334155" stroke-width="4"/>' +
        '<rect x="32" y="58" width="86" height="10" rx="5" fill="#F59E0B" stroke="#334155" stroke-width="4"/>' +
        '<rect x="66" y="14" width="18" height="10" rx="4" fill="#F59E0B" stroke="#334155" stroke-width="3"/>' +
        '<!-- Кружка в руке -->' +
        '<g>' +
          '<rect x="112" y="140" width="26" height="30" rx="5" fill="#93C5FD" stroke="#334155" stroke-width="4"/>' +
          '<path d="M138 148 Q150 152 138 162" fill="none" stroke="#334155" stroke-width="4"/>' +
          '<path d="M118 132 Q120 126 124 130 M126 130 Q128 124 132 128" fill="none" stroke="#94A3B8" stroke-width="3" stroke-linecap="round"/>' +
        '</g>' +
      '</svg>' +
      '<div class="dialogue-right">' +
        '<div class="speaker-name">Мастер Михалыч</div>' +
        '<div class="dialogue-text"><span id="dialogue-line"></span><span class="caret" id="dialogue-caret"></span></div>' +
        '<div class="dialogue-buttons">' +
          '<button class="btn secondary small" id="btn-skip">Пропустить ≫</button>' +
          '<button class="btn small" id="btn-next">Далее ▶</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  document.body.appendChild(overlay);

  $("btn-next").onclick = dialogueNext;
  $("btn-skip").onclick = skipDialogue;
}

let dialogueState = null; // { mission, lines, index, timer, typing }

function startDialogue(mission){
  dialogueState = {
    mission: mission,
    lines: mission.dialogue.slice(),
    index: 0,
    timer: null,
    typing: false
  };
  officeAmbienceStart();   // тихий кабинет под словами мастера
  $("dialogue-overlay").classList.add("active");
  typeLine(dialogueState.lines[0]);
}

function typeLine(text){
  const el = $("dialogue-line");
  const caret = $("dialogue-caret");
  clearInterval(dialogueState.timer);
  dialogueState.typing = true;
  el.textContent = "";
  caret.style.display = "inline-block";
  let i = 0;
  dialogueState.timer = setInterval(() => {
    if(i < text.length){
      el.textContent += text.charAt(i);
      i++;
      // клавиши печатной машинки — не для каждой буквы, только иногда
      if(i % 3 === 0) playTypeKey();
    }else{
      clearInterval(dialogueState.timer);
      dialogueState.typing = false;
    }
  }, 28);
}

function dialogueNext(){
  playClick();
  if(!dialogueState) return;
  if(dialogueState.typing){
    // Если текст ещё печатается — сразу показываем целиком
    clearInterval(dialogueState.timer);
    $("dialogue-line").textContent = dialogueState.lines[dialogueState.index];
    dialogueState.typing = false;
    return;
  }
  if(dialogueState.index < dialogueState.lines.length - 1){
    dialogueState.index++;
    typeLine(dialogueState.lines[dialogueState.index]);
  }else{
    finishDialogue();
  }
}

function skipDialogue(){
  playClick();
  if(!dialogueState) return;
  clearInterval(dialogueState.timer);
  dialogueState.typing = false;
  finishDialogue();
}

function finishDialogue(){
  $("dialogue-overlay").classList.remove("active");
  const mission = dialogueState.mission;
  dialogueState = null;
  officeAmbienceStop();
  openPrep(mission);
}
