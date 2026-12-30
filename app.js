'use strict';
/* ===== עזרים ===== */
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'shabbat-planner-v1';

const MEALS = ['סעודת ליל שבת', 'סעודת שבת בבוקר', 'סעודה שלישית', 'מלווה מלכה'];
const DISH_CATS = ['חלות ולחם', 'סלטים ומתאבנים', 'דגים', 'מרק', 'עיקרית', 'תוספות', 'קינוחים', 'שתייה', 'אחר'];
const SHOP_CATS = ['ירקות ופירות', 'בשר עוף ודגים', 'חלב וביצים', 'מאפים ולחם', 'מזווה ויבשים', 'שתייה', 'חד־פעמי וציוד', 'אחר'];
const DAYS = ['יום שישי', 'שבת', 'מוצאי שבת'];
const TABS = [['home', '🏠 סקירה'], ['schedule', '🕯 תוכניות'], ['menu', '🍲 תפריט'], ['tasks', '🧺 מי מביא מה'], ['shop', '🛒 קניות'], ['people', '👪 משתתפים']];

const emptyState = () => ({ event: { title: 'שבת משפחתית', date: '', place: '', notes: '' }, people: [], schedule: [], dishes: [], tasks: [], shopping: [] });
let S = load();
let tab = 'home';
let hideBought = false;

function load() {
  try { return Object.assign(emptyState(), JSON.parse(localStorage.getItem(KEY))); } catch { return emptyState(); }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* מטמון בלבד */ }
  pushRemote();
}

/* ===== סנכרון בזמן אמת (Firebase Firestore) =====
   כל פריט הוא מסמך נפרד בחדר: rooms/{קוד}/items/{מפתח} – כך עריכות של אנשים שונים לא דורסות זו את זו. */
const COLS = ['people', 'schedule', 'dishes', 'tasks', 'shopping'];
const CFG = window.FIREBASE_CONFIG;
const ONLINE = !!(CFG && CFG.apiKey && !/^PASTE/.test(CFG.apiKey) && window.firebase);
let col = null, lastRemote = {}, synced = false, pendingSnap = null;
const stable = o => JSON.stringify(o, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v);
function flat() {
  const m = { event: { t: 'event', ...S.event } };
  COLS.forEach(c => S[c].forEach(i => m[c + '__' + i.id] = { t: c, ...i }));
  return m;
}
function pushRemote() {
  if (!col || !synced) return;
  const cur = flat(), b = firebase.firestore().batch(); let n = 0;
  for (const k in cur) { const js = stable(cur[k]); if (lastRemote[k] !== js) { b.set(col.doc(k), JSON.parse(js)); lastRemote[k] = js; n++; } }
  for (const k in lastRemote) if (!(k in cur)) { b.delete(col.doc(k)); delete lastRemote[k]; n++; }
  if (n) b.commit().then(() => setSync('ok'), () => setSync('err'));
}
function setSync(s) {
  $('#sync').textContent = { ok: '🟢 מסונכרן עם כולם', wait: '🟡 מתחבר…', err: '🔴 שגיאת סנכרון – בדקו חיבור', off: '⚪ מצב מקומי (ללא שיתוף)' }[s];
}
function applySnap(snap) {
  const n = emptyState(); lastRemote = {};
  snap.docs.forEach(d => {
    const { t, ...rest } = d.data(); lastRemote[d.id] = stable(d.data());
    if (t === 'event') n.event = Object.assign(n.event, rest); else if (COLS.includes(t)) n[t].push(rest);
  });
  COLS.forEach(c => n[c].sort((a, b) => a.id < b.id ? -1 : 1));
  S = n; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { }
  const ae = document.activeElement;
  if (!(ae && ae.closest && ae.closest('#view') && ae.value)) render();
}
function getRoom() {
  const m = location.hash.match(/r=([a-z0-9]{12,})/);
  if (m) { localStorage.setItem('shabbat-room', m[1]); return { id: m[1], fresh: false }; }
  let r = localStorage.getItem('shabbat-room'), fresh = false;
  if (!r) { r = [...crypto.getRandomValues(new Uint8Array(20))].map(b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join(''); fresh = true; localStorage.setItem('shabbat-room', r); }
  history.replaceState(null, '', '#r=' + r);
  return { id: r, fresh };
}
function startSync() {
  if (!ONLINE) return setSync('off');
  setSync('wait');
  firebase.initializeApp(CFG);
  const room = getRoom();
  col = firebase.firestore().collection('rooms').doc(room.id).collection('items');
  firebase.auth().signInAnonymously().then(() => {
    col.onSnapshot(snap => {
      if (!synced) {
        synced = true;
        if (snap.empty && room.fresh) { lastRemote = {}; pushRemote(); setSync('ok'); return; } // חדר חדש: מעלים את מה שהיה מקומית
      }
      setSync('ok');
      if ($('#dlg').open) pendingSnap = snap; else applySnap(snap);
    }, () => setSync('err'));
  }).catch(() => setSync('err'));
  $('#dlg').addEventListener('close', () => { if (pendingSnap) { applySnap(pendingSnap); pendingSnap = null; } });
  window.addEventListener('hashchange', () => location.reload());
}
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2200); }
const pname = id => (S.people.find(p => p.id === id) || {}).name || '';
const whoChip = id => pname(id) ? `<span class="chip who">${esc(pname(id))}</span>` : `<span class="chip warn">לא שובץ</span>`;
const byId = (arr, id) => arr.find(x => x.id === id);

