"use strict";

/* ============================================================
   === STATE & SAVE ===
   Сохранение в localStorage, версия сейва, безопасный сброс.
   ============================================================ */
const SAVE_KEY = "svarshik_save_v1";
const SAVE_VERSION = 1;

const DEFAULT_SAVE = {
  saveVersion: SAVE_VERSION,
  balance: 1500,
  volume: 50,
  owned: {
    mask:    ["grandpa"],
    suit:    ["old"],
    gloves:  ["normal"],
    machine: ["mma"]
  },
  equipped: {
    mask: "grandpa",
    suit: "old",
    gloves: "normal",
    machine: "mma"
  },
  missionsDone: [],
  missionBest: {},          // id миссии → лучший процент качества (для бейджей прогресса)
  introM1Seen: false,       // интро-комикс «Кабинет Михалыча» уже показан?
  prep: { missionId: null, consumable: null }
};

let save = loadGame();

function cloneDefault(){ return JSON.parse(JSON.stringify(DEFAULT_SAVE)); }

function loadGame(){
  try{
    const raw = localStorage.getItem(SAVE_KEY);
    if(!raw) return cloneDefault();
    const data = JSON.parse(raw);
    // Безопасный сброс при несовпадении версии или битых данных
    if(!data || typeof data !== "object" || data.saveVersion !== SAVE_VERSION){
      console.warn("[СВАРЩИК] Сохранение устарело или повреждено (saveVersion != " + SAVE_VERSION + "). Сбрасываем.");
      return cloneDefault();
    }
    // Мягкое слияние с дефолтом на случай частичных данных.
    // Для вложенных объектов (owned/equipped/prep) — глубокое слияние:
    // если в старом сейве нет какой-то категории или поля, они берутся из дефолта,
    // а не ломают игру позже (иначе renderPrep/openPrep падают на undefined).
    const merged = cloneDefault();
    for(const k of Object.keys(DEFAULT_SAVE)){
      if(data[k] === undefined) continue;
      const def = DEFAULT_SAVE[k];
      if(def && typeof def === "object" && !Array.isArray(def)){
        merged[k] = Object.assign({}, def, data[k]);
        // Для owned/equipped: недостающие категории/ключи добираем дефолтом
        for(const sub of Object.keys(def)){
          if(data[k][sub] === undefined) merged[k][sub] = def[sub];
        }
      }else{
        merged[k] = data[k];
      }
    }
    return merged;
  }catch(e){
    console.warn("[СВАРЩИК] Не удалось прочитать сохранение:", e);
    return cloneDefault();
  }
}

let storageWarned = false;

function persist(){
  save.saveVersion = SAVE_VERSION;
  try{
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  }catch(e){
    // Хранилище недоступно (приватный режим, песочница, file:// с ограничениями).
    // Игра продолжает работать — просто прогресс не сохранится. Один раз предупреждаем.
    if(!storageWarned){
      storageWarned = true;
      console.warn("[СВАРЩИК] Сохранение недоступно:", e);
      if(typeof toast === "function"){
        toast("⚠ Сохранение недоступно в этом режиме — прогресс не запишется. Откройте игру обычным браузером.");
      }
    }
  }
}

function resetProgress(){
  save = cloneDefault();
  persist();
  renderAll();
  showScreen("menu");
  toast("Прогресс сброшен. Завод снова не знает, кем вы были.");
}