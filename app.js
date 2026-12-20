'use strict';
const APP_VERSION = '1.0.0';
const SITE = 'https://zairxon.github.io/elektrik/';
const APK_URL = 'https://github.com/Zairxon/elektrik/releases/download/latest/elektrik.apk';
const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const PLUG = NATIVE ? window.Capacitor.Plugins : {};

/* ================= ДАННЫЕ =================
objects:  {id,name,client,phone,address,status,note,start,end, deal|null, extras[], works[], mats[], pays[]}
students: {id,name,phone,rate,since,active,note, days:[{id,d,obj,on,k,sum}], pays:[{id,d,kind,sum,note}]} */
const KEY = 'elektrik.v1';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayIso = () => iso(new Date());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function normalize(s) {
  s = s && typeof s === 'object' ? s : {};
  const arr = x => Array.isArray(x) ? x : [];
  s.lang = s.lang in LI ? s.lang : 'ru';
  s.theme = THEMES.some(x => x[0] === s.theme) ? s.theme : 'light';
  s.me = s.me || { name: '', phone: '' };
  s.objects = arr(s.objects); s.students = arr(s.students);
  s.objects.forEach(o => ['extras', 'works', 'mats', 'pays'].forEach(k => o[k] = arr(o[k])));
  s.students.forEach(x => { x.days = arr(x.days); x.pays = arr(x.pays); });
  if (!Array.isArray(s.price)) s.price = PRESET_WORKS.map(([id, unit, names]) => ({ id: 'w_' + id, names, unit, price: 0 }));
  return s;
}
let S;
try { S = JSON.parse(localStorage.getItem(KEY)); } catch { S = null; }
S = normalize(S);
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch { toast(t('errStore')); return false; }
}
const commit = msg => { const ok = persist(); render(); if (ok && msg) toast(msg); };

const UI = { tab: localStorage.getItem(KEY + '.tab') || 'objects', obj: null, stu: null, objSeg: 'active', sec: 'deal', stuSec: 'days', day: todayIso(), dayObj: null, q: '' };