/* ===== טפסים (חלון עריכה כללי) ===== */
function openForm({ title, fields, values = {}, onSave, onDelete }) {
  const f = $('#dlgForm');
  f.innerHTML = `<h2>${esc(title)}</h2>` + fields.map(x => {
    const v = values[x.k] ?? x.def ?? '';
    let inp;
    if (x.type === 'select') inp = `<select name="${x.k}">${x.options.map(([val, l]) => `<option value="${esc(val)}" ${val === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    else if (x.type === 'textarea') inp = `<textarea name="${x.k}" rows="4" placeholder="${esc(x.ph || '')}">${esc(v)}</textarea>`;
    else inp = `<input name="${x.k}" type="${x.type || 'text'}" value="${esc(v)}" placeholder="${esc(x.ph || '')}" ${x.req ? 'required' : ''} ${x.type === 'number' ? 'min="0"' : ''}>`;
    return `<label>${esc(x.label)}${inp}</label>`;
  }).join('') + `<div class="acts"><button class="btn" value="ok">שמירה</button>${onDelete ? '<button type="button" class="btn ghost danger" id="dDel">מחיקה</button>' : ''}<span class="sp"></span><button type="button" class="btn ghost" id="dCancel">ביטול</button></div>`;
  f.onsubmit = e => {
    e.preventDefault();
    const o = {}; fields.forEach(x => { const el = f.elements[x.k]; o[x.k] = x.type === 'number' ? (+el.value || 0) : el.value.trim(); });
    onSave(o); save(); $('#dlg').close(); render();
  };
  $('#dCancel').onclick = () => $('#dlg').close();
  if (onDelete) $('#dDel').onclick = () => { if (confirm('למחוק? אי אפשר לבטל.')) { onDelete(); save(); $('#dlg').close(); render(); } };
  $('#dlg').showModal();
  const first = f.querySelector('input,select,textarea'); if (first) first.focus();
}
const personOpts = () => [['', '— לא שובץ —'], ...S.people.map(p => [p.id, p.name])];

/* ===== הגדרות הטפסים לכל סוג ===== */
function editEvent() {
  openForm({
    title: 'פרטי השבת', values: S.event,
    fields: [{ k: 'title', label: 'שם האירוע', req: 1 }, { k: 'date', label: 'תאריך (יום שישי)', type: 'date' }, { k: 'place', label: 'מקום / אצל מי' }, { k: 'notes', label: 'הערות כלליות', type: 'textarea' }],
    onSave: o => S.event = o
  });
}
function editPerson(id) {
  const x = byId(S.people, id);
  openForm({
    title: x ? 'עריכת משתתף' : 'משתתף חדש', values: x || {},
    fields: [{ k: 'name', label: 'שם (אדם או משפחה)', req: 1 }, { k: 'count', label: 'כמה נפשות מגיעות', type: 'number', def: 1 }, { k: 'phone', label: 'טלפון (לא חובה)' }, { k: 'note', label: 'הערות (אלרגיות, העדפות…)' }],
    onSave: o => x ? Object.assign(x, o) : S.people.push({ id: uid(), ...o }),
    onDelete: x && (() => { S.people = S.people.filter(p => p.id !== id); [...S.dishes, ...S.tasks, ...S.shopping, ...S.schedule].forEach(i => { if (i.who === id) i.who = ''; }); })
  });
}
function editSchedule(id) {
  const x = byId(S.schedule, id);
  openForm({
    title: x ? 'עריכת פריט בלוח' : 'פריט חדש בלוח', values: x || {},
    fields: [{ k: 'day', label: 'יום', type: 'select', options: DAYS.map(d => [d, d]) }, { k: 'time', label: 'שעה', type: 'time' }, { k: 'title', label: 'מה קורה', req: 1, ph: 'הדלקת נרות, תפילה, סעודה, משחקים…' }, { k: 'who', label: 'אחראי', type: 'select', options: personOpts() }, { k: 'notes', label: 'הערות', type: 'textarea' }],
    onSave: o => x ? Object.assign(x, o) : S.schedule.push({ id: uid(), ...o }),
    onDelete: x && (() => S.schedule = S.schedule.filter(i => i.id !== id))
  });
}
function editDish(id) {
  const x = byId(S.dishes, id);
  const vals = x ? { ...x, ing: (x.ing || []).map(i => i.qty ? `${i.name} - ${i.qty}` : i.name).join('\n') } : {};
  openForm({
    title: x ? 'עריכת מנה' : 'מנה חדשה', values: vals,
    fields: [{ k: 'name', label: 'שם המנה', req: 1 }, { k: 'meal', label: 'סעודה', type: 'select', options: MEALS.map(m => [m, m]) }, { k: 'cat', label: 'סוג', type: 'select', options: DISH_CATS.map(m => [m, m]) }, { k: 'who', label: 'מי מכין / מביא', type: 'select', options: personOpts() }, { k: 'ing', label: 'מרכיבים לקנייה (שורה לכל מרכיב, אפשר "שם - כמות")', type: 'textarea', ph: 'קמח - 2 ק"ג\nביצים - 12' }, { k: 'notes', label: 'הערות', type: 'textarea' }],
    onSave: o => {
      o.ing = o.ing.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [n, ...q] = l.split(/\s+[-–]\s+/); return { name: n.trim(), qty: q.join(' - ').trim() }; });
      x ? Object.assign(x, o) : S.dishes.push({ id: uid(), ...o });
    },
    onDelete: x && (() => { S.dishes = S.dishes.filter(i => i.id !== id); S.shopping = S.shopping.filter(s => s.dish !== id); })
  });
}
function editTask(id) {
  const x = byId(S.tasks, id);
  openForm({
    title: x ? 'עריכת משימה' : 'משימה / הבאה חדשה', values: x || {},
    fields: [{ k: 'title', label: 'מה צריך (להביא / לעשות)', req: 1, ph: 'כיסאות, צלחות, לסדר שולחן, מיטות…' }, { k: 'who', label: 'מי אחראי', type: 'select', options: personOpts() }, { k: 'notes', label: 'הערות' }],
    onSave: o => x ? Object.assign(x, o) : S.tasks.push({ id: uid(), done: false, ...o }),
    onDelete: x && (() => S.tasks = S.tasks.filter(i => i.id !== id))
  });
}
function editShop(id) {
  const x = byId(S.shopping, id);
  openForm({
    title: x ? 'עריכת פריט' : 'פריט חדש לקנייה', values: x || {},
    fields: [{ k: 'name', label: 'מה לקנות', req: 1 }, { k: 'qty', label: 'כמות' }, { k: 'cat', label: 'קטגוריה', type: 'select', options: SHOP_CATS.map(m => [m, m]) }, { k: 'who', label: 'מי קונה', type: 'select', options: personOpts() }],
    onSave: o => x ? Object.assign(x, o) : S.shopping.push({ id: uid(), bought: false, ...o }),
    onDelete: x && (() => S.shopping = S.shopping.filter(i => i.id !== id))
  });
}

