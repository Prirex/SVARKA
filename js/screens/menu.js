"use strict";

/* ============================================================
   ЭКРАН 1: ГЛАВНОЕ МЕНЮ
   Векторный пейзаж (заводы, краны, сварщик у шва), заголовок,
   кнопки навигации. Вся разметка экрана живёт здесь.
   ============================================================ */

const MENU_SVG = `
<svg id="menu-bg" viewBox="0 0 1200 700" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs>
    <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#262457"/>
      <stop offset="40%" stop-color="#5C4B9D"/>
      <stop offset="70%" stop-color="#B0648C"/>
      <stop offset="100%" stop-color="#F2B263"/>
    </linearGradient>
    <radialGradient id="sunGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#FFE9A8"/>
      <stop offset="100%" stop-color="#F59E0B"/>
    </radialGradient>
    <radialGradient id="weldGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="45%" stop-color="#BAE6FD"/>
      <stop offset="100%" stop-color="#BAE6FD" stop-opacity="0"/>
    </radialGradient>
    <!-- Мягкий размытый плюм: клубы дыма сливаются в живое облако, а не в кружки -->
    <filter id="fMenuSmoke" x="-80%" y="-80%" width="260%" height="260%">
      <feGaussianBlur stdDeviation="4.5"/>
    </filter>
  </defs>
  <rect width="1200" height="700" fill="url(#skyGrad)"/>
  <!-- Звёзды вечернего неба -->
  <g fill="#FDE68A">
    <circle class="star" cx="120" cy="70" r="2.5"/>
    <circle class="star" cx="300" cy="45" r="2" style="animation-delay:.7s"/>
    <circle class="star" cx="470" cy="95" r="2" style="animation-delay:1.3s"/>
    <circle class="star" cx="640" cy="55" r="2.5" style="animation-delay:.4s"/>
    <circle class="star" cx="830" cy="120" r="2" style="animation-delay:1.8s"/>
    <circle class="star" cx="1010" cy="60" r="2" style="animation-delay:1s"/>
    <circle class="star" cx="1130" cy="140" r="2.5" style="animation-delay:.2s"/>
  </g>
  <!-- Затянутое вечернее солнце у горизонта -->
  <circle cx="905" cy="470" r="80" fill="url(#sunGrad)" stroke="#334155" stroke-width="4" opacity=".85"/>
  <!-- Вечерние облачка: мягкий блюр, без жёсткого контура — небо не «деревянное» -->
  <defs>
    <filter id="cloudSoft" x="-40%" y="-120%" width="180%" height="340%">
      <feGaussianBlur stdDeviation="7"/>
    </filter>
  </defs>
  <g fill="#8B7FB8" opacity=".5" filter="url(#cloudSoft)">
    <ellipse cx="210" cy="120" rx="95" ry="24"/>
    <ellipse cx="285" cy="101" rx="60" ry="17"/>
    <ellipse cx="150" cy="103" rx="48" ry="14"/>
    <ellipse cx="720" cy="85" rx="80" ry="19"/>
    <ellipse cx="775" cy="70" rx="46" ry="13"/>
  </g>
  <!-- Дальний силуэт промзоны -->
  <g fill="#514D79" stroke="#334155" stroke-width="4">
    <rect x="-20" y="440" width="240" height="260"/>
    <polygon points="-20,440 40,405 40,440"/>
    <polygon points="40,440 100,405 100,440"/>
    <polygon points="100,440 160,405 160,440"/>
    <rect x="215" y="480" width="150" height="220"/>
    <rect x="985" y="460" width="235" height="240"/>
    <polygon points="985,460 1045,425 1045,460"/>
    <polygon points="1045,460 1105,425 1105,460"/>
  </g>
  <!-- Средний ярус: цех с зубчатой крышей, цистерны, трубопровод -->
  <g stroke="#334155" stroke-width="4">
    <rect x="60" y="500" width="230" height="200" fill="#3E4660"/>
    <polygon points="60,500 118,455 118,500" fill="#4A5573"/>
    <polygon points="118,500 176,455 176,500" fill="#4A5573"/>
    <polygon points="176,500 234,455 234,500" fill="#4A5573"/>
    <polygon points="234,500 290,455 290,500" fill="#4A5573"/>
    <rect x="310" y="540" width="80" height="160" rx="14" fill="#4B5570"/>
    <ellipse cx="350" cy="540" rx="40" ry="12" fill="#5D6884"/>
    <rect x="405" y="565" width="65" height="135" rx="12" fill="#46506B"/>
    <ellipse cx="437" cy="565" rx="32" ry="10" fill="#576280"/>
    <path d="M350 528 V500 H470 V565" fill="none"/>
    <rect x="940" y="510" width="280" height="190" fill="#3E4660"/>
    <polygon points="940,510 1010,462 1010,510" fill="#4A5573"/>
    <polygon points="1010,510 1080,462 1080,510" fill="#4A5573"/>
    <polygon points="1080,510 1150,462 1150,510" fill="#4A5573"/>
  </g>
  <!-- Сварочные посты: светящиеся окна -->
  <g fill="#FCD34D" stroke="#334155" stroke-width="2.5">
    <rect x="85" y="530" width="16" height="22" rx="3"/>
    <rect x="125" y="530" width="16" height="22" rx="3" opacity=".85"/>
    <rect x="165" y="530" width="16" height="22" rx="3"/>
    <rect x="205" y="530" width="16" height="22" rx="3" opacity=".7"/>
    <rect x="245" y="530" width="16" height="22" rx="3"/>
    <rect x="965" y="540" width="18" height="24" rx="3"/>
    <rect x="1010" y="540" width="18" height="24" rx="3" opacity=".8"/>
    <rect x="1055" y="540" width="18" height="24" rx="3"/>
    <rect x="1100" y="540" width="18" height="24" rx="3" opacity=".7"/>
    <rect x="1145" y="540" width="18" height="24" rx="3"/>
  </g>
  <!-- Трубы с дымком -->
  <g stroke="#334155" stroke-width="4">
    <polygon points="252,700 258,330 292,330 298,700" fill="#57536E"/>
    <rect x="256" y="352" width="38" height="10" fill="#334155" stroke="none"/>
    <polygon points="1102,700 1108,310 1140,310 1146,700" fill="#57536E"/>
    <rect x="1106" y="332" width="36" height="10" fill="#334155" stroke="none"/>
  </g>
  <!-- Дым из труб: клубы расплываются фильтром, сносятся ветром вправо и тают.
       Клубов много и они идут часто — плюм получается сплошным, а не набором кружков -->
  <g fill="#C6C9D8" filter="url(#fMenuSmoke)">
    <circle class="smoke-plume" cx="273" cy="324" r="15" style="--wx:34px;animation-delay:0s"/>
    <circle class="smoke-plume" cx="277" cy="323" r="18" style="--wx:34px;animation-delay:.85s"/>
    <circle class="smoke-plume" cx="271" cy="326" r="14" style="--wx:34px;animation-delay:1.7s"/>
    <circle class="smoke-plume" cx="276" cy="324" r="19" style="--wx:34px;animation-delay:2.55s"/>
    <circle class="smoke-plume" cx="272" cy="325" r="15" style="--wx:34px;animation-delay:3.4s"/>
    <circle class="smoke-plume" cx="278" cy="323" r="17" style="--wx:34px;animation-delay:4.25s"/>
    <circle class="smoke-plume" cx="1122" cy="304" r="16" style="--wx:38px;animation-delay:.4s"/>
    <circle class="smoke-plume" cx="1126" cy="303" r="19" style="--wx:38px;animation-delay:1.25s"/>
    <circle class="smoke-plume" cx="1120" cy="306" r="14" style="--wx:38px;animation-delay:2.1s"/>
    <circle class="smoke-plume" cx="1125" cy="304" r="19" style="--wx:38px;animation-delay:2.95s"/>
    <circle class="smoke-plume" cx="1121" cy="305" r="15" style="--wx:38px;animation-delay:3.8s"/>
    <circle class="smoke-plume" cx="1127" cy="303" r="17" style="--wx:38px;animation-delay:4.65s"/>
  </g>
  <!-- Мачтовой кран №1: решётчатая мачта, стрела, противовес, тросы, крюк.
       Сдвинут вправо (translate +150), чтобы не чититься под заголовком меню -->
  <g transform="translate(150 0)" stroke="#334155" stroke-width="4" fill="none" stroke-linecap="round">
    <path d="M556 700 V240 M576 700 V240"/>
    <path d="M556 660 L576 620 M576 660 L556 620 M556 620 L576 580 M576 620 L556 580 M556 580 L576 540 M576 580 L556 540 M556 540 L576 500 M576 540 L556 500 M556 500 L576 460 M576 500 L556 460 M556 460 L576 420 M576 460 L556 420 M556 420 L576 380 M576 420 L556 380 M556 380 L576 340 M576 380 L556 340 M556 340 L576 300 M576 340 L556 300 M556 300 L576 260 M576 300 L556 260" stroke-width="3"/>
    <rect x="548" y="214" width="36" height="26" rx="5" fill="#FCA5A5"/>
    <path d="M566 214 L566 178 M566 178 L700 226 M566 178 L760 226 M566 178 L490 226"/>
    <path d="M470 226 H780"/>
    <rect x="462" y="216" width="26" height="24" rx="4" fill="#64748B"/>
    <rect x="706" y="226" width="14" height="10" rx="3" fill="#FBBF24"/>
    <path d="M713 236 V330"/>
    <path d="M713 330 q0 10 8 10 q8 0 8 -8" stroke-width="5"/>
    <circle class="crane-light" cx="566" cy="172" r="6" fill="#F87171"/>
  </g>
  <!-- Мачтовой кран №2 (дальний) -->
  <g stroke="#334155" stroke-width="4" fill="none" stroke-linecap="round">
    <path d="M846 700 V330 M862 700 V330"/>
    <path d="M846 660 L862 620 M862 660 L846 620 M846 620 L862 580 M862 620 L846 580 M846 580 L862 540 M862 580 L846 540 M846 540 L862 500 M862 540 L846 500 M846 500 L862 460 M862 500 L846 460 M846 460 L862 420 M862 460 L846 420 M846 420 L862 380 M862 420 L846 380 M846 380 L862 340" stroke-width="3"/>
    <rect x="840" y="306" width="28" height="22" rx="5" fill="#93C5FD"/>
    <path d="M854 306 L854 276 M854 276 L960 318 M854 276 L790 318"/>
    <path d="M780 318 H980"/>
    <rect x="772" y="310" width="22" height="20" rx="4" fill="#64748B"/>
    <path d="M930 318 V395"/>
    <path d="M930 395 q0 9 7 9 q7 0 7 -7" stroke-width="4.5"/>
    <circle class="crane-light" cx="854" cy="270" r="5.5" fill="#FBBF24" style="animation-delay:1.1s"/>
  </g>
  <!-- Земля -->
  <rect x="0" y="660" width="1200" height="40" fill="#5E7D52" stroke="#334155" stroke-width="4"/>
  <!-- Сварщик на переднем плане: варит шов, дуга вспышками.
       Сдвинут вправо (translate +130), чтобы центр нижнего края сцены
       оставался свободным под футер меню -->
  <g transform="translate(130 0)">
    <!-- Пульсирующая подсветка земли от дуги -->
    <ellipse class="arc-ground" cx="672" cy="666" rx="80" ry="13" fill="#FDE68A"/>
    <!-- Подставка и заготовка -->
    <g stroke="#334155" stroke-width="4">
      <rect x="660" y="642" width="64" height="9" rx="4" fill="#94A3B8"/>
      <path d="M668 651 V666 M714 651 V666"/>
    </g>
    <!-- Сварочный аппарат рядом со сварщиком -->
    <g stroke="#334155" stroke-width="3.5" stroke-linejoin="round">
      <rect x="538" y="626" width="38" height="38" rx="7" fill="#DC2626"/>
      <path d="M547 626 Q557 614 567 626" fill="none" stroke-width="5"/>
      <rect x="544" y="634" width="26" height="15" rx="3" fill="#F8FAFC"/>
      <circle cx="550" cy="641.5" r="3" fill="#334155" stroke="none"/>
      <circle cx="559" cy="641.5" r="3" fill="#334155" stroke="none"/>
      <circle cx="567" cy="641.5" r="4" fill="#FDE68A" stroke-width="2.5"/>
      <path d="M544 655 H569 M544 659 H569" stroke-width="2.5"/>
      <rect x="542" y="664" width="8" height="4" rx="1.5" fill="#334155" stroke="none"/>
      <rect x="564" y="664" width="8" height="4" rx="1.5" fill="#334155" stroke="none"/>
    </g>
    <!-- Кабель: от аппарата за спину сварщика к заднему конца держака -->
    <path d="M576 640 Q592 664 614 661 Q630 654 640 622" fill="none" stroke="#334155" stroke-width="3.5"/>
    <!-- Фигура: на одном колене, плотные залитые формы -->
    <g stroke="#334155" stroke-width="3.5" stroke-linejoin="round">
      <!-- Задняя нога (колено на земле) -->
      <path d="M612 636 L606 654 Q604 661 597 661 L588 661 L588 655 L597 653 L603 636 Z" fill="#6B4A35"/>
      <!-- Передняя нога -->
      <path d="M606 638 L628 642 Q636 644 635 652 L634 660 L622 660 L623 650 L604 646 Z" fill="#7C5A41"/>
      <!-- Ботинок задней ноги -->
      <path d="M584 655 L598 655 Q603 659 599 663 L582 663 Q579 659 584 655 Z" fill="#3F4756"/>
      <!-- Ботинок передней ноги -->
      <path d="M620 658 L640 658 Q646 662 641 666 L618 666 Q615 662 620 658 Z" fill="#3F4756"/>
      <!-- Торс: плотный, наклонён вперёд -->
      <path d="M602 644 Q598 630 608 620 L620 604 Q630 596 640 604 Q646 611 640 618 L628 634 Q623 646 613 650 Q605 652 602 644 Z" fill="#A16A48"/>
    </g>
    <!-- Маска: поменьше, наклонена к шву -->
    <g stroke="#334155" stroke-width="3.5" stroke-linejoin="round">
      <path d="M636 598 Q634 589 643 587 L653 586 Q660 588 658 596 L656 605 Q654 611 646 611 L639 609 Q634 605 636 599 Z" fill="#3F4756"/>
      <rect x="648" y="593" width="11" height="5.5" rx="2.5" fill="#7DD3FC" stroke-width="2.5" transform="rotate(10 653 596)"/>
    </g>
    <!-- Рука: залитая форма, не палка -->
    <path d="M630 612 Q646 618 656 630 L649 636 Q638 626 626 620 Z" fill="#A16A48" stroke="#334155" stroke-width="3.5" stroke-linejoin="round"/>
    <!-- Дымок от шва -->
    <circle class="smoke-puff" cx="672" cy="626" r="7" fill="#9AA3B5" style="animation-delay:.9s"/>
    <circle class="smoke-puff" cx="678" cy="618" r="5" fill="#9AA3B5" style="animation-delay:2.6s"/>
    <!-- Вспышка дуги: бело-голубое свечение, плазменный столб от жала, ядро, искры -->
    <g class="arc-burst">
      <circle cx="670" cy="645" r="24" fill="url(#weldGlow)"/>
      <circle cx="670" cy="645" r="11" fill="#BAE6FD" opacity=".45"/>
      <!-- Плазменный столб: от жала электрода к ванне, дёргается -->
      <path class="arc-plasma" d="M664 637 L668 640 L666 643 L670 646" stroke="#E0F2FE" stroke-width="3" fill="none" opacity=".9"/>
      <path class="arc-plasma arc-plasma-2" d="M664 637 L668 640 L666 643 L670 646" stroke="#FFFFFF" stroke-width="1.6" fill="none"/>
      <!-- Ядро дуги -->
      <circle cx="670" cy="645" r="5" fill="#FFFFFF"/>
      <g fill="#FDE047">
        <circle class="wspark" cx="670" cy="645" r="2.5" style="--dx:34px;--dy:-26px;animation-delay:.0s"/>
        <circle class="wspark" cx="670" cy="645" r="2" style="--dx:44px;--dy:6px;animation-delay:.15s"/>
        <circle class="wspark" cx="670" cy="645" r="2.5" style="--dx:26px;--dy:30px;animation-delay:.3s"/>
        <circle class="wspark" cx="670" cy="645" r="2" style="--dx:-18px;--dy:-30px;animation-delay:.45s"/>
        <circle class="wspark" cx="670" cy="645" r="2" style="--dx:52px;--dy:-10px;animation-delay:.6s"/>
        <circle class="wspark" cx="670" cy="645" r="2.5" style="--dx:38px;--dy:22px;animation-delay:.75s"/>
      </g>
    </g>
    <!-- Держак поверх свечения, чтобы читался силуэт -->
    <g stroke-linecap="round" stroke-linejoin="round">
      <!-- Рычаг-скоба (прижимная, сзади сверху) -->
      <path d="M641 617 L653 622" stroke="#475569" stroke-width="3"/>
      <!-- Изолированная ручка -->
      <path d="M638 620 L654 629" stroke="#7F1D1D" stroke-width="9"/>
      <path d="M638 620 L654 629" stroke="#B91C1C" stroke-width="6"/>
      <!-- Латунные губки -->
      <rect x="652.5" y="627" width="9" height="8" rx="2" fill="#D97706" stroke="#334155" stroke-width="2.5" transform="rotate(35 657 631)"/>
      <!-- Электрод: покрытая часть и открытый кончик -->
      <path d="M660 633 L664 637" stroke="#9CA3AF" stroke-width="3.5"/>
      <!-- Раскалённое жало -->
      <circle cx="664.5" cy="637.5" r="2" fill="#FDE68A" stroke="none"/>
    </g>
  </g>
</svg>`;

