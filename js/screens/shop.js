"use strict";

/* ============================================================
   === SHOP & PREP ===
   Магазин «СпецОснастка» (вкладки, покупка, экипировка)
   и верстак подготовки перед сменой (экраны 2 и 4).
   ============================================================ */

function buildShopScreens(){
  $("screen-shop").innerHTML =
    '<div class="screen-header">' +
      '<button class="btn secondary small" data-goto="menu">← В меню</button>' +
      '<div class="screen-title">Магазин «СпецОснастка»</div>' +
      '<div class="balance-chip" style="position:static;">' +
        '<svg width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#FDE047" stroke="#334155" stroke-width="2.5"/><text x="12" y="17" text-anchor="middle" font-size="13" font-weight="900" fill="#334155">₽</text></svg>' +
        '<span id="balance-shop">1500 ₽</span>' +
      '</div>' +
    '</div>' +
    '<div class="tabs" id="shop-tabs"></div>' +
    '<div class="shop-grid" id="shop-grid"></div>';

  $("screen-prep").innerHTML =
    '<div class="screen-header">' +
      '<button class="btn secondary small" data-goto="missions">← К заданиям</button>' +
      '<div class="screen-title">Верстак подготовки</div>' +
      '<div></div>' +
    '</div>' +
    '<div class="prep-wrap" id="prep-wrap"></div>';
}

let activeShopTab = "mask";

function renderShop(){
  renderBalances();
  // Вкладки
  const tabs = $("shop-tabs");
  tabs.innerHTML = "";
  CATEGORIES.forEach(cat => {
    const b = document.createElement("button");
    b.className = "tab" + (cat.id === activeShopTab ? " active" : "");
    b.textContent = cat.title;
    b.onclick = () => { activeShopTab = cat.id; playClick(); renderShop(); };
    tabs.appendChild(b);
  });
  // Карточки товаров
  const grid = $("shop-grid");
  grid.innerHTML = "";
  const cat = CATEGORIES.find(c => c.id === activeShopTab);
  cat.items.forEach(item => {
    const owned = save.owned[cat.id].includes(item.id);
    const equipped = save.equipped[cat.id] === item.id;
    const card = document.createElement("div");
    card.className = "item-card card" + (equipped ? " equipped" : "");
    let statsHtml = item.stats.map(s => "<div><b>" + s[0] + ":</b> " + s[1] + "</div>").join("");
    let btnHtml;
    if(equipped){
      btnHtml = '<button class="btn small" disabled>✔ Надето</button>';
    }else if(owned){
      btnHtml = '<button class="btn small" data-action="equip">Надеть</button>';
    }else{
      btnHtml = '<button class="btn small" data-action="buy">Купить за ' + item.price.toLocaleString("ru-RU") + ' ₽</button>';
    }
    card.innerHTML =
      (owned && !equipped ? '<div class="owned-tag">куплено</div>' : "") +
      '<div class="item-icon">' + ICONS[item.icon] + '</div>' +
      '<div class="item-name">' + item.name + '</div>' +
      '<div class="item-desc">«' + item.desc + '»</div>' +
      '<div class="item-stats">' + statsHtml + '</div>' +
      (!owned ? '<div class="item-price">' + item.price.toLocaleString("ru-RU") + ' ₽</div>' : "") +
      btnHtml;
    const btn = card.querySelector("[data-action]");
    if(btn){
      btn.onclick = () => {
        if(btn.dataset.action === "buy") buyItem(cat.id, item.id);
        else equipItem(cat.id, item.id);
      };
    }
    grid.appendChild(card);
  });
}

function buyItem(catId, itemId){
  const item = findItem(catId, itemId);
  if(!item) return;
  if(save.owned[catId].includes(itemId)) return;
  if(save.balance < item.price){
    playError();
    toast("Не хватает денег. Завод платит авансом, а не тебе.");
    return;
  }
  save.balance -= item.price;
  save.owned[catId].push(itemId);
  save.equipped[catId] = itemId; // сразу надеваем
  playBuy();
  persist();
  renderShop();
  toast("Куплено: " + item.name + ". Приказано носить с гордостью!");
}

function equipItem(catId, itemId){
  if(!save.owned[catId].includes(itemId)) return;
  save.equipped[catId] = itemId;
  playClick();
  persist();
  renderShop();
}

/* ---- Верстак подготовки (Экран 4) ---- */
let prepMission = null;

function openPrep(mission){
  prepMission = mission;
  save.prep.missionId = mission.id;
  // Сбрасываем выбранный расходник под текущую миссию
  if(save.prep.consumable && !consumableValid(save.prep.consumable)){
    save.prep.consumable = null;
  }
  persist();
  renderPrep();
  showScreen("prep");
}

function consumableValid(val){
  return ["2.0","3.0","4.0","0.8","1.0"].includes(val);
}

function currentMachineId(){ return save.equipped.machine; }