/* ===== תצוגות ===== */
const acts = (kind, id) => `<button class="ic" title="עריכה" data-a="edit-${kind}" data-id="${id}">✏️</button>`;
const addBtn = (kind, label) => `<button class="btn" data-a="edit-${kind}">＋ ${label}</button>`;
const empty = msg => `<div class="empty">${msg}</div>`;

function viewHome() {
  const heads = S.people.reduce((n, p) => n + (+p.count || 0), 0);
  const un = S.dishes.filter(d => !d.who).length + S.tasks.filter(t => !t.who).length;
  const bought = S.shopping.filter(s => s.bought).length, tot = S.shopping.length;
  const tdone = S.tasks.filter(t => t.done).length;
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const nothing = !S.people.length && !S.dishes.length && !S.schedule.length && !S.shopping.length;
  return `
  ${nothing ? `<div class="card"><div class="empty"><h2>ברוכים הבאים 👋</h2><p>מתחילים בהוספת המשתתפים, ואחר כך תפריט, תוכניות וקניות.</p>
    <button class="btn" data-a="edit-person">＋ הוספת משתתף</button> <button class="btn ghost" data-a="sample">טעינת דוגמה לטעימה</button></div></div>` : ''}
  <div class="grid">
    <div class="stat"><b>${heads}</b><span>סועדים · ${S.people.length} משפחות/משתתפים</span></div>
    <div class="stat"><b>${S.dishes.length}</b><span>מנות בתפריט${S.dishes.filter(d => !d.who).length ? ` · ${S.dishes.filter(d => !d.who).length} ללא אחראי` : ''}</span></div>
    <div class="stat"><b>${tdone}/${S.tasks.length}</b><span>משימות והבאות שבוצעו</span><div class="bar"><i style="width:${pct(tdone, S.tasks.length)}%"></i></div></div>
    <div class="stat"><b>${bought}/${tot}</b><span>פריטים שנקנו</span><div class="bar"><i style="width:${pct(bought, tot)}%"></i></div></div>
  </div>
  ${un ? `<div class="card"><div class="item"><span class="chip warn">שימו לב</span><div class="main">יש ${un} פריטים (מנות/משימות) שעדיין אין להם אחראי. <a href="#" data-a="tab" data-id="tasks">לשיבוץ ←</a></div></div></div>` : ''}
  ${S.event.notes ? `<h3>הערות</h3><div class="card"><div class="item"><div class="main">${esc(S.event.notes).replace(/\n/g, '<br>')}</div></div></div>` : ''}
  ${S.schedule.length ? `<h3>הלוח בקצרה</h3>${viewScheduleList(true)}` : ''}`;
}

