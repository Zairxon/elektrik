'use strict';
/* Темы, названия дат, значки, свои выпадающий список и календарь */
const THEMES = [
  ['warm',     '#f6f2ea', '#fffdf8', '#c2643b', {ru:'Тёплая', uzc:'Илиқ', uzl:'Iliq', en:'Warm'}],
  ['light',    '#f3f4f6', '#ffffff', '#2f6fd6', {ru:'Светлая', uzc:'Ёруғ', uzl:"Yorug'", en:'Light'}],
  ['mint',     '#edf5f0', '#fbfefc', '#2f8a5b', {ru:'Мятная', uzc:'Ялпиз', uzl:'Yalpiz', en:'Mint'}],
  ['lavender', '#f3f1f8', '#fdfcff', '#7a5bc4', {ru:'Лавандовая', uzc:'Лаванда', uzl:'Lavanda', en:'Lavender'}],
  ['rose',     '#faf0f2', '#fffcfd', '#c84f72', {ru:'Розовая', uzc:'Пушти', uzl:'Pushti', en:'Rose'}],
  ['dark',     '#161719', '#212327', '#e0895a', {ru:'Тёмная', uzc:'Қоронғи', uzl:"Qorong'i", en:'Dark'}],
  ['night',    '#0f1622', '#17202f', '#5b9cf0', {ru:'Ночная', uzc:'Тунги', uzl:'Tungi', en:'Night'}],
];
const MONTHS = {
  ru:['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'],
  uzc:['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'],
  uzl:['Yanvar','Fevral','Mart','Aprel','May','Iyun','Iyul','Avgust','Sentabr','Oktabr','Noyabr','Dekabr'],
  en:['January','February','March','April','May','June','July','August','September','October','November','December'],
};
const WD_SHORT = {
  ru:['Пн','Вт','Ср','Чт','Пт','Сб','Вс'], uzc:['Ду','Се','Чо','Па','Жу','Ша','Як'],
  uzl:['Du','Se','Cho','Pa','Ju','Sha','Ya'], en:['Mo','Tu','We','Th','Fr','Sa','Su'],
};
const WD_FULL = {
  ru:['Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье'],
  uzc:['Душанба','Сешанба','Чоршанба','Пайшанба','Жума','Шанба','Якшанба'],
  uzl:['Dushanba','Seshanba','Chorshanba','Payshanba','Juma','Shanba','Yakshanba'],
  en:['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'],
};
const ICON = {
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  del: '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  left: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
};
function placePopup(pop, anchor) {
  const r = anchor.getBoundingClientRect();
  document.body.appendChild(pop);
  const ph = pop.offsetHeight, pw = Math.max(pop.offsetWidth, pop.classList.contains('dd') ? r.width : 0);
  if (pop.classList.contains('dd')) pop.style.width = r.width + 'px';
  let top = r.bottom + 6;
  if (top + ph > innerHeight - 8) top = Math.max(8, r.top - ph - 6);
  let left = Math.min(r.left, innerWidth - pw - 8);
  pop.style.top = top + 'px'; pop.style.left = Math.max(8, left) + 'px';
  setTimeout(() => {
    const off = e => { if (!pop.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) { pop.remove(); document.removeEventListener('mousedown', off); } };
    document.addEventListener('mousedown', off);
  });
}
function dropdown(anchor, options, current, onPick) {
  closePopups();
  const dd = document.createElement('div'); dd.className = 'dd';
  dd.innerHTML = options.map(o => `<button data-v="${esc(o.value)}" class="${o.value === current ? 'on' : ''}">${o.color ? `<span class="dot" style="background:${o.color}"></span>` : ''}${esc(o.label)}</button>`).join('');
  dd.onclick = e => { const b = e.target.closest('button'); if (!b) return; dd.remove(); onPick(b.dataset.v); };
  placePopup(dd, anchor);
}
function calendar(anchor, value, onPick) {
  closePopups();
  const base = value ? new Date(value + 'T00:00') : new Date();
  let y = base.getFullYear(), m = base.getMonth();
  const cal = document.createElement('div'); cal.className = 'cal';
  const draw = () => {
    const first = (new Date(y, m, 1).getDay() + 6) % 7;
    const days = new Date(y, m + 1, 0).getDate();
    let cells = WD_SHORT[S.lang].map(w => `<div class="wd">${w}</div>`).join('');
    for (let i = 0; i < first; i++) cells += '<div></div>';
    for (let d = 1; d <= days; d++) {
      const v = `${y}-${pad(m + 1)}-${pad(d)}`;
      cells += `<button data-d="${v}" class="${v === todayIso() ? 'today' : ''} ${v === value ? 'sel' : ''}">${d}</button>`;
    }
    cal.innerHTML = `<div class="cal-head"><button class="icon-btn" data-n="-1">${ICON.left}</button>
      <span>${MONTHS[S.lang][m]} ${y}</span><button class="icon-btn" data-n="1">${ICON.right}</button></div>
      <div class="cal-grid">${cells}</div>
      <div class="cal-foot"><button data-x="clear">${t('clear')}</button><button data-x="today">${t('todayBtn')}</button></div>`;
  };
  cal.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.n) { m += +b.dataset.n; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } draw(); return; }
    if (b.dataset.d) { cal.remove(); onPick(b.dataset.d); }
    if (b.dataset.x === 'clear') { cal.remove(); onPick(''); }
    if (b.dataset.x === 'today') { cal.remove(); onPick(todayIso()); }
  };
  draw(); placePopup(cal, anchor);
}