function consumableOptions(machineId){
  if(machineId === "mig"){
    return [
      { id:"0.8", label:"Проволока 0.8 мм" },
      { id:"1.0", label:"Проволока 1.0 мм" }
    ];
  }
  return [
    { id:"2.0", label:"Электрод 2.0 мм" },
    { id:"3.0", label:"Электрод 3.0 мм" },
    { id:"4.0", label:"Электрод 4.0 мм" }
  ];
}

function renderPrep(){
  const wrap = $("prep-wrap");
  if(!prepMission){ showScreen("missions"); return; }

  let html = "";
  html += '<div class="mission-banner">📋 ' + prepMission.title + ' — ' + prepMission.metal +
          '. Награда: ' + prepMission.reward.toLocaleString("ru-RU") + ' ₽</div>';

  // Секции с экипировкой: где несколько вариантов — отдельная карточка,
  // где один — схлопываем в компактный ряд «снаряжение без альтернатив»
  const sections = [
    { catId:"mask",    title:"🥽 Маска" },
    { catId:"suit",    title:"🧥 Костюм" },
    { catId:"gloves",  title:"🧤 Перчатки" },
    { catId:"machine", title:"⚡ Аппарат" }
  ];

  const ownedItems = sec => {
    const cat = CATEGORIES.find(c => c.id === sec.catId);
    return cat.items.filter(item => save.owned[sec.catId].includes(item.id));
  };
  const chipHtml = (sec, item) =>
    '<button class="prep-opt' + (save.equipped[sec.catId] === item.id ? " selected" : "") + '" data-cat="' + sec.catId + '" data-item="' + item.id + '">' +
      ICONS[item.icon].replace("<svg", "<svg width='30' height='30'") + " " + item.name + "</button>";

  const multi = [], single = [];
  sections.forEach(sec => {
    const items = ownedItems(sec);
    if(items.length === 0) return; // ничего купленного — пустую секцию не показываем
    (items.length > 1 ? multi : single).push({ sec, items });
  });

  multi.forEach(pair => {
    html += '<div class="card prep-section"><h3>' + pair.sec.title + '</h3><div class="prep-options">';
    pair.items.forEach(item => { html += chipHtml(pair.sec, item); });
    html += '</div></div>';
  });

  if(single.length){
    html += '<div class="card prep-section prep-compact"><h3>🧰 Снаряжение <span class="compact-note">— альтернатив пока нет</span></h3><div class="prep-options">';
    single.forEach(pair => {
      pair.items.forEach(item => { html += chipHtml(pair.sec, item); });
    });
    html += '</div></div>';
  }

  // Расходники в зависимости от аппарата
  const machineId = currentMachineId();
  const opts = consumableOptions(machineId);
  const hint = machineId === "mig" ? prepMission.hintMIG : prepMission.hintMMA;
  /* Диаметр, который требует наряд: из подсказки Михалыча («3.0 мм» → «3.0») */
  const reqD = hint.replace(/[^\d.]/g, "");
  const selCons = save.prep.consumable;
  const mismatch = !!selCons && consumableValid(selCons) && selCons !== reqD;
  html += '<div class="card prep-section"><h3>🔩 Расходники ' +
          (machineId === "mig" ? "(проволока для MIG-200)" : "(электроды для РЕЗАНТА 2000)") + '</h3><div class="prep-options">';
  opts.forEach(o => {
    const sel = save.prep.consumable === o.id;
    html += '<button class="prep-opt' + (sel ? " selected" : "") + (sel && mismatch ? " mismatch" : "") + '" data-consumable="' + o.id + '">' + o.label + '</button>';
  });
  html += '</div>';
  if(mismatch){
    html += '<div class="prep-warn">⚠ Выбран диаметр <b>' + selCons + ' мм</b>, а наряд требует <b>' + reqD + ' мм</b>. ' +
            'Михалыч говорит: не спорь со старшим.</div>';
  }
  html += '<div class="prep-hint">💬 Подсказка Михалыча для этой миссии: диаметр <b>' + hint + '</b>. Он обычно прав. Обычно.</div></div>';

  // Кнопка «К сварочному столу!»
  const ready = !!save.prep.consumable;
  html += '<button class="btn" id="btn-to-table"' + (ready ? "" : " disabled") + '>🔥 К сварочному столу!</button>';
  if(!ready){
    html += '<p style="text-align:center;font-size:13px;color:#64748B;font-style:italic;">Сначала выбери расходник — без него ты просто будешь махать пустым держателем.</p>';
  }

  wrap.innerHTML = html;

  // Обработчики выбора экипировки
  wrap.querySelectorAll("[data-cat]").forEach(btn => {
    btn.onclick = () => {
      playClick();
      save.equipped[btn.dataset.cat] = btn.dataset.item;
      persist();
      renderPrep();
    };
  });
  // Обработчики расходников
  wrap.querySelectorAll("[data-consumable]").forEach(btn => {
    btn.onclick = () => {
      playClick();
      save.prep.consumable = btn.dataset.consumable;
      persist();
      renderPrep();
    };
  });
  const toTable = $("btn-to-table");
  if(toTable) toTable.onclick = () => { playClick(); renderTable(); showScreen("table"); };
}