function viewScheduleList(compact) {
  return DAYS.map(day => {
    const items = S.schedule.filter(s => s.day === day).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
    if (!items.length) return '';
    return `<h3>${day}</h3><div class="card">${items.map(i => `<div class="item"><span class="time">${esc(i.time || '—')}</span><div class="main"><div class="t">${esc(i.title)}</div>${i.notes ? `<div class="d">${esc(i.notes)}</div>` : ''}</div>${i.who ? whoChip(i.who) : ''}${compact ? '' : acts('schedule', i.id)}</div>`).join('')}</div>`;
  }).join('');
}
function viewSchedule() {
  return `<div class="row between"><h2>לוח הזמנים והתוכניות</h2>${addBtn('schedule', 'פריט ללוח')}</div>` + (S.schedule.length ? viewScheduleList() : empty('עוד אין תוכניות. הוסיפו הדלקת נרות, תפילות, סעודות, פעילות לילדים ועוד.'));
}

function viewMenu() {
  return `<div class="row between"><h2>תפריט השבת</h2>${addBtn('dish', 'מנה חדשה')}</div>` +
    MEALS.map(m => {
      const ds = S.dishes.filter(d => d.meal === m);
      return `<h3>${m}</h3>` + (ds.length ? `<div class="card">${ds.sort((a, b) => DISH_CATS.indexOf(a.cat) - DISH_CATS.indexOf(b.cat)).map(d => `
        <div class="item"><div class="main"><div class="t">${esc(d.name)}</div>
        <div class="d"><span class="chip">${esc(d.cat)}</span>${whoChip(d.who)}${(d.ing || []).length ? ` · ${d.ing.length} מרכיבים` : ''}${d.notes ? ` · ${esc(d.notes)}` : ''}</div></div>
        ${(d.ing || []).length ? `<button class="btn ghost sm" data-a="dish-shop" data-id="${d.id}" title="הוספת המרכיבים לרשימת הקניות">🛒 לקניות</button>` : ''}${acts('dish', d.id)}</div>`).join('')}</div>` : `<div class="card"><div class="empty">אין עדיין מנות ב${m}</div></div>`);
    }).join('');
}