/* Разметка экрана строится один раз при старте */
function buildMenu(){
  $("screen-menu").innerHTML =
    MENU_SVG +
    '<div class="balance-chip">' +
      '<svg width="22" height="22" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#FDE047" stroke="#334155" stroke-width="2.5"/><text x="12" y="17" text-anchor="middle" font-size="13" font-weight="900" fill="#334155">₽</text></svg>' +
      '<span id="balance-menu">1500 ₽</span>' +
    '</div>' +
    '<div class="menu-content">' +
      '<div class="title-wrap" style="position:relative;">' +
        '<!-- Векторная сварочная маска -->' +
        '<svg width="110" height="110" viewBox="0 0 120 120" style="filter:drop-shadow(0 6px 0 rgba(51,65,85,.4));">' +
          '<path d="M25 20 Q20 18 22 30 L26 78 Q28 100 60 104 Q92 100 94 78 L98 30 Q100 18 95 20 Z" fill="#F59E0B" stroke="#334155" stroke-width="5" stroke-linejoin="round"/>' +
          '<rect x="34" y="42" width="52" height="16" rx="8" fill="#334155"/>' +
          '<rect x="38" y="46" width="44" height="8" rx="4" fill="#7DD3FC"/>' +
          '<circle cx="30" cy="32" r="4" fill="#334155"/>' +
          '<circle cx="90" cy="32" r="4" fill="#334155"/>' +
          '<path d="M40 84 Q60 92 80 84" stroke="#334155" stroke-width="4" fill="none" stroke-linecap="round"/>' +
        '</svg>' +
        '<!-- Искры -->' +
        '<span class="spark" style="left:8px;top:14px;--dx:-26px;--dy:-20px;"></span>' +
        '<span class="spark" style="left:14px;top:30px;--dx:-30px;--dy:6px;animation-delay:.25s;"></span>' +
        '<span class="spark" style="left:6px;top:48px;--dx:-22px;--dy:22px;animation-delay:.5s;"></span>' +
        '<span class="spark" style="left:100px;top:20px;--dx:26px;--dy:-14px;animation-delay:.4s;"></span>' +
        '<span class="spark" style="left:104px;top:52px;--dx:28px;--dy:16px;animation-delay:.7s;"></span>' +
        '<h1 class="game-title">СВАРЩИК</h1>' +
      '</div>' +
      '<div class="subtitle"><span class="badge-fix">ОПТИМИЗИРУЕМ только сварку</span></div>' +
      '<div class="menu-buttons">' +
        '<button class="btn" id="btn-start">Начать варить</button>' +
        '<button class="btn secondary btn-locked" id="btn-coop">Кооператив<span class="soon-chip">скоро</span></button>' +
        '<button class="btn secondary" id="btn-shop">Магазин снаряжения</button>' +
        '<button class="btn secondary" id="btn-settings">Настройки</button>' +
      '</div>' +
      '<p style="margin-top:14px;font-size:12.5px;color:#FDE68A;text-shadow:0 1px 3px rgba(0,0,0,.7);font-style:italic;font-weight:600;">' +
        'Завод №7 гордится вами. Вероятно.' +
      '</p>' +
    '</div>' +
    '<div class="menu-footer">' +
      '<a class="btn-support" href="https://boosty.to/prirex" target="_blank" rel="noopener">💜 Поддержать проект</a>' +
      '<a class="dev-credit" href="https://github.com/Prirex" target="_blank" rel="noopener">' +
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>' +
        'Разработка от PriRex' +
      '</a>' +
    '</div>';
}

/* Вызывается при каждом показе меню */
function renderMenu(){ renderBalances(); }