/* ================= ФОРМАТ ================= */
const tl = (lang, k, ...a) => { let s = T[k] ? T[k][LI[lang]] : k; a.forEach(v => { s = s.replace('%s', () => v); }); return s; };
const t = (k, ...a) => tl(S.lang, k, ...a);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = s => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${d}.${m}.${y}`; };
const group = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
const fmtMoney = (n, lang = S.lang) => { n = Math.round(n || 0); return (n < 0 ? '−' : '') + group(Math.abs(n)) + '\u00a0' + tl(lang, 'sum'); };
const fmtQty = q => String(Math.round(q * 1000) / 1000).replace('.', S.lang === 'en' ? '.' : ',');
const parseNum = s => { const n = parseFloat(String(s).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const unitName = (u, lang = S.lang) => (UNITS[u] || UNITS.pcs)[LI[lang]];
const unitOptions = () => Object.keys(UNITS).map(k => ({ value: k, label: unitName(k) }));
const wName = (w, lang = S.lang) => w.names ? w.names[LI[lang]] : w.name;
const byDateDesc = (a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0;

// Телефон: всегда +998, 9 цифр, группы 2-3-2-2
function phoneDigits(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (/^\s*\+?\s*998/.test(String(v))) d = d.slice(3);
  if (d.length > 9 && d.startsWith('998')) d = d.slice(3);
  return d;
}
function fmtPhone(d) {
  const p = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7)].filter(Boolean);
  return '+998 ' + p.join(' ');
}
function bindPhone(inp, onVal) {
  inp.addEventListener('input', e => {
    const deleting = (e.inputType || '').startsWith('delete');
    let raw = inp.value;
    if (deleting && !/^\+998/.test(raw) && '998'.startsWith(raw.replace(/\D/g, ''))) raw = '';
    const after = raw.slice(inp.selectionStart).replace(/\D/g, '').length; // цифр справа от курсора
    const d = phoneDigits(raw), v = fmtPhone(d);
    inp.value = v;
    let pos = v.length, left = Math.min(after, d.length);
    while (left > 0 && pos > 0) { pos--; if (/\d/.test(v[pos])) left--; }
    inp.setSelectionRange(pos, pos);
    onVal(d);
  });
}

/* ================= РАСЧЁТЫ ================= */
const rowSum = r => Math.round((+r.qty || 0) * (+r.price || 0));
const sumBy = (a, f) => a.reduce((s, x) => s + (+f(x) || 0), 0);
function objCalc(o) {
  const works = sumBy(o.works, rowSum);
  const extras = sumBy(o.extras, x => x.sum);
  const refund = sumBy(o.mats.filter(m => m.by === 'refund'), rowSum);
  const own = sumBy(o.mats.filter(m => m.by === 'incl'), rowSum);
  const fixed = !!(o.deal && o.deal.kind === 'fixed');
  const job = fixed ? +o.deal.sum || 0 : works;
  const total = job + extras + refund;
  const paid = sumBy(o.pays, p => p.sum);
  return { works, extras, refund, own, fixed, job, total, paid, left: total - paid };
}
function stuCalc(s) {
  const earned = sumBy(s.days, d => d.sum);
  const given = sumBy(s.pays, p => p.kind === 'ret' ? -p.sum : p.sum);
  return { days: sumBy(s.days, d => d.k), earned, given, bal: earned - given };
}
const dayLoad = (s, d, exceptId) => sumBy(s.days.filter(x => x.d === d && x.id !== exceptId), x => x.k);

/* ================= ОКНА ================= */
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toast.tm); toast.tm = setTimeout(() => el.classList.remove('show'), 3000);
}
function closePopups() { const p = document.querySelectorAll('.dd,.cal'); p.forEach(e => e.remove()); return p.length > 0; }
const sheets = [];
function sheet(html, onMount, { onDismiss, keep } = {}) {
  closePopups();
  const bd = document.createElement('div'); bd.className = 'backdrop'; bd.innerHTML = `<div class="sheet">${html}</div>`;
  const me = {};
  const close = () => { closePopups(); bd.remove(); const i = sheets.indexOf(me); if (i >= 0) sheets.splice(i, 1); };
  me.dismiss = () => { close(); onDismiss && onDismiss(); };
  // форму с введёнными данными случайное касание фона не закрывает
  bd.addEventListener('mousedown', e => { if (e.target === bd && !keep) me.dismiss(); });
  $('#layer').appendChild(bd); sheets.push(me); guard();
  onMount && onMount(bd.firstChild, close);
  return close;
}
function confirmBox({ title, msg, ok, okClass = 'danger' }) {
  return new Promise(res => sheet(`<h4>${esc(title)}</h4><p class="msg">${esc(msg)}</p>
    <div class="actions"><button class="btn ghost" data-b="no">${t('cancel')}</button><button class="btn ${okClass}" data-b="yes">${esc(ok)}</button></div>`, (el, close) => {
    el.querySelector('[data-b=no]').onclick = () => { close(); res(false); };
    el.querySelector('[data-b=yes]').onclick = () => { close(); res(true); };
  }, { onDismiss: () => res(false) }));
}

// Кнопка «Назад» телефона: сначала список/окно, потом карточка, потом выход
function closeTop() {
  if (closePopups()) return true;
  if (sheets.length) { sheets[sheets.length - 1].dismiss(); return true; }
  if (UI.tab === 'objects' && UI.obj) { UI.obj = null; render(); return true; }
  if (UI.tab === 'students' && UI.stu) { UI.stu = null; render(); return true; }
  return false;
}
function guard() { if (!NATIVE && !(history.state && history.state.g)) history.pushState({ g: 1 }, ''); }
if (NATIVE) PLUG.App && PLUG.App.addListener('backButton', () => { if (!closeTop()) PLUG.App.minimizeApp(); });
else window.addEventListener('popstate', () => {
  closeTop();
  if (sheets.length || (UI.tab === 'objects' && UI.obj) || (UI.tab === 'students' && UI.stu)) guard();
});

/* ================= ФОРМА =================
поле: {key,type:text|textarea|date|select|choice|amount|num|phone|hint,label,value,options,required,show(vals)} */
function openForm({ title, fields, onSave, onDelete, check }) {
  const V = {};
  fields.forEach(f => { V[f.key] = f.type === 'phone' ? phoneDigits(f.value) : f.value ?? ''; });
  const html = f => {
    const lab = `<label>${esc(f.label)}</label>`, k = `data-k="${f.key}"`;
    switch (f.type) {
      case 'hint': return `<div class="hint">${esc(f.label)}</div>`;
      case 'textarea': return `${lab}<textarea class="input" ${k}>${esc(V[f.key])}</textarea>`;
      case 'date': case 'select': return `${lab}<button type="button" class="input picker" ${k} data-pick="${f.type}"></button>`;
      case 'choice': return `${lab}<div class="chips-pick wrap" ${k}>${f.options.map(o => `<button type="button" data-v="${esc(o.value)}">${esc(o.label)}</button>`).join('')}</div>`;
      case 'amount': return `${lab}<input class="input" inputmode="numeric" ${k} placeholder="0" value="${V[f.key] ? group(V[f.key]) : ''}">`;
      case 'num': return `${lab}<input class="input" inputmode="decimal" ${k} placeholder="0" value="${V[f.key] ? fmtQty(V[f.key]) : ''}">`;
      case 'phone': return `${lab}<input class="input" type="tel" inputmode="tel" autocomplete="off" ${k} value="${fmtPhone(V[f.key])}">`;
      default: return `${lab}<input class="input" autocomplete="off" ${k} value="${esc(V[f.key])}">`;
    }
  };
  sheet(`<h4>${esc(title)}</h4>${fields.map(f => `<div class="field" data-f="${f.key}">${html(f)}<div class="err hidden"></div></div>`).join('')}
    <div class="actions">${onDelete ? `<button class="btn ghost" data-b="del" style="flex:0;color:var(--red)">${t('del')}</button>` : ''}
    <button class="btn ghost" data-b="cancel">${t('cancel')}</button><button class="btn" data-b="save">${t('save')}</button></div>`, (el, close) => {
    const node = f => el.querySelector(`[data-k="${f.key}"]`);
    const shown = f => !f.show || f.show(V);
    const setErr = (key, msg) => { const b = el.querySelector(`[data-f="${key}"] .err`); b.textContent = msg; b.classList.toggle('hidden', !msg); };
    const refresh = () => fields.forEach(f => {
      el.querySelector(`[data-f="${f.key}"]`).classList.toggle('hidden', !shown(f));
      const n = node(f), ph = `<span class="ph">${t('choose')}</span>`;
      if (f.type === 'date') n.innerHTML = (V[f.key] ? `<span>${fmtDate(V[f.key])}</span>` : ph) + ICON.cal;
      if (f.type === 'select') { const o = f.options.find(o => o.value === V[f.key]); n.innerHTML = (o ? `<span>${esc(o.label)}</span>` : ph) + ICON.down; }
      if (f.type === 'choice') n.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === V[f.key]));
    });
    refresh();
    el.addEventListener('click', e => {
      const p = e.target.closest('[data-pick]');
      if (p) {
        const f = fields.find(f => f.key === p.dataset.k), set = v => { V[f.key] = v; setErr(f.key, ''); refresh(); };
        if (f.type === 'date') calendar(p, V[f.key], set); else dropdown(p, f.options, V[f.key], set);
      }
      const c = e.target.closest('.chips-pick button');
      if (c) { V[c.parentElement.dataset.k] = c.dataset.v; refresh(); }
    });
    fields.forEach(f => {
      const inp = node(f); if (!inp || !/INPUT|TEXTAREA/.test(inp.tagName)) return;
      if (f.type === 'phone') {
        bindPhone(inp, d => { V[f.key] = d; setErr(f.key, d.length > 9 ? t('errPhone') : ''); });
        inp.addEventListener('blur', () => setErr(f.key, V[f.key].length && V[f.key].length !== 9 ? t('errPhone') : ''));
        return;
      }
      inp.addEventListener('input', () => {
        setErr(f.key, '');
        if (f.type === 'amount') { const d = inp.value.replace(/\D/g, '').slice(0, 12); V[f.key] = d ? +d : ''; inp.value = d ? group(+d) : ''; }
        else if (f.type === 'num') V[f.key] = parseNum(inp.value);
        else V[f.key] = inp.value;
      });
    });
    el.querySelector('[data-b=cancel]').onclick = close;
    if (onDelete) el.querySelector('[data-b=del]').onclick = () => { close(); onDelete(); };
    el.querySelector('[data-b=save]').onclick = () => {
      let bad = null;
      fields.forEach(f => {
        if (f.type === 'hint') return;
        if (typeof V[f.key] === 'string') V[f.key] = V[f.key].trim();
        let msg = '';
        if (shown(f)) {
          if (f.type === 'phone') { if (V[f.key].length && V[f.key].length !== 9) msg = t('errPhone'); }
          else if (f.required && f.type === 'amount') { if (!(V[f.key] > 0)) msg = t('errAmount'); }
          else if (f.required && f.type === 'num') { if (!(V[f.key] > 0)) msg = t('errNum'); }
          else if (f.required && !V[f.key]) msg = t('errReq');
        }
        setErr(f.key, msg); if (msg && !bad) bad = f.key;
      });
      if (!bad && check) { const r = check(V); if (r) { setErr(r[0], r[1]); bad = r[0]; } }
      if (bad) { el.querySelector(`[data-f="${bad}"]`).scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      const out = { ...V };
      fields.forEach(f => {
        if (f.type === 'phone') out[f.key] = V[f.key] ? fmtPhone(V[f.key]) : '';
        if (f.type === 'amount' || f.type === 'num') out[f.key] = +V[f.key] || 0;
        if (f.type === 'hint') delete out[f.key];
      });
      close(); onSave(out);
    };
  }, { keep: true });
}
async function remove(list, item, name, msg) {
  if (!await confirmBox({ title: t('confirmTitle'), msg: msg || t('confirmDel', name), ok: t('del') })) return false;
  const i = list.indexOf(item); if (i >= 0) list.splice(i, 1);
  commit(t('tDeleted', name)); return true;
}

/* ================= ОБЪЕКТЫ ================= */
const getObj = id => S.objects.find(o => o.id === id);
const getStu = id => S.students.find(x => x.id === id);
const STATUS = { plan: ['stPlan', 'mid'], work: ['stWork', 'blue'], done: ['stDone', 'low'] };
const empty = (ico, text) => `<div class="empty"><div class="big">${ico}</div>${text}</div>`;
const kv = (k, v, cls = '') => `<div class="kv ${cls}"><span>${esc(k)}</span><b>${v}</b></div>`;
const leftLine = c => c.left > 0 ? [t('left'), fmtMoney(c.left), 'red'] : c.left < 0 ? [t('overpaid'), fmtMoney(-c.left), 'amber'] : c.total > 0 ? [t('paidAll'), '✓', 'green'] : null;

function objForm(o) {
  openForm({
    title: t(o ? 'editObj' : 'newObj'),
    fields: [
      { key: 'name', label: t('fObjName'), value: o?.name, required: true },
      { key: 'client', label: t('fClient'), value: o?.client },
      { key: 'phone', type: 'phone', label: t('fPhone'), value: o?.phone },
      { key: 'address', label: t('fAddress'), value: o?.address },
      { key: 'status', type: 'choice', label: t('fStatus'), value: o?.status || 'work', options: Object.keys(STATUS).map(k => ({ value: k, label: t(STATUS[k][0]) })) },
      { key: 'note', type: 'textarea', label: t('fNote'), value: o?.note },
    ],
    onSave: v => {
      if (o) Object.assign(o, v);
      else { o = { id: uid(), created: todayIso(), start: '', end: '', deal: null, extras: [], works: [], mats: [], pays: [], ...v }; S.objects.unshift(o); openObj(o.id, 'deal'); }
      commit(t('tSaved', o.name));
    },
    onDelete: o && (async () => {
      const ok = await confirmBox({ title: t('confirmTitle'), msg: t('delObj', o.name), ok: t('del') });
      if (!ok) return;
      S.students.forEach(s => s.days.forEach(d => { if (d.obj === o.id) { d.obj = ''; d.on = o.name; } }));
      S.objects = S.objects.filter(x => x !== o); UI.obj = null; commit(t('tDeleted', o.name));
    }),
  });
}
function openObj(id, sec) { UI.tab = 'objects'; UI.obj = id; UI.sec = sec || 'deal'; guard(); scrollTo(0, 0); render(); }

function renderObjects() {
  const o = UI.obj && getObj(UI.obj);
  if (o) return renderObj(o);
  UI.obj = null;
  const owe = sumBy(S.objects, o => Math.max(0, objCalc(o).left));
  const isDone = UI.objSeg === 'done';
  const list = S.objects.filter(o => (o.status === 'done') === isDone);
  if (!isDone) list.sort((a, b) => (a.status === 'plan') - (b.status === 'plan') || (a.end || '9999').localeCompare(b.end || '9999'));
  const days = S.backupAt ? (Date.now() - new Date(S.backupAt + 'T00:00')) / 864e5 : 999;
  const remind = days > 14 && S.objects.length + S.students.length > 1;
  return `<h2>${t('tabObjects')}</h2>
    ${remind ? `<div class="card note"><div>${t('remind')}</div><button class="btn small" data-a="export">${t('exportBtn')}</button></div>` : ''}
    ${S.objects.length ? `<div class="card sumcard"><span>${t('clientsOwe')}</span><div class="total">${fmtMoney(owe)}</div></div>
    <div class="seg"><button data-a="objSeg" data-x="active" class="${isDone ? '' : 'on'}">${t('segActive')}</button><button data-a="objSeg" data-x="done" class="${isDone ? 'on' : ''}">${t('segDone')}</button></div>` : ''}
    ${list.length ? list.map(objCard).join('') : isDone ? empty('📁', t('emptyDone')) : empty('⚡', t('emptyObj'))}`;
}
const endChip = o => o.end ? `<span class="chip ${o.status !== 'done' && o.end < todayIso() ? 'late' : ''}">${t('until', fmtDate(o.end))}</span>` : '';
const stChip = o => { const s = STATUS[o.status] || STATUS.work; return `<span class="chip ${s[1]}">${t(s[0])}</span>`; };
function objCard(o) {
  const l = leftLine(objCalc(o)), sub = [o.client, o.address].filter(Boolean).join(' · ');
  return `<button class="card row-card" data-a="openObj" data-x="${o.id}"><div class="name">${esc(o.name)}</div>
    ${sub ? `<div class="sub">${esc(sub)}</div>` : ''}<div class="chips">${stChip(o)}${endChip(o)}</div>${l ? kv(l[0], l[1], l[2]) : ''}</button>`;
}
const SECS = { deal: 'sDeal', works: 'sWorks', mats: 'sMats', pays: 'sPays' };
function renderObj(o) {
  const c = objCalc(o), l = leftLine(c);
  const body = { deal: secDeal, works: secWorks, mats: secMats, pays: secPays }[UI.sec](o, c);
  return `<div class="head"><button class="icon-btn" data-a="back" aria-label="${t('back')}">${ICON.left}</button><h2>${esc(o.name)}</h2><button class="icon-btn" data-a="editObj" aria-label="${t('edit')}">${ICON.edit}</button></div>
    <div class="card">
      ${o.client || o.phone ? `<div class="contact"><div><b>${esc(o.client || t('client'))}</b>${o.phone ? `<div class="sub">${esc(o.phone)}</div>` : ''}</div>${o.phone ? `<a class="btn ghost small" href="tel:${o.phone.replace(/\s/g, '')}">${t('call')}</a>` : ''}</div>` : ''}
      ${o.address ? `<div class="sub">${esc(o.address)}</div>` : ''}${o.note ? `<div class="sub pre">${esc(o.note)}</div>` : ''}
      <div class="chips">${stChip(o)}${endChip(o)}</div>
      ${kv(t('total'), fmtMoney(c.total))}${kv(t('paid'), fmtMoney(c.paid))}${l ? kv(l[0], l[1], l[2] + ' big') : ''}
    </div>
    <div class="seg">${Object.keys(SECS).map(k => `<button data-a="sec" data-x="${k}" class="${UI.sec === k ? 'on' : ''}">${t(SECS[k])}</button>`).join('')}</div>${body}`;
}

/* --- Устный договор --- */
const MATBY = { client: 'mbClient', refund: 'mbRefund', incl: 'mbIncl' };
function secDeal(o, c) {
  const d = o.deal;
  if (!d) return empty('🤝', t('emptyDeal')) + `<button class="btn wide" data-a="deal">${t('writeDeal')}</button>`;
  return `<div class="card"><div class="contact"><b>${t('dealTitle')}</b><button class="icon-btn" data-a="deal" aria-label="${t('edit')}">${ICON.edit}</button></div>
      ${d.text ? `<div class="pre agreed">${esc(d.text)}</div>` : ''}
      ${kv(t('fDealDate'), fmtDate(d.d))}${kv(t('fPriceKind'), c.fixed ? fmtMoney(c.job) : `${t('kEst')}: ${fmtMoney(c.job)}`)}
      ${d.advance ? kv(t('fAdvance'), fmtMoney(d.advance)) : ''}${o.start ? kv(t('fStart'), fmtDate(o.start)) : ''}${o.end ? kv(t('fEnd'), fmtDate(o.end)) : ''}
      ${kv(t('fMatBy'), t(MATBY[d.mats]))}${d.warranty ? kv(t('fWarranty'), fmtQty(d.warranty)) : ''}
      ${d.terms ? `<div class="sub" style="margin-top:10px">${t('fTerms')}</div><div class="pre">${esc(d.terms)}</div>` : ''}</div>
    <h3>${t('extras')}</h3>
    ${[...o.extras].sort(byDateDesc).map(x => `<button class="card row-card" data-a="extra" data-x="${x.id}"><div class="name">${esc(x.text)}</div>${kv(fmtDate(x.d), x.sum ? (x.sum > 0 ? '+' : '') + fmtMoney(x.sum) : t('exZero'))}</button>`).join('')}
    <button class="btn ghost wide" data-a="extra">${t('addExtra')}</button>
    <button class="btn wide" data-a="share">${t('share')}</button>`;
}
function dealForm(o) {
  const d = o.deal;
  openForm({
    title: t('dealTitle'),
    fields: [
      { key: 'text', type: 'textarea', label: t('fDealText'), value: d?.text },
      { key: 'd', type: 'date', label: t('fDealDate'), value: d?.d || todayIso(), required: true },
      { key: 'kind', type: 'choice', label: t('fPriceKind'), value: d?.kind || 'fixed', options: [{ value: 'fixed', label: t('kFixed') }, { value: 'est', label: t('kEst') }] },
      { key: 'sum', type: 'amount', label: t('fDealSum'), value: d?.sum, required: true, show: v => v.kind === 'fixed' },
      { key: 'advance', type: 'amount', label: t('fAdvance'), value: d?.advance },
      { key: 'start', type: 'date', label: t('fStart'), value: o.start },
      { key: 'end', type: 'date', label: t('fEnd'), value: o.end },
      { key: 'mats', type: 'select', label: t('fMatBy'), value: d?.mats || 'client', options: Object.keys(MATBY).map(k => ({ value: k, label: t(MATBY[k]) })) },
      { key: 'warranty', type: 'num', label: t('fWarranty'), value: d?.warranty },
      { key: 'terms', type: 'textarea', label: t('fTerms'), value: d?.terms },
    ],
    check: v => v.start && v.end && v.end < v.start ? ['end', t('errDates')] : null,
    onSave: ({ start, end, ...v }) => { o.start = start; o.end = end; o.deal = v; commit(t('tSaved', t('dealTitle'))); },
  });
}
function extraForm(o, x) {
  openForm({
    title: t('extras'),
    fields: [
      { key: 'text', type: 'textarea', label: t('fExtraText'), value: x?.text, required: true },
      { key: 'd', type: 'date', label: t('fDate'), value: x?.d || todayIso(), required: true },
      { key: 'sign', type: 'choice', label: t('fPriceKind'), value: !x || x.sum > 0 ? 'plus' : x.sum < 0 ? 'minus' : 'zero', options: [['plus', 'exPlus'], ['minus', 'exMinus'], ['zero', 'exZero']].map(([v, k]) => ({ value: v, label: t(k) })) },
      { key: 'sum', type: 'amount', label: t('fSum'), value: x ? Math.abs(x.sum) : '', required: true, show: v => v.sign !== 'zero' },
    ],
    onSave: v => {
      const n = { d: v.d, text: v.text, sum: v.sign === 'zero' ? 0 : v.sign === 'minus' ? -v.sum : v.sum };
      if (x) Object.assign(x, n); else o.extras.push({ id: uid(), ...n });
      commit(t('tSaved', v.text));
    },
    onDelete: x && (() => remove(o.extras, x, x.text)),
  });
}
function dealText(o, lang) {
  const L = (k, ...a) => tl(lang, k, ...a), M = n => fmtMoney(n, lang).replace(/\u00a0/g, ' '), c = objCalc(o), d = o.deal, out = [];
  const line = (k, v) => { if (v) out.push(`${L(k)}: ${v}`); };
  out.push(`⚡ ${L('dealTitle')}, ${fmtDate(d.d)}`, '');
  line('object', [o.name, o.address].filter(Boolean).join(', ')); line('client', [o.client, o.phone].filter(Boolean).join(', ')); line('master', [S.me.name, S.me.phone].filter(Boolean).join(', '));
  if (d.text) out.push('', `${L('fDealText')}:`, d.text);
  if (o.works.length) {
    out.push('', `${L('works')}:`);
    o.works.forEach((w, i) => out.push(`${i + 1}. ${wName(w, lang)}: ${fmtQty(w.qty)} ${unitName(w.unit, lang)}${!c.fixed && w.price ? ` × ${M(w.price)} = ${M(rowSum(w))}` : ''}`));
  }
  if (o.extras.length) { out.push('', `${L('extras')}:`); o.extras.forEach(x => out.push(`• ${fmtDate(x.d)}: ${x.text}${x.sum ? ` (${x.sum > 0 ? '+' : ''}${M(x.sum)})` : ''}`)); }
  out.push(''); line('fDealSum', M(c.job + c.extras));
  if (c.refund) line('matsRefund', M(c.refund));
  if (d.advance) line('fAdvance', M(d.advance));
  if (c.paid) { line('paid', M(c.paid)); if (c.left > 0) line('left', M(c.left)); }
  line('fStart', fmtDate(o.start)); line('fEnd', fmtDate(o.end)); line('fMatBy', L(MATBY[d.mats]));
  if (d.warranty) line('fWarranty', fmtQty(d.warranty));
  if (d.terms) out.push('', `${L('fTerms')}:`, d.terms);
  return out.join('\n');
}
async function copyText(text, area) {
  try { await navigator.clipboard.writeText(text); }
  catch { area.focus(); area.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* ниже сообщение */ } if (!ok) return toast(t('copyBad')); }
  toast(t('copied'));
}
function shareSheet(o) {
  let lang = S.lang;
  const canShare = NATIVE ? !!PLUG.Share : !!navigator.share;
  sheet(`<h4>${t('share')}</h4><div class="field"><label>${t('shareLang')}</label><div class="chips-pick wrap">${LANGS.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('')}</div></div>
    <textarea class="input tall"></textarea>
    <div class="actions"><button class="btn ghost" data-b="copy">${t('copy')}</button>${canShare ? `<button class="btn" data-b="send">${t('send')}</button>` : ''}</div>`, (el, close) => {
    const area = el.querySelector('textarea');
    const draw = () => { area.value = dealText(o, lang); el.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === lang)); };
    draw();
    el.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { lang = b.dataset.v; draw(); });
    el.querySelector('[data-b=copy]').onclick = () => copyText(area.value, area);
    if (canShare) el.querySelector('[data-b=send]').onclick = async () => {
      try { await (NATIVE ? PLUG.Share.share({ text: area.value }) : navigator.share({ text: area.value })); close(); } catch { /* пользователь закрыл окно отправки */ }
    };
  });
}

/* --- Смета --- */
function secWorks(o, c) {
  const done = o.works.filter(w => w.done).length;
  return (o.works.length ? `${c.fixed ? `<div class="hint" style="margin-bottom:10px">${t('estDiff', fmtMoney(c.job))}</div>` : ''}
    <div class="card">${o.works.map(w => `<div class="line"><button class="check ${w.done ? 'on' : ''}" data-a="workDone" data-x="${w.id}" aria-label="${t('stDone')}"></button>
      <button class="line-b" data-a="work" data-x="${w.id}"><span class="name">${esc(wName(w))}</span><span class="sub">${fmtQty(w.qty)} ${unitName(w.unit)}${w.price ? ` × ${fmtMoney(w.price)}` : ''}</span></button>
      <b>${w.price ? fmtMoney(rowSum(w)) : `<span class="chip mid">${t('noPrice')}</span>`}</b></div>`).join('')}
      ${kv(t('worksTotal'), fmtMoney(c.works), 'big')}<div class="sub">${t('doneN', done, o.works.length)}</div></div>` : empty('🧾', t('emptyWorks')))
    + `<button class="btn wide" data-a="pickWorks">${t('addWorks')}</button><button class="btn ghost wide" data-a="work">${t('ownWork')}</button>`;
}
function workForm(o, w) {
  openForm({
    title: w ? wName(w) : t('ownWork'),
    fields: [
      ...(w && w.names ? [] : [{ key: 'name', label: t('fWork'), value: w?.name, required: true }]),
      { key: 'qty', type: 'num', label: t('fQty'), value: w?.qty, required: true },
      { key: 'unit', type: 'select', label: t('fUnit'), value: w?.unit || 'pcs', options: unitOptions() },
      { key: 'price', type: 'amount', label: t('fPrice'), value: w?.price },
    ],
    onSave: v => {
      if (w) {
        Object.assign(w, v);
        const p = S.price.find(p => p.id === w.pid); if (p && !p.price) p.price = v.price; // первая цена запоминается в прайсе
      } else o.works.push(w = { id: uid(), done: false, ...v });
      commit(t('tSaved', wName(w)));
    },
    onDelete: w && (() => remove(o.works, w, wName(w))),
  });
}
function pickWorks(o) {
  const q = {};
  sheet(`<h4>${t('addWorks')}</h4><input class="input search" placeholder="${t('search')}"><div class="pick-list"></div>
    <div class="actions"><button class="btn ghost" data-b="no">${t('cancel')}</button><button class="btn" data-b="ok">${t('add')}</button></div>`, (el, close) => {
    const box = el.querySelector('.pick-list'), s = el.querySelector('.search');
    const draw = () => {
      const f = s.value.trim().toLowerCase(), list = S.price.filter(p => wName(p).toLowerCase().includes(f));
      box.innerHTML = list.length ? list.map(p => `<label class="pickq"><span><span class="name">${esc(wName(p))}</span><span class="sub">${p.price ? fmtMoney(p.price) : t('noPrice')} / ${unitName(p.unit)}</span></span>
        <input class="input" inputmode="decimal" placeholder="0" data-p="${p.id}" value="${esc(q[p.id] || '')}"></label>`).join('') : empty('🔍', t('notFound'));
    };
    draw(); s.oninput = draw;
    box.oninput = e => { if (e.target.dataset.p) q[e.target.dataset.p] = e.target.value; };
    el.querySelector('[data-b=no]').onclick = close;
    el.querySelector('[data-b=ok]').onclick = () => {
      const add = S.price.filter(p => parseNum(q[p.id]) > 0);
      if (!add.length) return toast(t('pickNone'));
      add.forEach(p => o.works.push({ id: uid(), pid: p.id, ...(p.names ? { names: p.names } : { name: p.name }), unit: p.unit, price: p.price, qty: parseNum(q[p.id]), done: false }));
      close(); commit(t('tWorksAdded', add.length));
    };
  }, { keep: true });
}

/* --- Материалы --- */
const PAYER = { refund: 'pRefund', incl: 'pIncl', client: 'pClient' };
function secMats(o, c) {
  return (o.mats.length ? `<div class="card">${[...o.mats].sort(byDateDesc).map(m => `<div class="line"><button class="line-b" data-a="mat" data-x="${m.id}"><span class="name">${esc(m.name)}</span>
      <span class="sub">${fmtDate(m.d)} · ${fmtQty(m.qty)} ${unitName(m.unit)}${m.price ? ` × ${fmtMoney(m.price)}` : ''}</span><span class="chip ${m.by === 'refund' ? 'mid' : ''}">${t(PAYER[m.by])}</span></button><b>${m.price ? fmtMoney(rowSum(m)) : ''}</b></div>`).join('')}
      ${c.refund ? kv(t('matsRefund'), fmtMoney(c.refund), 'big') : ''}${c.own ? kv(t('matsOwn'), fmtMoney(c.own), 'big') : ''}</div>` : empty('🧰', t('emptyMats')))
    + `<button class="btn wide" data-a="mat">${t('addMat')}</button>`;
}
function matForm(o, m) {
  openForm({
    title: m ? m.name : t('addMat'),
    fields: [
      { key: 'name', label: t('fMat'), value: m?.name, required: true },
      { key: 'qty', type: 'num', label: t('fQty'), value: m ? m.qty : 1, required: true },
      { key: 'unit', type: 'select', label: t('fUnit'), value: m?.unit || 'pcs', options: unitOptions().filter(u => !['pt', 'hour', 'job'].includes(u.value)) },
      { key: 'by', type: 'choice', label: t('fPayer'), value: m?.by || o.deal?.mats || 'refund', options: Object.keys(PAYER).map(k => ({ value: k, label: t(PAYER[k]) })) },
      // без цены чужие деньги не посчитать, у купленного клиентом цена не обязательна
      { key: 'price', type: 'amount', label: t('fPrice'), value: m?.price },
      { key: 'd', type: 'date', label: t('fMatDate'), value: m?.d || todayIso(), required: true },
    ],
    check: v => v.by !== 'client' && !(v.price > 0) ? ['price', t('errAmount')] : null,
    onSave: v => { if (m) Object.assign(m, v); else o.mats.push({ id: uid(), ...v }); commit(t('tSaved', v.name)); },
    onDelete: m && (() => remove(o.mats, m, m.name)),
  });
}

/* --- Оплаты клиента --- */
function secPays(o, c) {
  return (o.pays.length ? `<div class="card">${[...o.pays].sort(byDateDesc).map(p => `<div class="line"><button class="line-b" data-a="pay" data-x="${p.id}"><span class="name">${fmtDate(p.d)}</span>${p.note ? `<span class="sub">${esc(p.note)}</span>` : ''}</button><b>${fmtMoney(p.sum)}</b></div>`).join('')}
    ${kv(t('paid'), fmtMoney(c.paid), 'big')}</div>` : empty('💵', t('emptyPays'))) + `<button class="btn wide" data-a="pay">${t('addPay')}</button>`;
}
function payForm(o, p) {
  const first = !p && !o.pays.length && o.deal?.advance;
  openForm({
    title: t('payFrom'),
    fields: [
      { key: 'sum', type: 'amount', label: t('fSum'), value: p?.sum || first || '', required: true },
      { key: 'd', type: 'date', label: t('fDate'), value: p?.d || todayIso(), required: true },
      { key: 'note', label: t('fNote'), value: p ? p.note : first ? t('kAdv') : '' },
    ],
    onSave: v => { if (p) Object.assign(p, v); else o.pays.push({ id: uid(), ...v }); commit(t('tPay', fmtMoney(v.sum))); },
    onDelete: p && (() => remove(o.pays, p, `${fmtDate(p.d)}, ${fmtMoney(p.sum)}`)),
  });
}

/* ================= ОТМЕТКА ДНЯ ================= */
const objOptions = keep => [...S.objects.filter(o => o.status !== 'done' || o.id === keep).map(o => ({ value: o.id, label: o.name })), { value: '', label: t('noObject') }];
const dayObjName = d => d.obj && getObj(d.obj)?.name || d.on || t('noObject');
const lenName = k => t(k >= 1 ? 'full' : 'half');
const shiftDay = (d, n) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + n); return iso(x); };
function curDayObj() {
  const list = S.objects.filter(o => o.status !== 'done');
  if (UI.dayObj === null || (UI.dayObj && !list.some(o => o.id === UI.dayObj))) UI.dayObj = (list.find(o => o.status === 'work') || list[0])?.id || '';
  return UI.dayObj;
}
function renderDays() {
  const d = UI.day, act = S.students.filter(s => s.active !== false || dayLoad(s, d));
  if (!S.students.length) return `<h2>${t('tabDays')}</h2>` + empty('🧑‍🔧', t('emptyStu')) + `<button class="btn wide" data-a="newStu">${t('newStu')}</button>`;
  const cur = getObj(curDayObj()), all = sumBy(act, s => sumBy(s.days.filter(x => x.d === d), x => x.sum));
  const wd = WD_FULL[S.lang][(new Date(d + 'T12:00').getDay() + 6) % 7];
  return `<h2>${t('tabDays')}</h2>
    <div class="month-nav"><button class="icon-btn" data-a="dayMove" data-x="-1">${ICON.left}</button><button class="day-pick" data-a="dayPick"><b>${fmtDate(d)}</b><span class="sub">${d === todayIso() ? t('todayBtn') + ', ' : ''}${wd}</span></button><button class="icon-btn" data-a="dayMove" data-x="1">${ICON.right}</button></div>
    <div class="card"><div class="field" style="margin:0"><label>${t('object')}</label><button class="input picker" data-a="dayObj"><span>${esc(cur ? cur.name : t('noObject'))}</span>${ICON.down}</button></div></div>
    ${act.map(s => {
      const recs = s.days.filter(x => x.d === d), load = dayLoad(s, d);
      return `<div class="card"><div class="contact"><b>${esc(s.name)}</b>${recs.length ? '' : `<span class="chip">${t('notMarked')}</span>`}</div>
        ${recs.map(r => `<div class="line"><button class="line-b" data-a="dayEdit" data-s="${s.id}" data-x="${r.id}"><span class="name">${lenName(r.k)}</span><span class="sub">${esc(dayObjName(r))}</span></button><b>${fmtMoney(r.sum)}</b><button class="icon-btn del" data-a="dayDel" data-s="${s.id}" data-x="${r.id}" aria-label="${t('del')}">${ICON.del}</button></div>`).join('')}
        ${load < 1 ? `<div class="two">${load ? '' : `<button class="btn small" data-a="mark" data-s="${s.id}" data-x="1">${t('full')}</button>`}<button class="btn ghost small" data-a="mark" data-s="${s.id}" data-x="0.5">${t('half')}</button></div>` : ''}</div>`;
    }).join('')}
    ${all ? `<div class="card">${kv(t('dayTotal'), fmtMoney(all), 'big')}</div>` : ''}`;
}
function dayForm(s, r) {
  openForm({
    title: `${s.name}: ${t(r ? 'editDay' : 'addDay')}`,
    fields: [
      { key: 'd', type: 'date', label: t('fDate'), value: r?.d || todayIso(), required: true },
      { key: 'obj', type: 'select', label: t('object'), value: r ? r.obj : curDayObj(), options: objOptions(r?.obj) },
      { key: 'k', type: 'choice', label: t('fLen'), value: r && r.k < 1 ? '0.5' : '1', options: [{ value: '1', label: t('full') }, { value: '0.5', label: t('half') }] },
      ...(r ? [{ key: 'sum', type: 'amount', label: t('earned'), value: r.sum }] : []),
    ],
    check: v => dayLoad(s, v.d, r?.id) + +v.k > 1 ? ['d', t('errDayFull', s.name, fmtDate(v.d))] : null,
    onSave: v => {
      const k = +v.k;
      if (r) {
        // если сменили длительность, а сумму не трогали, пересчитать по той же дневной оплате
        const sum = k !== r.k && v.sum === r.sum ? Math.round(r.sum / r.k * k) : v.sum;
        if (v.obj) delete r.on;
        Object.assign(r, { d: v.d, obj: v.obj, k, sum });
      } else s.days.push({ id: uid(), d: v.d, obj: v.obj, k, sum: Math.round((s.rate || 0) * k) });
      commit(t('tSaved', `${s.name}, ${fmtDate(v.d)}, ${lenName(k)}`));
    },
    onDelete: r && (() => remove(s.days, r, `${s.name}, ${fmtDate(r.d)}, ${lenName(r.k)}`)),
  });
}

/* ================= УЧЕНИКИ ================= */
const balLine = b => b > 0 ? [t('toPay'), fmtMoney(b), 'green'] : b < 0 ? [t('owes'), fmtMoney(-b), 'red'] : [t('settled'), '✓', ''];
function stuForm(s) {
  openForm({
    title: t(s ? 'editStu' : 'newStu'),
    fields: [
      { key: 'name', label: t('fStuName'), value: s?.name, required: true },
      { key: 'phone', type: 'phone', label: t('fPhone'), value: s?.phone },
      { key: 'rate', type: 'amount', label: t('fRate'), value: s?.rate },
      ...(s ? [{ key: 'h', type: 'hint', label: t('rateHint') }] : []),
      { key: 'since', type: 'date', label: t('fSince'), value: s ? s.since : todayIso() },
      ...(s ? [{ key: 'active', type: 'choice', label: t('fStatus'), value: s.active === false ? 'no' : 'yes', options: [{ value: 'yes', label: t('actYes') }, { value: 'no', label: t('actNo') }] }] : []),
      { key: 'note', type: 'textarea', label: t('fNote'), value: s?.note },
    ],
    onSave: v => {
      v.active = v.active !== 'no';
      if (s) Object.assign(s, v); else S.students.push(s = { id: uid(), days: [], pays: [], ...v });
      commit(t('tSaved', s.name));
    },
    onDelete: s && (async () => { if (await remove(S.students, s, s.name, t('delStu', s.name))) { UI.stu = null; render(); } }),
  });
}
function renderStudents() {
  const s = UI.stu && getStu(UI.stu);
  if (s) return renderStu(s);
  UI.stu = null;
  if (!S.students.length) return `<h2>${t('tabStudents')}</h2>` + empty('🧑‍🔧', t('emptyStu'));
  const bals = S.students.map(s => stuCalc(s).bal), pay = sumBy(bals, b => Math.max(0, b)), owe = sumBy(bals, b => Math.max(0, -b));
  const card = s => {
    const c = stuCalc(s), l = balLine(c.bal);
    return `<button class="card row-card" data-a="openStu" data-x="${s.id}"><div class="name">${esc(s.name)}</div><div class="chips">${s.active === false ? `<span class="chip">${t('actNo')}</span>` : ''}<span class="chip">${t('daysN', fmtQty(c.days))}</span>${s.rate ? `<span class="chip">${t('fRate')}: ${fmtMoney(s.rate)}</span>` : ''}</div>${kv(l[0], l[1], l[2])}</button>`;
  };
  return `<h2>${t('tabStudents')}</h2><div class="card sumcard"><span>${t('toPayAll')}</span><div class="total">${fmtMoney(pay)}</div>${owe ? kv(t('oweAll'), fmtMoney(owe), 'red') : ''}</div>
    ${[...S.students].sort((a, b) => (a.active === false) - (b.active === false)).map(card).join('')}`;
}
const PK = { pay: 'kPay', adv: 'kAdv', ret: 'kRet' };
function renderStu(s) {
  const c = stuCalc(s), l = balLine(c.bal);
  let body;
  if (UI.stuSec === 'days') {
    const months = {};
    [...s.days].sort(byDateDesc).forEach(d => (months[d.d.slice(0, 7)] = months[d.d.slice(0, 7)] || []).push(d));
    body = Object.keys(months).map(m => `<h3>${MONTHS[S.lang][+m.slice(5) - 1]} ${m.slice(0, 4)}</h3><div class="card">
      ${months[m].map(d => `<div class="line"><button class="line-b" data-a="dayEdit" data-s="${s.id}" data-x="${d.id}"><span class="name">${fmtDate(d.d)}, ${lenName(d.k)}</span><span class="sub">${esc(dayObjName(d))}</span></button><b>${fmtMoney(d.sum)}</b></div>`).join('')}
      ${kv(t('daysN', fmtQty(sumBy(months[m], d => d.k))), fmtMoney(sumBy(months[m], d => d.sum)), 'big')}</div>`).join('') || empty('📅', t('emptyDaysS'));
    body += `<button class="btn wide" data-a="dayAdd">${t('addDay')}</button>`;
  } else {
    body = (s.pays.length ? `<div class="card">${[...s.pays].sort(byDateDesc).map(p => `<div class="line"><button class="line-b" data-a="stuPay" data-x="${p.id}"><span class="name">${t(PK[p.kind])}</span><span class="sub">${[fmtDate(p.d), esc(p.note)].filter(Boolean).join(' · ')}</span></button><b>${p.kind === 'ret' ? '−' : ''}${fmtMoney(p.sum)}</b></div>`).join('')}</div>` : empty('💵', t('emptyMoney')))
      + `<button class="btn wide" data-a="stuPay">${t('giveMoney')}</button>`;
  }
  return `<div class="head"><button class="icon-btn" data-a="back" aria-label="${t('back')}">${ICON.left}</button><h2>${esc(s.name)}</h2><button class="icon-btn" data-a="editStu" aria-label="${t('edit')}">${ICON.edit}</button></div>
    <div class="card">${s.phone ? `<div class="contact"><div class="sub">${esc(s.phone)}</div><a class="btn ghost small" href="tel:${s.phone.replace(/\s/g, '')}">${t('call')}</a></div>` : ''}
      ${s.note ? `<div class="sub pre">${esc(s.note)}</div>` : ''}${s.since ? kv(t('fSince'), fmtDate(s.since)) : ''}${kv(t('fRate'), fmtMoney(s.rate))}${kv(t('earned'), fmtMoney(c.earned))}${kv(t('given'), fmtMoney(c.given))}${kv(l[0], l[1], l[2] + ' big')}
      ${c.bal > 0 ? `<button class="btn green wide" style="margin:12px 0 0" data-a="settle">${t('settle')}</button>` : ''}</div>
    <div class="seg"><button data-a="stuSec" data-x="days" class="${UI.stuSec === 'days' ? 'on' : ''}">${t('sDays')}</button><button data-a="stuSec" data-x="money" class="${UI.stuSec === 'money' ? 'on' : ''}">${t('sMoney')}</button></div>${body}`;
}
function stuPayForm(s, p, preset) {
  openForm({
    title: p ? s.name : `${s.name}: ${t(preset ? 'settle' : 'giveMoney')}`,
    fields: [
      { key: 'kind', type: 'choice', label: t('fKind'), value: p?.kind || (preset ? 'pay' : 'adv'), options: Object.keys(PK).map(k => ({ value: k, label: t(PK[k]) })) },
      { key: 'sum', type: 'amount', label: t('fSum'), value: p?.sum || preset || '', required: true },
      { key: 'd', type: 'date', label: t('fDate'), value: p?.d || todayIso(), required: true },
      { key: 'note', label: t('fNote'), value: p?.note },
    ],
    onSave: v => { if (p) Object.assign(p, v); else s.pays.push({ id: uid(), ...v }); commit(`${s.name}: ${t(PK[v.kind])}, ${fmtMoney(v.sum)}`); },
    onDelete: p && (() => remove(s.pays, p, `${s.name}, ${t(PK[p.kind])}, ${fmtMoney(p.sum)}`)),
  });
}

/* ================= ПРАЙС ================= */
function priceList() {
  const f = UI.q.trim().toLowerCase(), list = S.price.filter(p => wName(p).toLowerCase().includes(f));
  return list.length ? `<div class="card">${list.map(p => `<div class="line"><button class="line-b" data-a="price" data-x="${p.id}"><span class="name">${esc(wName(p))}</span></button><b>${p.price ? `${fmtMoney(p.price)} / ${unitName(p.unit)}` : `<span class="chip mid">${t('noPrice')}</span>`}</b></div>`).join('')}</div>` : empty('🔍', t('notFound'));
}
const renderPrice = () => `<h2>${t('tabPrice')}</h2><input class="input search" id="pSearch" placeholder="${t('search')}" value="${esc(UI.q)}"><div id="pList">${priceList()}</div>`;
function priceForm(p) {
  openForm({
    title: t(p ? 'editPrice' : 'newPrice'),
    fields: [
      { key: 'name', label: t('fWork'), value: p && wName(p), required: true },
      { key: 'unit', type: 'select', label: t('fUnit'), value: p?.unit || 'pcs', options: unitOptions() },
      { key: 'price', type: 'amount', label: t('fPrice'), value: p?.price },
    ],
    onSave: v => {
      if (p) {
        if (p.names && v.name !== wName(p)) { delete p.names; p.name = v.name; } else if (!p.names) p.name = v.name;
        p.unit = v.unit; p.price = v.price;
      } else S.price.unshift({ id: uid(), ...v });
      commit(t('tSaved', v.name));
    },
    onDelete: p && (() => remove(S.price, p, wName(p))),
  });
}

/* ================= НАСТРОЙКИ ================= */
function renderSettings() {
  return `<h2>${t('tabSettings')}</h2>
    <div class="card"><div class="field" style="margin:0"><label>${t('language')}</label><button class="input picker" data-a="lang"><span>${LANGS.find(l => l[0] === S.lang)[1]}</span>${ICON.down}</button></div></div>
    <h3>${t('aboutMe')}</h3><div class="card"><div class="contact"><div><b>${esc(S.me.name || t('notSet'))}</b><div class="sub">${esc(S.me.phone)}</div></div><button class="icon-btn" data-a="me" aria-label="${t('edit')}">${ICON.edit}</button></div><div class="sub">${t('aboutHint')}</div></div>
    <h3>${t('backup')}</h3><div class="card"><div class="sub" style="margin:0 0 10px">${t('backupHint')}<br>${t('lastBackup', S.backupAt ? fmtDate(S.backupAt) : t('never'))}</div>
      <div class="two"><button class="btn small" data-a="export">${t('exportBtn')}</button><button class="btn ghost small" data-a="import">${t('importBtn')}</button></div><input type="file" id="importFile" accept=".json,application/json" hidden></div>
    <h3>${t('theme')}</h3><div class="card themes">${THEMES.map(([id, bg, card, acc, names]) => `<button data-a="theme" data-x="${id}" class="${S.theme === id ? 'on' : ''}"><span class="sw" style="background:${bg}"><i style="background:${card}"></i><b style="background:${acc}"></b></span><span>${names[S.lang]}</span></button>`).join('')}</div>
    <h3>${t('version')}</h3><div class="card contact"><b>${APP_VERSION}</b><button class="btn ghost small" data-a="checkUpd">${t('checkUpdate')}</button></div>
    ${NATIVE ? '' : `<a class="btn wide" href="${APK_URL}">${t('downloadApk')}</a>`}
    <div class="ver">Elektrik · ${t('version')} ${APP_VERSION}</div>`;
}
async function exportData() {
  const name = `elektrik-${todayIso()}.json`, data = JSON.stringify({ app: 'elektrik', version: APP_VERSION, data: S }, null, 1);
  if (NATIVE) {
    let uri;
    try { uri = (await PLUG.Filesystem.writeFile({ path: name, data, directory: 'CACHE', encoding: 'utf8' })).uri; } catch { return toast(t('exportBad')); }
    try { await PLUG.Share.share({ files: [uri] }); } catch { return; } // отправку отменили, копии нет
  } else {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  S.backupAt = todayIso(); commit(t('exportOk'));
}
async function importData(f) {
  let j; try { j = JSON.parse(await f.text()); } catch { j = null; }
  if (!j || j.app !== 'elektrik' || !Array.isArray(j.data?.objects) || !Array.isArray(j.data?.students)) return toast(t('importBad'));
  if (!await confirmBox({ title: t('importTitle'), msg: t('importAsk', j.data.objects.length, j.data.students.length), ok: t('replaceBtn') })) return;
  S = normalize(j.data); commit(t('importOk'));
}

/* ================= ЭКРАН И НАЖАТИЯ ================= */
const RENDER = { objects: renderObjects, days: renderDays, students: renderStudents, price: renderPrice, settings: renderSettings };
const FAB = { objects: () => objForm(), students: () => stuForm(), price: () => priceForm() };
function render() {
  if (!RENDER[UI.tab]) UI.tab = 'objects';
  $('#view').innerHTML = RENDER[UI.tab]();
  const th = THEMES.find(x => x[0] === S.theme);
  document.documentElement.dataset.theme = th[0]; $('meta[name=theme-color]').content = th[1];
  document.documentElement.lang = { ru: 'ru', en: 'en', uzc: 'uz-Cyrl', uzl: 'uz-Latn' }[S.lang];
  document.querySelectorAll('[data-t]').forEach(el => el.textContent = t(el.dataset.t));
  $('#todayLabel').textContent = `${WD_FULL[S.lang][(new Date().getDay() + 6) % 7]}, ${fmtDate(todayIso())}`;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === UI.tab));
  $('#fab').classList.toggle('hidden', !FAB[UI.tab] || !!(UI.tab === 'objects' && UI.obj) || !!(UI.tab === 'students' && UI.stu));
}
$('#tabs').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  closePopups(); UI.tab = b.dataset.tab; UI.obj = UI.stu = null; if (UI.tab === 'days') UI.day = todayIso();
  localStorage.setItem(KEY + '.tab', UI.tab); scrollTo(0, 0); render();
};
$('#fab').onclick = () => FAB[UI.tab]();
const cO = () => getObj(UI.obj), cS = () => getStu(UI.stu), byId = (l, id) => l.find(x => x.id === id);
const ACT = {
  objSeg: x => { UI.objSeg = x; render(); }, openObj: x => openObj(x), back: () => closeTop(), editObj: () => objForm(cO()), sec: x => { UI.sec = x; render(); },
  deal: () => dealForm(cO()), extra: x => extraForm(cO(), byId(cO().extras, x)), share: () => shareSheet(cO()),
  pickWorks: () => pickWorks(cO()), work: x => workForm(cO(), byId(cO().works, x)), workDone: x => { const w = byId(cO().works, x); w.done = !w.done; commit(); },
  mat: x => matForm(cO(), byId(cO().mats, x)), pay: x => payForm(cO(), byId(cO().pays, x)),
  newStu: () => stuForm(), openStu: x => { UI.stu = x; UI.stuSec = 'days'; guard(); scrollTo(0, 0); render(); }, editStu: () => stuForm(cS()), stuSec: x => { UI.stuSec = x; render(); },
  stuPay: x => stuPayForm(cS(), byId(cS().pays, x)), settle: () => stuPayForm(cS(), null, stuCalc(cS()).bal), dayAdd: () => dayForm(cS()),
  dayMove: x => { UI.day = shiftDay(UI.day, +x); render(); }, dayPick: (x, b) => calendar(b, UI.day, v => { UI.day = v || todayIso(); render(); }),
  dayObj: (x, b) => dropdown(b, objOptions(), curDayObj(), v => { UI.dayObj = v; render(); }),
  mark: (x, b) => {
    const s = getStu(b.dataset.s), k = +x; if (dayLoad(s, UI.day) + k > 1) return;
    s.days.push({ id: uid(), d: UI.day, obj: curDayObj(), k, sum: Math.round((s.rate || 0) * k) }); commit(`${s.name}: ${lenName(k)}, ${fmtDate(UI.day)}`);
  },
  dayEdit: (x, b) => { const s = getStu(b.dataset.s); dayForm(s, byId(s.days, x)); },
  dayDel: (x, b) => { const s = getStu(b.dataset.s), r = byId(s.days, x); remove(s.days, r, `${s.name}, ${fmtDate(r.d)}, ${lenName(r.k)}`); },
  price: x => priceForm(byId(S.price, x)),
  lang: (x, b) => dropdown(b, LANGS.map(([value, label]) => ({ value, label })), S.lang, v => { S.lang = v; commit(t('langChanged')); }),
  me: () => openForm({ title: t('aboutMe'), fields: [{ key: 'name', label: t('fMyName'), value: S.me.name }, { key: 'phone', type: 'phone', label: t('fPhone'), value: S.me.phone }], onSave: v => { S.me = v; commit(t('tSaved', v.name || t('aboutMe'))); } }),
  theme: x => { S.theme = x; commit(); }, export: () => exportData(), import: () => $('#importFile').click(), checkUpd: () => checkUpdate(true),
};
$('#view').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) ACT[b.dataset.a](b.dataset.x, b); });
$('#view').addEventListener('input', e => { if (e.target.id === 'pSearch') { UI.q = e.target.value; $('#pList').innerHTML = priceList(); } });
$('#view').addEventListener('change', e => { if (e.target.id === 'importFile') { const f = e.target.files[0]; e.target.value = ''; if (f) importData(f); } });
window.addEventListener('resize', () => { if (innerWidth !== render.w) { render.w = innerWidth; closePopups(); } });

/* ================= ОБНОВЛЕНИЯ ================= */
let swReg = null;
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
async function checkUpdate(manual) {
  try {
    const { version } = await (await fetch((NATIVE ? SITE : '') + 'version.json?t=' + Date.now(), { cache: 'no-store' })).json();
    if (newer(version, APP_VERSION)) { $('#updateBar').classList.remove('hidden'); if (manual) toast(`${t('updateAvailable')}: ${version}`); }
    else if (manual) toast(`${t('upToDate')} (${APP_VERSION})`);
    swReg && swReg.update().catch(() => {});
  } catch { if (manual) toast(t('noNet')); }
}
$('#updateBtn').onclick = async () => {
  if (NATIVE) { toast(t('apkUpdate')); location.href = APK_URL; return; }
  if (swReg?.waiting) swReg.waiting.postMessage('skip');
  if (window.caches) for (const k of await caches.keys()) if (k.startsWith('elektrik-')) await caches.delete(k);
  location.reload();
};
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !NATIVE) navigator.serviceWorker.register('sw.js').then(r => { swReg = r; }).catch(() => {});
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
checkUpdate(false);
setInterval(() => checkUpdate(false), 30 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(false); });
render();