function viewTasks() {
  const per = S.people.map(p => {
    const ds = S.dishes.filter(d => d.who === p.id), ts = S.tasks.filter(t => t.who === p.id), sh = S.shopping.filter(s => s.who === p.id && !s.bought);
    return `<div class="card"><div class="item person"><div class="main"><div class="t">${esc(p.name)} <span class="d">(${p.count || 0} נפשות)</span></div>
      <ul>${ds.map(d => `<li>🍲 ${esc(d.name)} <span class="d">· ${esc(d.meal)}</span></li>`).join('')}${ts.map(t => `<li>${t.done ? '✅' : '🧺'} ${esc(t.title)}</li>`).join('')}${sh.length ? `<li>🛒 ${sh.length} פריטים לקנות</li>` : ''}${!ds.length && !ts.length && !sh.length ? '<li>אין שיבוץ עדיין</li>' : ''}</ul></div></div></div>`;
  }).join('');
  const unDish = S.dishes.filter(d => !d.who);
  return `<div class="row between"><h2>מי מביא ומי מכין מה</h2>${addBtn('task', 'משימה / הבאה')}</div>
  <h3>משימות והבאות</h3>` + (S.tasks.length ? `<div class="card">${S.tasks.map(t => `<div class="item ${t.done ? 'done' : ''}"><input type="checkbox" data-a="toggle-task" data-id="${t.id}" ${t.done ? 'checked' : ''}><div class="main"><div class="t">${esc(t.title)}</div>${t.notes ? `<div class="d">${esc(t.notes)}</div>` : ''}</div>${whoChip(t.who)}${acts('task', t.id)}</div>`).join('')}</div>` : empty('אין משימות. למשל: כיסאות, צלחות, מיטות, ניקיון, הסעות…')) +
    (unDish.length ? `<h3>מנות שעדיין ללא אחראי</h3><div class="card">${unDish.map(d => `<div class="item"><div class="main"><div class="t">${esc(d.name)}</div><div class="d">${esc(d.meal)}</div></div>${acts('dish', d.id)}</div>`).join('')}</div>` : '') +
    `<h3>סיכום לפי משתתף</h3>` + (per || empty('הוסיפו משתתפים בלשונית "משתתפים"'));
}

function viewShop() {
  const items = S.shopping.filter(s => !(hideBought && s.bought));
  const cats = [...SHOP_CATS, ...new Set(items.map(i => i.cat).filter(c => c && !SHOP_CATS.includes(c)))];
  return `<div class="row between"><h2>רשימת קניות</h2><div class="row">
    <button class="btn ghost sm" data-a="gen-shop">⚡ בניה מהתפריט</button>
    <button class="btn ghost sm" data-a="copy-shop">העתקת הרשימה</button>
    <button class="btn ghost sm" data-a="hide-bought">${hideBought ? 'הצגת שנקנו' : 'הסתרת שנקנו'}</button>
    <button class="btn ghost sm danger" data-a="clear-bought">מחיקת שנקנו</button></div></div>
  <form class="quick" id="quick"><input name="name" placeholder="מה לקנות?" required><input name="qty" placeholder="כמות">
    <select name="cat">${SHOP_CATS.map(c => `<option>${c}</option>`).join('')}</select><button class="btn">הוספה</button></form>` +
    (items.length ? cats.map(c => {
      const g = items.filter(i => (i.cat || 'אחר') === c); if (!g.length) return '';
      return `<h3>${c}</h3><div class="card">${g.map(i => `<div class="item ${i.bought ? 'done' : ''}"><input type="checkbox" data-a="toggle-shop" data-id="${i.id}" ${i.bought ? 'checked' : ''}><div class="main"><div class="t">${esc(i.name)} ${i.qty ? `<span class="d">· ${esc(i.qty)}</span>` : ''}</div>${i.dish && byId(S.dishes, i.dish) ? `<div class="d">עבור: ${esc(byId(S.dishes, i.dish).name)}</div>` : ''}</div>${i.who ? whoChip(i.who) : ''}${acts('shop', i.id)}</div>`).join('')}</div>`;
    }).join('') : empty('הרשימה ריקה. אפשר להוסיף למעלה, או ללחוץ "בניה מהתפריט".'));
}

function viewPeople() {
  return `<div class="row between"><h2>משתתפים</h2>${addBtn('person', 'משתתף חדש')}</div>` +
    (S.people.length ? `<div class="card">${S.people.map(p => `<div class="item"><div class="main"><div class="t">${esc(p.name)}</div><div class="d">${p.count || 0} נפשות${p.phone ? ' · ' + esc(p.phone) : ''}${p.note ? ' · ' + esc(p.note) : ''}</div></div>${acts('person', p.id)}</div>`).join('')}</div>` : empty('הוסיפו את המשפחות והאנשים שמגיעים לשבת.'));
}

const VIEWS = { home: viewHome, schedule: viewSchedule, menu: viewMenu, tasks: viewTasks, shop: viewShop, people: viewPeople };
function render() {
  $('#tabs').innerHTML = TABS.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-a="tab" data-id="${k}">${l}</button>`).join('');
  $('#evTitle').textContent = S.event.title || 'שבת משפחתית';
  let sub = [];
  if (S.event.date) {
    const d = new Date(S.event.date + 'T12:00:00');
    if (!isNaN(d)) {
      sub.push(d.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
      try { sub.push(d.toLocaleDateString('he-IL-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' })); } catch { }
    }
  }
  if (S.event.place) sub.push(S.event.place);
  $('#evSub').textContent = sub.join(' · ');
  $('#view').innerHTML = VIEWS[tab]();
  const q = $('#quick');
  if (q) q.onsubmit = e => { e.preventDefault(); const f = new FormData(q); S.shopping.push({ id: uid(), bought: false, name: f.get('name').trim(), qty: f.get('qty').trim(), cat: f.get('cat'), who: '' }); save(); render(); $('#quick input').focus(); };
}

/* ===== פעולות ===== */
function genShop() {
  let n = 0;
  S.dishes.forEach(d => (d.ing || []).forEach(i => {
    if (!S.shopping.some(s => s.dish === d.id && s.name === i.name)) { S.shopping.push({ id: uid(), name: i.name, qty: i.qty, cat: 'אחר', who: d.who || '', bought: false, dish: d.id }); n++; }
  }));
  save(); render(); toast(n ? `נוספו ${n} פריטים` : 'אין מרכיבים חדשים להוספה');
}
function dishShop(id) {
  const d = byId(S.dishes, id); let n = 0;
  (d.ing || []).forEach(i => { if (!S.shopping.some(s => s.dish === id && s.name === i.name)) { S.shopping.push({ id: uid(), name: i.name, qty: i.qty, cat: 'אחר', who: d.who || '', bought: false, dish: id }); n++; } });
  save(); toast(n ? `נוספו ${n} פריטים לרשימת הקניות` : 'המרכיבים כבר ברשימה');
}
function shopText() {
  const open = S.shopping.filter(s => !s.bought); if (!open.length) return '';
  let t = `🛒 קניות ל${S.event.title || 'שבת'}\n`;
  SHOP_CATS.forEach(c => { const g = open.filter(i => (i.cat || 'אחר') === c); if (g.length) t += `\n*${c}*\n` + g.map(i => `• ${i.name}${i.qty ? ' – ' + i.qty : ''}${pname(i.who) ? ' (' + pname(i.who) + ')' : ''}`).join('\n') + '\n'; });
  return t;
}
function sample() {
  const a = uid(), b = uid(), c = uid();
  S = {
    event: { title: 'שבת משפחתית אצל סבא וסבתא', date: '', place: 'בית סבא וסבתא', notes: 'להגיע עד 16:00 ביום שישי. מי שישן – להביא מצעים.' },
    people: [{ id: a, name: 'סבתא ורד', count: 2, phone: '', note: '' }, { id: b, name: 'משפחת כהן', count: 6, phone: '', note: 'אלרגיה לאגוזים' }, { id: c, name: 'משפחת לוי', count: 5, phone: '', note: '' }],
    schedule: [{ id: uid(), day: 'יום שישי', time: '15:30', title: 'הכנות אחרונות וסידור שולחן', who: a, notes: '' }, { id: uid(), day: 'יום שישי', time: '16:40', title: 'הדלקת נרות', who: a, notes: '' }, { id: uid(), day: 'שבת', time: '12:30', title: 'סעודת שבת בבוקר', who: '', notes: '' }, { id: uid(), day: 'שבת', time: '16:00', title: 'משחקים וטיול משפחתי', who: c, notes: 'פעילות לילדים' }],
    dishes: [{ id: uid(), name: 'חלות', meal: MEALS[0], cat: 'חלות ולחם', who: b, notes: '', ing: [{ name: 'קמח', qty: '3 ק"ג' }, { name: 'שמרים', qty: '2 שקיות' }] }, { id: uid(), name: 'מרק עוף', meal: MEALS[0], cat: 'מרק', who: a, notes: '', ing: [{ name: 'עוף למרק', qty: '2 ק"ג' }, { name: 'גזר', qty: '1 ק"ג' }] }, { id: uid(), name: 'חומוס וסלטים', meal: MEALS[1], cat: 'סלטים ומתאבנים', who: c, notes: '', ing: [] }, { id: uid(), name: 'קוגל תפוחי אדמה', meal: MEALS[1], cat: 'תוספות', who: '', notes: '', ing: [{ name: 'תפוחי אדמה', qty: '3 ק"ג' }] }],
    tasks: [{ id: uid(), title: 'להביא 10 כיסאות', who: b, done: false, notes: '' }, { id: uid(), title: 'צלחות וסכו"ם חד־פעמי', who: c, done: true, notes: '' }],
    shopping: [{ id: uid(), name: 'יין לקידוש', qty: '3 בקבוקים', cat: 'שתייה', who: c, bought: false }]
  };
  save(); render();
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el) return;
  const a = el.dataset.a, id = el.dataset.id;
  if (el.tagName === 'A') e.preventDefault();
  const edits = { 'edit-person': editPerson, 'edit-schedule': editSchedule, 'edit-dish': editDish, 'edit-task': editTask, 'edit-shop': editShop };
  if (edits[a]) return edits[a](id);
  switch (a) {
    case 'tab': tab = id; render(); window.scrollTo(0, 0); break;
    case 'edit-event': editEvent(); break;
    case 'toggle-task': byId(S.tasks, id).done = el.checked; save(); render(); break;
    case 'toggle-shop': byId(S.shopping, id).bought = el.checked; save(); render(); break;
    case 'gen-shop': genShop(); break;
    case 'dish-shop': dishShop(id); break;
    case 'hide-bought': hideBought = !hideBought; render(); break;
    case 'clear-bought': if (S.shopping.some(s => s.bought) && confirm('למחוק את כל הפריטים שסומנו כנקנו?')) { S.shopping = S.shopping.filter(s => !s.bought); save(); render(); } break;
    case 'copy-shop': { const t = shopText(); if (!t) return toast('אין פריטים להעתקה'); navigator.clipboard.writeText(t).then(() => toast('הרשימה הועתקה'), () => prompt('העתיקו את הרשימה:', t)); break; }
    case 'sample': sample(); break;
    case 'share': {
      if (!ONLINE) return toast('השיתוף יופעל לאחר הגדרת Firebase (ראו README)');
      const url = location.href, text = `מצטרפים לתכנון ${S.event.title || 'השבת'}: ${url}`;
      if (navigator.share) navigator.share({ title: S.event.title, text, url }).catch(() => { });
      else navigator.clipboard.writeText(url).then(() => toast('הקישור הועתק – שלחו אותו למשפחה'), () => prompt('העתיקו את הקישור:', url));
      break;
    }
    case 'print': window.print(); break;
    case 'export': { const x = document.createElement('a'); x.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' })); x.download = 'shabbat-planner-backup.json'; x.click(); break; }
    case 'import': $('#file').click(); break;
    case 'reset': if (confirm('למחוק את כל הנתונים?')) { S = emptyState(); save(); render(); } break;
  }
});
$('#file').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try { const d = JSON.parse(await f.text()); if (!confirm('הטעינה תחליף את כל הנתונים הקיימים. להמשיך?')) return; S = Object.assign(emptyState(), d); save(); render(); toast('הגיבוי נטען'); }
  catch { toast('הקובץ אינו תקין'); }
  e.target.value = '';
});
render();
startSync();
