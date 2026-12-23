'use strict';
const L = Logic;
const Native = window.Native || null;
const MODES = ['Cash', 'Google Pay', 'PhonePe', 'Paytm', 'UPI/BHIM', 'NEFT/RTGS', 'Net Banking', 'Cheque', 'Card', 'Other'];
const ROOM_TYPES = ['Shop', 'Office', '1 RK', '1 BHK', '2 BHK', 'Room', 'Warehouse', 'Other'];
const COLORS = { Teal: '#0f766e', Red: '#dc4c4c', Amber: '#d99a1f', Blue: '#2f6fd6', Olive: '#7d8b2f' };

const emptyDb = () => ({ version: 1, billSeq: 1, places: [], rooms: [], tenants: [], bills: [], expenses: [], settings: { lock: false, lastBackup: '' } });
let db = emptyDb();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '₹' + L.num(n).toLocaleString('en-IN');
const safeImg = v => typeof v === 'string' && v.startsWith('data:image/') ? v : '';
const fmtDate = d => (typeof d === 'string' ? L.parseDate(d) : d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const monthName = ym => L.parseDate(ym + '-01').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const today = () => new Date();
const thisMonth = () => L.ymd(today()).slice(0, 7);
const placeOf = id => db.places.find(p => p.id === id);
const roomOf = id => db.rooms.find(r => r.id === id);
const tenantOf = id => db.tenants.find(t => t.id === id);
const activeTenant = roomId => db.tenants.find(t => t.roomId === roomId && !t.moveOut);

/* ---------- storage ---------- */
const KEY = 'nandanam-rent';
function load() {
  const raw = Native ? Native.load() : localStorage.getItem(KEY);
  if (raw) db = Object.assign(emptyDb(), JSON.parse(raw));
}
function save() {
  const raw = JSON.stringify(db);
  try {
    if (Native) { if (!Native.save(raw)) throw new Error('write failed'); Native.setReminders(JSON.stringify(L.reminders(db, today(), 90))); }
    else localStorage.setItem(KEY, raw);
  } catch (e) { alert('Could not save. Take a backup now. ' + e.message); }
}

/* ---------- navigation ---------- */
let stack = [{ s: 'places' }];
const cur = () => stack[stack.length - 1];
function go(s, args) { stack.push(Object.assign({ s }, args)); render(); window.scrollTo(0, 0); }
function back() {
  const d = $('#dlg');
  if (d.open) { d.close(); return true; }
  if (stack.length < 2) return false;
  stack.pop(); render(); return true;
}
window.appBack = back;
function tab(s) { stack = [{ s }]; render(); }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 2200); }

const actions = {};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && actions[el.dataset.act]) { e.preventDefault(); actions[el.dataset.act](el.dataset); }
});

function render() {
  if (L.ensureBills(db, today())) save();
  const v = cur();
  const root = stack.length === 1;
  const [title, sub, body, right] = screens[v.s](v);
  $('#top').innerHTML = (root ? '' : '<button data-act="back" aria-label="Back">←</button>') +
    `<h1>${esc(title)}<small>${esc(sub || '')}</small></h1>${right || ''}`;
  $('#view').innerHTML = body;
  $('#tabs').innerHTML = [['places', 'Places'], ['dashboard', 'Dashboard'], ['services', 'Services']]
    .map(([s, n]) => `<button data-act="tab" data-s="${s}" class="${stack[0].s === s ? 'on' : ''}">${n}</button>`).join('');
  if (v.after) v.after();
}
actions.back = back;
actions.tab = d => tab(d.s);
actions.go = d => { const args = Object.assign({}, d); delete args.act; delete args.s; go(d.s, args); };

/* ---------- forms ---------- */
function field(f, value) {
  const v = value == null ? (f.def == null ? '' : f.def) : value;
  const lab = `<label for="f_${f.k}">${esc(f.label)}</label>`;
  if (f.type === 'select') return lab + `<select id="f_${f.k}" name="${f.k}">` + f.options.map(o => {
    const [val, text] = Array.isArray(o) ? o : [o, o];
    return `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(text)}</option>`;
  }).join('') + '</select>';
  if (f.type === 'checkbox') return `<label class="check"><input type="checkbox" name="${f.k}" ${v ? 'checked' : ''}>${esc(f.label)}</label>`;
  if (f.type === 'image') return lab + (safeImg(v) ? `<img class="thumb" src="${safeImg(v)}" alt=""><label class="check"><input type="checkbox" name="${f.k}__clear">Remove this image</label>` : '') +
    `<input id="f_${f.k}" type="file" accept="image/*" name="${f.k}">`;
  if (f.type === 'sign') return lab + (safeImg(v) ? `<img class="thumb" src="${safeImg(v)}" alt="Saved signature"><label class="check"><input type="checkbox" name="${f.k}__clear">Remove signature</label>` : '') +
    `<canvas class="pad" data-sign="${f.k}" width="600" height="220"></canvas><button type="button" class="btn" data-wipe="${f.k}">Clear drawing</button>`;
  const step = f.type === 'number' ? ' step="any" inputmode="decimal"' : '';
  return lab + `<input id="f_${f.k}" type="${f.type || 'text'}" name="${f.k}" value="${esc(v)}"${step} ${f.req ? 'required' : ''}>`;
}

function readImage(file, max) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Not a readable image')); };
    img.src = url;
  });
}

function signPad(canvas) {
  const g = canvas.getContext('2d');
  g.lineWidth = 4; g.lineCap = 'round'; g.strokeStyle = '#111';
  let down = false;
  const pos = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height]; };
  canvas.onpointerdown = e => { down = true; canvas.setPointerCapture(e.pointerId); g.beginPath(); g.moveTo(...pos(e)); };
  canvas.onpointermove = e => { if (!down) return; g.lineTo(...pos(e)); g.stroke(); canvas.dataset.used = '1'; };
  canvas.onpointerup = canvas.onpointercancel = () => { down = false; };
}

function form(title, fields, values, onSave, opts) {
  opts = opts || {};
  const d = $('#dlg');
  d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${opts.note ? `<div class="mute">${esc(opts.note)}</div>` : ''}
    ${fields.map(f => f.head ? `<h3>${esc(f.head)}</h3>` : field(f, values[f.k])).join('')}
    <div class="btns"><button type="button" class="btn" data-x>Cancel</button><button class="btn solid">${esc(opts.ok || 'Save')}</button></div>
    ${opts.onDelete ? '<div class="btns"><button type="button" class="btn danger" data-del>Delete</button></div>' : ''}</form>`;
  d.querySelectorAll('canvas[data-sign]').forEach(signPad);
  d.querySelectorAll('[data-wipe]').forEach(b => b.onclick = () => {
    const c = d.querySelector(`canvas[data-sign="${b.dataset.wipe}"]`); c.getContext('2d').clearRect(0, 0, c.width, c.height); delete c.dataset.used;
  });
  d.querySelector('[data-x]').onclick = () => d.close();
  const del = d.querySelector('[data-del]');
  if (del) del.onclick = () => { if (confirm('Delete this? It cannot be undone.')) { d.close(); opts.onDelete(); } };
  const el = d.querySelector('form');
  el.onsubmit = async e => {
    e.preventDefault();
    const out = {};
    try {
      for (const f of fields) {
        if (f.head) continue;
        const input = el.elements[f.k];
        const clear = el.elements[f.k + '__clear'];
        if (f.type === 'checkbox') out[f.k] = input.checked;
        else if (f.type === 'image') out[f.k] = input.files[0] ? await readImage(input.files[0], 1000) : clear && clear.checked ? '' : values[f.k] || '';
        else if (f.type === 'sign') { const c = el.querySelector(`canvas[data-sign="${f.k}"]`); out[f.k] = c.dataset.used ? c.toDataURL('image/png') : clear && clear.checked ? '' : values[f.k] || ''; }
        else if (f.type === 'number') out[f.k] = input.value === '' ? '' : L.num(input.value);
        else out[f.k] = input.value.trim();
      }
    } catch (err) { alert(err.message); return; }
    d.close();
    onSave(out);
  };
  d.showModal();
}

/* ---------- editing ---------- */
const placeFields = [
  { k: 'name', label: 'Place name', req: true }, { k: 'address', label: 'Address' },
  { k: 'billing', label: 'Take rent of', type: 'select', options: [['prepaid', 'Current month (pre-paid)'], ['postpaid', 'Previous month (post-paid)']], def: 'prepaid' },
  { head: 'Owner' }, { k: 'owner', label: 'Owner name' }, { k: 'phone', label: 'Mobile number', type: 'tel' }, { k: 'email', label: 'Email', type: 'email' }, { k: 'pan', label: 'Owner PAN (printed on receipts if filled)' }
];
const receiptFields = [
  { k: 'logo', label: 'Logo for receipt', type: 'image' },
  { head: 'Bank' }, { k: 'bank', label: 'Bank name' }, { k: 'account', label: 'Account number' }, { k: 'ifsc', label: 'IFSC code' }, { k: 'holder', label: 'Account holder' },
  { head: 'UPI' }, { k: 'upi', label: 'UPI ID' }, { k: 'upiLink', label: 'Add a UPI payment link to messages', type: 'checkbox', def: true }, { k: 'qr', label: 'Payment QR code', type: 'image' },
  { head: 'Signature' }, { k: 'sign', label: 'Sign with your finger', type: 'sign' }
];
const reminderFields = [
  { k: 'enabled', label: 'Remind me about unpaid rent', type: 'checkbox', def: true },
  { k: 'onlyUnpaid', label: 'Only when nothing at all is paid', type: 'checkbox' },
  { k: 'before', label: 'Days before the due date (0-14)', type: 'number', def: 1 },
  { k: 'after', label: 'Days after the due date (0-7)', type: 'number', def: 3 },
  { k: 'time', label: 'Time', type: 'time', def: '10:00' }
];
const roomFields = [
  { k: 'name', label: 'Room name or number', req: true }, { k: 'rent', label: 'Rent per month (₹)', type: 'number', req: true },
  { k: 'type', label: 'Room type', type: 'select', options: ROOM_TYPES },
  { k: 'color', label: 'Colour marker', type: 'select', options: Object.keys(COLORS) },
  { k: 'cycle', label: 'Rent period', type: 'select', options: [['fixed', '1st of every month'], ['relative', 'Date to date (from move-in day)']] },
  { head: 'Electricity and water' },
  { k: 'elecType', label: 'Electricity', type: 'select', options: [['none', 'No fixed cost'], ['fixed', 'Fixed amount per month'], ['meter', 'By meter reading']] },
  { k: 'elecAmount', label: 'Fixed amount, or rate per unit (₹)', type: 'number' },
  { k: 'waterType', label: 'Water', type: 'select', options: [['none', 'No cost'], ['fixed', 'Fixed amount per month']] },
  { k: 'waterAmount', label: 'Water amount (₹)', type: 'number' },
  { head: 'More' }, { k: 'floor', label: 'Floor' }, { k: 'size', label: 'Size (sq. ft.)', type: 'number' }, { k: 'remarks', label: 'Remarks' }
];
const tenantFields = isNew => [
  { k: 'name', label: 'Tenant name', req: true }, { k: 'phone', label: 'Mobile number', type: 'tel' },
  { k: 'moveIn', label: 'Move-in date', type: 'date', def: L.ymd(today()), req: true },
  { k: 'deposit', label: 'Security deposit (₹)', type: 'number' },
  { k: 'opening', label: 'Old dues before the first month below (₹)', type: 'number' },
  ...(isNew ? [{ k: 'billFrom', label: 'Start billing from', type: 'month', def: thisMonth(), req: true }, { k: 'meterStart', label: 'Starting meter reading', type: 'number' }] : []),
  { k: 'idNote', label: 'ID proof type / note' }, { k: 'idPhoto', label: 'ID proof photo', type: 'image' }, { k: 'agreementEnd', label: 'Agreement ends on', type: 'date' }
];

actions.editPlace = d => {
  const p = d.id ? placeOf(d.id) : null;
  form(p ? 'Update place' : 'New place', placeFields, p || {}, out => {
    if (p) Object.assign(p, out);
    else db.places.push(Object.assign({ id: uid(), receipt: { upiLink: true }, reminders: { enabled: true, before: 1, after: 3, time: '10:00' } }, out));
    save(); render();
  }, p && { onDelete: () => {
    if (db.rooms.some(r => r.placeId === p.id)) return toast('Remove its rooms first');
    db.places = db.places.filter(x => x !== p); db.expenses = db.expenses.filter(x => x.placeId !== p.id); save(); tab('places');
  } });
};
actions.editReceipt = d => { const p = placeOf(d.id); form('Receipt details', receiptFields, p.receipt || {}, out => { p.receipt = out; save(); render(); }); };
actions.editReminders = d => {
  const p = placeOf(d.id);
  form('Reminders', reminderFields, p.reminders || {}, out => {
    out.before = Math.max(0, Math.min(14, Math.floor(out.before || 0)));
    out.after = Math.max(0, Math.min(7, Math.floor(out.after || 0)));
    p.reminders = out; if (out.enabled && Native) Native.askNotify(); save(); render();
  });
};
actions.testNotify = () => Native ? Native.testNotify() : toast('Reminders work in the Android app');
actions.editRoom = d => {
  const r = d.id ? roomOf(d.id) : null;
  form(r ? 'Room details' : 'New room', roomFields, r || {}, out => {
    if (r) Object.assign(r, out); else db.rooms.push(Object.assign({ id: uid(), placeId: d.place }, out));
    save(); render();
  }, r && { onDelete: () => {
    if (db.tenants.some(t => t.roomId === r.id)) return toast('This room has tenant history, so it is kept');
    db.rooms = db.rooms.filter(x => x !== r); save(); back();
  } });
};
actions.editTenant = d => {
  const t = d.id ? tenantOf(d.id) : null;
  if (!t && activeTenant(d.room)) return toast('This room already has a tenant');
  form(t ? 'Tenant details' : 'New tenant', tenantFields(!t), t || {}, out => {
    if (t) Object.assign(t, out); else db.tenants.push(Object.assign({ id: uid(), roomId: d.room }, out));
    save(); render();
  }, t && { onDelete: () => {
    if (db.bills.some(b => b.tenantId === t.id && b.payments.length)) return toast('Payments exist. Use "Tenant leaving" instead');
    db.tenants = db.tenants.filter(x => x !== t); db.bills = db.bills.filter(b => b.tenantId !== t.id); save(); render();
  } });
};
actions.moveOut = d => {
  const t = tenantOf(d.id);
  const dues = L.outstanding(db, t);
  form('Tenant leaving', [
    { k: 'date', label: 'Leaving date', type: 'date', def: L.ymd(today()), req: true },
    { k: 'elec', label: 'Final electricity charge (₹)', type: 'number' },
    { k: 'other', label: 'Other deductions, e.g. repairs (₹)', type: 'number' },
    { k: 'note', label: 'Note' }
  ], {}, out => {
    L.closeBills(db, t, out.date);
    const bill = L.tenantBills(db, t.id).pop() || L.newBill(db, roomOf(t.roomId), t, out.date.slice(0, 7));
    if (!db.bills.includes(bill)) db.bills.push(bill);
    if (out.elec) bill.extras.push({ label: 'Final electricity', amount: out.elec });
    if (out.other) bill.extras.push({ label: out.note || 'Deductions', amount: out.other });
    const s = L.settlement(db, t, 0);
    const fromDeposit = L.num(Math.min(Math.max(s.dues, 0), L.num(t.deposit)));
    if (fromDeposit > 0) addPaymentTo(bill, { amount: fromDeposit, mode: 'From deposit', date: out.date, remarks: 'Settlement' });
    t.moveOut = out.date;
    t.settlement = { date: out.date, deposit: L.num(t.deposit), dues: s.dues, refund: s.refund, note: out.note };
    save(); render();
    alert(s.refund >= 0 ? 'Refund to tenant: ' + money(s.refund) : 'Tenant still owes: ' + money(-s.refund));
  }, { note: `Deposit ${money(t.deposit)} · current dues ${money(dues)}`, ok: 'Settle' });
};

/* ---------- bills and payments ---------- */
function addPaymentTo(bill, p) {
  if (!bill.billNo) bill.billNo = db.billSeq++;
  bill.payments.push(Object.assign({ id: uid() }, p));
}
const billById = id => db.bills.find(b => b.id === id);
actions.pay = d => {
  const b = billById(d.id), s = L.statement(db, b);
  form('Receive payment', [
    { k: 'amount', label: 'Amount paid (₹)', type: 'number', req: true },
    { k: 'mode', label: 'Mode', type: 'select', options: MODES },
    { k: 'date', label: 'Date', type: 'date', def: L.ymd(today()), req: true },
    { k: 'remarks', label: 'Remarks' }, { k: 'photo', label: 'Photo (optional)', type: 'image' }
  ], {}, out => {
    if (!(out.amount > 0)) return toast('Enter an amount above zero');
    addPaymentTo(b, out); save(); render(); toast('Payment added');
  }, { note: `${roomOf(b.roomId).name} · balance ${money(s.balance)}`, ok: 'Add amount' });
};
actions.delPay = d => {
  const b = billById(d.id);
  if (!confirm('Remove this payment?')) return;
  b.payments = b.payments.filter(p => p.id !== d.pay); save(); render();
};
actions.charges = d => {
  const b = billById(d.id), r = roomOf(b.roomId);
  const elec = r.elecType === 'meter'
    ? [{ k: 'prev', label: 'Previous meter reading', type: 'number' }, { k: 'curr', label: `Current reading (₹${L.num(r.elecAmount)} per unit)`, type: 'number' }]
    : [{ k: 'elec', label: 'Electricity (₹)', type: 'number' }];
  form('Charges for ' + monthName(b.month), [
    { k: 'rent', label: 'Rent (₹)', type: 'number' }, ...elec, { k: 'water', label: 'Water (₹)', type: 'number' },
    { head: 'Add a charge or discount' }, { k: 'label', label: 'Name, e.g. Maintenance' }, { k: 'amount', label: 'Amount (₹, use minus for a discount)', type: 'number' },
    ...b.extras.map((e, i) => ({ k: 'rm' + i, label: `Remove "${e.label}" (${money(e.amount)})`, type: 'checkbox' }))
  ], b, out => {
    b.rent = L.num(out.rent); b.water = L.num(out.water);
    if (r.elecType === 'meter') {
      if (out.curr !== '' && out.curr < L.num(out.prev)) return toast('Current reading is lower than previous');
      b.prev = out.prev; b.curr = out.curr; b.elec = L.electricityAmount(r, b);
    } else b.elec = L.num(out.elec);
    b.extras = b.extras.filter((e, i) => !out['rm' + i]);
    if (out.amount) b.extras.push({ label: out.label || (out.amount < 0 ? 'Discount' : 'Other charge'), amount: out.amount });
    save(); render();
  });
};

/* ---------- receipt ---------- */
function billText(b, reminder) {
  const t = tenantOf(b.tenantId), r = roomOf(b.roomId), p = placeOf(r.placeId), c = p.receipt || {};
  const s = L.statement(db, b), per = L.period(p, r, t, b.month);
  const lines = [
    reminder ? `Rent reminder - ${p.name}` : `Rent receipt${b.billNo ? ' #' + b.billNo : ''} - ${p.name}`,
    `${t.name}, ${r.name}`, `Period: ${fmtDate(per.start)} to ${fmtDate(per.end)}`,
    `Rent: ${money(b.rent)}`,
    b.elec ? `Electricity: ${money(b.elec)}` : '', b.water ? `Water: ${money(b.water)}` : '',
    ...b.extras.map(e => `${e.label}: ${money(e.amount)}`),
    s.previous ? `Previous balance: ${money(s.previous)}` : '',
    `Total: ${money(s.total)}`, `Paid: ${money(s.paid)}`, `Balance: ${money(s.balance)}`
  ];
  if (s.balance > 0) {
    if (c.account) lines.push('', `Bank: ${c.bank || ''} A/c ${c.account}`, `IFSC ${c.ifsc || ''}, ${c.holder || ''}`);
    if (c.upi) lines.push(`UPI: ${c.upi}`);
    if (c.upi && c.upiLink) lines.push(L.upiLink(c.upi, c.holder || p.owner || p.name, s.balance, 'Rent ' + r.name));
  }
  return lines.filter((x, i) => x !== '' || i > 4).join('\n');
}

const loadImg = src => new Promise(res => { if (!safeImg(src)) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

async function receiptImage(b) {
  const t = tenantOf(b.tenantId), r = roomOf(b.roomId), p = placeOf(r.placeId), c = p.receipt || {};
  const s = L.statement(db, b), per = L.period(p, r, t, b.month);
  const [logo, qr, sign] = await Promise.all([loadImg(c.logo), s.balance > 0 ? loadImg(c.qr) : null, loadImg(c.sign)]);
  const cv = document.createElement('canvas'); cv.width = 800; cv.height = 2000;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 800, 2000);
  let y = 50;
  const text = (str, x, size, opt) => {
    opt = opt || {};
    g.font = `${opt.bold ? '700 ' : ''}${size}px sans-serif`; g.fillStyle = opt.color || '#14302d'; g.textAlign = opt.align || 'left';
    g.fillText(String(str), x, y, opt.max || 720);
  };
  const rule = () => { g.fillStyle = '#d8e3e1'; g.fillRect(40, y, 720, 2); y += 40; };
  const row = (a, v, opt) => { text(a, 40, 26, Object.assign({ max: 340 }, opt)); text(v, 760, 26, Object.assign({ align: 'right', max: 370 }, opt)); y += 42; };
  if (logo) { const k = 120 / Math.max(logo.width, logo.height); g.drawImage(logo, 400 - logo.width * k / 2, y - 20, logo.width * k, logo.height * k); y += 145; }
  text(p.name, 400, 38, { bold: true, align: 'center' }); y += 34;
  if (p.address) { text(p.address, 400, 22, { align: 'center', color: '#5d7471' }); y += 30; }
  if (p.owner || p.phone) { text([p.owner, p.phone].filter(Boolean).join(' · '), 400, 22, { align: 'center', color: '#5d7471' }); y += 30; }
  if (p.pan) { text('PAN ' + p.pan, 400, 22, { align: 'center', color: '#5d7471' }); y += 30; }
  y += 20; text('RENT RECEIPT', 400, 30, { bold: true, align: 'center', color: '#0f766e' }); y += 46;
  row(b.billNo ? 'Bill No ' + b.billNo : 'Bill', fmtDate(today()));
  row('Tenant', t.name); row('Room', r.name); row('Period', `${fmtDate(per.start)} - ${fmtDate(per.end)}`);
  rule();
  row('Rent', money(b.rent));
  if (b.elec) row(r.elecType === 'meter' && b.curr !== '' ? `Electricity (${b.prev} to ${b.curr})` : 'Electricity', money(b.elec));
  if (b.water) row('Water', money(b.water));
  b.extras.forEach(e => row(e.label, money(e.amount)));
  if (s.previous) row('Previous balance', money(s.previous));
  row('Total', money(s.total), { bold: true });
  rule();
  b.payments.forEach(x => row(`Paid ${fmtDate(x.date)} (${x.mode})`, money(x.amount)));
  row('Total paid', money(s.paid), { bold: true });
  row('Balance', money(s.balance), { bold: true, color: s.balance > 0 ? '#b42318' : '#15803d' });
  if (s.balance > 0 && (c.account || c.upi)) {
    rule();
    if (c.account) [['Bank', c.bank], ['Account', c.account], ['IFSC', c.ifsc], ['Name', c.holder]].forEach(([k, v]) => { if (v) row(k, v); });
    if (c.upi) row('UPI ID', c.upi);
  }
  if (qr) { const k = 260 / Math.max(qr.width, qr.height); g.drawImage(qr, 400 - qr.width * k / 2, y, qr.width * k, qr.height * k); y += qr.height * k + 40; }
  if (sign) { g.drawImage(sign, 540, y, 220, 220 * sign.height / sign.width); y += 220 * sign.height / sign.width + 30; text(p.owner || 'Owner', 760, 22, { align: 'right' }); y += 30; }
  const out = document.createElement('canvas'); out.width = 800; out.height = Math.ceil(y + 20);
  out.getContext('2d').drawImage(cv, 0, 0);
  return out.toDataURL('image/png');
}

function download(name, mime, base64) {
  if (Native) return Native.saveFile(name, mime, base64);
  const a = document.createElement('a'); a.href = `data:${mime};base64,${base64}`; a.download = name; a.click();
}
const b64 = s => { const bytes = new TextEncoder().encode(s); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); };
const waNumber = phone => { const d = String(phone || '').replace(/\D/g, ''); return d.length === 10 ? '91' + d : d; };

actions.receipt = async d => {
  const b = billById(d.id);
  const url = await receiptImage(b);
  const dlg = $('#dlg');
  dlg.innerHTML = `<h2>Receipt</h2><img src="${url}" alt="Rent receipt">
    <div class="btns"><button class="btn solid" data-r="img">Share image</button><button class="btn" data-r="wa">WhatsApp text</button></div>
    <div class="btns"><button class="btn" data-r="sms">SMS</button><button class="btn" data-r="save">Save image</button><button class="btn" data-r="x">Close</button></div>`;
  const name = `receipt-${b.billNo || b.month}.png`, data = url.split(',')[1];
  const phone = tenantOf(b.tenantId).phone;
  dlg.querySelectorAll('[data-r]').forEach(btn => btn.onclick = () => {
    const kind = btn.dataset.r;
    if (kind === 'x') dlg.close();
    if (kind === 'save') download(name, 'image/png', data);
    if (kind === 'img') { if (Native) Native.shareImage(name, data); else download(name, 'image/png', data); }
    if (kind === 'wa') openUrl(`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(billText(b))}`);
    if (kind === 'sms') openUrl(`sms:${String(phone || '').replace(/[^\d+]/g, '')}?body=${encodeURIComponent(billText(b))}`);
  });
  dlg.showModal();
};
function openUrl(u) { if (Native) Native.openUrl(u); else window.open(u, '_blank'); }
actions.remind = d => { const b = billById(d.id); openUrl(`https://wa.me/${waNumber(tenantOf(b.tenantId).phone)}?text=${encodeURIComponent(billText(b, true))}`); };

/* ---------- expenses ---------- */
actions.addExpense = d => form('Add expense', [
  { k: 'amount', label: 'Amount (₹)', type: 'number', req: true },
  { k: 'category', label: 'Category', type: 'select', options: ['Electricity', 'Water', 'Repair', 'Tax', 'Cleaning', 'Other'] },
  { k: 'date', label: 'Date', type: 'date', def: L.ymd(today()), req: true }, { k: 'note', label: 'Note' }
], {}, out => { db.expenses.push(Object.assign({ id: uid(), placeId: d.place, roomId: d.room || '' }, out)); save(); render(); });
actions.delExpense = d => { if (confirm('Delete this expense?')) { db.expenses = db.expenses.filter(x => x.id !== d.id); save(); render(); } };

function statsHtml(bills, expenses) {
  const received = bills.reduce((s, b) => s + b.payments.reduce((a, p) => a + p.amount, 0), 0);
  const spent = expenses.reduce((s, x) => s + x.amount, 0);
  return `<div class="card"><h3>Totals</h3><div class="line ok"><span>Received</span><b>${money(received)}</b></div>
    <div class="line bad"><span>Spent</span><b>${money(spent)}</b></div><div class="line total"><span>Net</span><span>${money(received - spent)}</span></div></div>`;
}
const expenseList = list => list.sort((a, b) => b.date.localeCompare(a.date)).map(x =>
  `<div class="card row"><div><b>${money(x.amount)}</b> · ${esc(x.category)}<div class="mute">${fmtDate(x.date)} ${esc(x.note)}</div></div>
   <button class="btn danger" data-act="delExpense" data-id="${x.id}">Delete</button></div>`).join('');

/* ---------- screens ---------- */
const screens = {};
screens.places = () => {
  const cards = db.places.map(p => {
    const rooms = db.rooms.filter(r => r.placeId === p.id), used = rooms.filter(r => activeTenant(r.id)).length;
    return `<div class="card tap stripe" data-act="go" data-s="place" data-id="${p.id}"><div class="row"><div><h2>${esc(p.name)}</h2><div class="mute">${esc(p.address)}</div></div>
      <span class="tag">${used}/${rooms.length} let</span></div></div>`;
  }).join('');
  const last = db.settings.lastBackup ? 'Last backup: ' + fmtDate(db.settings.lastBackup) : 'No backup yet';
  return ['Nandanam Rent', last, (cards || '<div class="card">Add your building with the + button, or restore a backup from Services.</div>') +
    '<button class="fab" data-act="editPlace" aria-label="Add place">+</button>', '<button data-act="backup">Back up</button>'];
};
screens.place = v => {
  const p = placeOf(v.id);
  const tile = (name, act, extra) => `<div class="card tap" data-act="${act}" ${extra}>${name}</div>`;
  return [p.name, p.address, `<div class="grid">
    ${tile('Take rent', 'go', `data-s="take" data-id="${p.id}"`)}${tile('Rooms', 'go', `data-s="rooms" data-id="${p.id}"`)}
    ${tile('Reminders', 'editReminders', `data-id="${p.id}"`)}${tile('Receipt details', 'editReceipt', `data-id="${p.id}"`)}
    ${tile('Update place', 'editPlace', `data-id="${p.id}"`)}${tile('Reports and expenses', 'go', `data-s="logs" data-id="${p.id}"`)}</div>
    <div class="btns"><button class="btn" data-act="testNotify">Test notification</button></div>`];
};
screens.rooms = v => {
  const p = placeOf(v.id);
  const cards = db.rooms.filter(r => r.placeId === p.id).map(r => {
    const t = activeTenant(r.id);
    return `<div class="card tap stripe" style="border-left-color:${COLORS[r.color] || COLORS.Teal}" data-act="go" data-s="room" data-id="${r.id}">
      <div class="row"><h2>${esc(r.name)}</h2><b>${esc(t ? t.name : '')}</b></div>
      <div class="row"><span class="mute">${esc(r.type)} · ${money(r.rent)}</span>
      ${t ? `<span class="tag">Balance ${money(L.outstanding(db, t))}</span>` : '<span class="tag vacant">No tenant</span>'}</div></div>`;
  }).join('');
  return [p.name, 'Rooms', cards + `<button class="fab" data-act="editRoom" data-place="${p.id}" aria-label="Add room">+</button>`];
};
screens.room = v => {
  const r = roomOf(v.id), p = placeOf(r.placeId), t = activeTenant(r.id);
  const past = db.tenants.filter(x => x.roomId === r.id && x.moveOut);
  const bills = db.bills.filter(b => b.roomId === r.id).sort((a, b) => b.month.localeCompare(a.month));
  const expenses = db.expenses.filter(x => x.roomId === r.id);
  const tenantCard = t ? `<div class="card"><h3>Tenant</h3><div class="row"><h2>${esc(t.name)}</h2><span class="mute">${esc(t.phone)}</span></div>
      <div class="line"><span>Moved in</span><span>${fmtDate(t.moveIn)}</span></div><div class="line"><span>Deposit</span><span>${money(t.deposit)}</span></div>
      <div class="line"><span>Total balance</span><b>${money(L.outstanding(db, t))}</b></div>
      ${t.agreementEnd ? `<div class="line"><span>Agreement ends</span><span>${fmtDate(t.agreementEnd)}</span></div>` : ''}
      ${safeImg(t.idPhoto) ? `<img class="thumb" src="${safeImg(t.idPhoto)}" alt="ID proof">` : ''}
      <div class="btns"><button class="btn" data-act="editTenant" data-id="${t.id}">Edit</button><button class="btn danger" data-act="moveOut" data-id="${t.id}">Tenant leaving</button></div></div>`
    : `<div class="card"><h3>Tenant</h3><p class="mute">This room is vacant.</p><button class="btn solid wide" data-act="editTenant" data-room="${r.id}">Add tenant</button></div>`;
  const pastHtml = past.map(x => `<div class="card"><h2>${esc(x.name)}</h2><div class="mute">Left ${fmtDate(x.moveOut)}</div>
    ${x.settlement ? `<div class="line"><span>Deposit</span><span>${money(x.settlement.deposit)}</span></div><div class="line"><span>Dues at leaving</span><span>${money(x.settlement.dues)}</span></div>
    <div class="line total"><span>${x.settlement.refund >= 0 ? 'Refunded' : 'Still owes'}</span><span>${money(Math.abs(x.settlement.refund))}</span></div>` : ''}</div>`).join('');
  const history = bills.map(b => { const s = L.statement(db, b);
    return `<div class="card"><div class="row"><h2>${monthName(b.month)}</h2><span class="mute">${esc(tenantOf(b.tenantId).name)}</span></div>
      <div class="line"><span>Total</span><span>${money(s.total)}</span></div><div class="line"><span>Paid</span><span>${money(s.paid)}</span></div>
      <div class="line"><span>Balance</span><b>${money(s.balance)}</b></div>
      ${b.payments.map(x => `<div class="row mute"><span>${fmtDate(x.date)} · ${esc(x.mode)} · ${money(x.amount)} ${esc(x.remarks)}</span><button class="btn danger" data-act="delPay" data-id="${b.id}" data-pay="${x.id}">✕</button></div>
        ${safeImg(x.photo) ? `<img class="thumb" src="${safeImg(x.photo)}" alt="Payment photo">` : ''}`).join('')}
      <div class="btns"><button class="btn" data-act="receipt" data-id="${b.id}">Receipt</button></div></div>`; }).join('');
  return [r.name, p.name, tenantCard + statsHtml(bills, expenses) +
    `<div class="btns"><button class="btn" data-act="addExpense" data-place="${p.id}" data-room="${r.id}">Add room expense</button></div><br>` +
    expenseList(expenses) + history + pastHtml, `<button data-act="editRoom" data-id="${r.id}">Edit room</button>`];
};
screens.take = v => {
  const p = placeOf(v.id);
  v.month = v.month || (p.billing === 'postpaid' ? L.addMonths(thisMonth(), -1) : thisMonth());
  v.filter = v.filter || 'all';
  v.q = v.q || '';
  const rooms = db.rooms.filter(r => r.placeId === p.id);
  const bills = db.bills.filter(b => b.month === v.month && rooms.some(r => r.id === b.roomId)).map(b => ({ b, s: L.statement(db, b), r: roomOf(b.roomId), t: tenantOf(b.tenantId) }));
  const vacant = v.month === thisMonth() || p.billing === 'postpaid' ? rooms.filter(r => !activeTenant(r.id) && !bills.some(x => x.r === r)) : [];
  const count = s => bills.filter(x => x.s.status === s).length;
  const chips = [['all', 'All', bills.length + vacant.length], ['paid', 'Paid', count('paid')], ['partial', 'Partial', count('partial')], ['unpaid', 'Not paid', count('unpaid')]]
    .map(([k, n, c]) => `<button data-act="filter" data-f="${k}" class="${v.filter === k ? 'on' : ''}">${n}: ${c}</button>`).join('');
  const match = (r, t) => (r.name + ' ' + (t ? t.name : '')).toLowerCase().includes(v.q.toLowerCase());
  const cards = bills.filter(x => (v.filter === 'all' || x.s.status === v.filter) && match(x.r, x.t)).map(({ b, s, r, t }) => {
    const per = L.period(p, r, t, b.month);
    return `<div class="card stripe" style="border-left-color:${COLORS[r.color] || COLORS.Teal}">
      <div class="row"><div><h2>${esc(r.name)}</h2><div class="mute">${esc(t.name)}</div></div><span class="tag ${s.status}">${s.status === 'paid' ? 'No dues' : money(s.balance) + ' due'}</span></div>
      <div class="line"><span>Rent <span class="mute">${fmtDate(per.start).replace(/ \d{4}$/, '')} - ${fmtDate(per.end).replace(/ \d{4}$/, '')}</span></span><span>${money(b.rent)}</span></div>
      <div class="line"><span>Electricity and water</span><span>${money(b.elec + b.water)}</span></div>
      ${b.extras.map(e => `<div class="line"><span>${esc(e.label)}</span><span>${money(e.amount)}</span></div>`).join('')}
      <div class="line"><span>Previous balance</span><span>${money(s.previous)}</span></div>
      <div class="line total"><span>Total</span><span>${money(s.total)}</span></div>
      <div class="line"><span>Paid</span><span>${money(s.paid)}</span></div>
      <div class="btns"><button class="btn" data-act="charges" data-id="${b.id}">Add/Remove</button><button class="btn solid" data-act="pay" data-id="${b.id}">Receive</button></div>
      <div class="btns"><button class="btn" data-act="receipt" data-id="${b.id}">Receipt</button>${s.balance > 0 ? `<button class="btn" data-act="remind" data-id="${b.id}">Remind</button>` : ''}</div>
      ${b.billNo ? `<div class="mute">Bill No ${b.billNo}</div>` : ''}</div>`;
  }).join('');
  const empty = v.filter === 'all' ? vacant.filter(r => match(r)).map(r => `<div class="card tap" data-act="go" data-s="room" data-id="${r.id}"><div class="row"><h2>${esc(r.name)}</h2><span class="tag vacant">No tenant</span></div><div class="mute">Add a tenant to take rent.</div></div>`).join('') : '';
  v.after = () => {
    const q = $('#search');
    q.oninput = () => { v.q = q.value; render(); const n = $('#search'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
  };
  return [p.name, 'Take rent', `<div class="month"><button class="btn" data-act="month" data-n="-1" aria-label="Previous month">‹</button><span>${monthName(v.month)}</span><button class="btn" data-act="month" data-n="1" aria-label="Next month">›</button></div>
    <input id="search" placeholder="Search rooms or tenants" value="${esc(v.q)}"><br><br><div class="chips">${chips}</div>${empty + cards || '<div class="card mute">Nothing for this month.</div>'}`];
};
actions.month = d => { cur().month = L.addMonths(cur().month, Number(d.n)); render(); };
actions.filter = d => { cur().filter = d.f; render(); };

screens.logs = v => {
  const p = placeOf(v.id);
  const rooms = db.rooms.filter(r => r.placeId === p.id).map(r => r.id);
  const expenses = db.expenses.filter(x => x.placeId === p.id);
  return [p.name, 'Reports and expenses', statsHtml(db.bills.filter(b => rooms.includes(b.roomId)), expenses) +
    `<button class="btn solid wide" data-act="addExpense" data-place="${p.id}">Add expense</button><br><br>` + expenseList(expenses)];
};
screens.dashboard = v => {
  v.month = v.month || thisMonth();
  const got = {}, due = {}, byMonth = {};
  for (const b of db.bills) for (const x of b.payments) if (x.mode !== 'From deposit') {
    got[x.date] = (got[x.date] || 0) + x.amount; byMonth[x.date.slice(0, 7)] = (byMonth[x.date.slice(0, 7)] || 0) + x.amount;
  }
  for (const b of db.bills) {
    if (L.statement(db, b).balance <= 0) continue;
    const r = roomOf(b.roomId), d = L.ymd(L.period(placeOf(r.placeId), r, tenantOf(b.tenantId), b.month).due);
    due[d] = true;
  }
  const first = L.parseDate(v.month + '-01');
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  let cal = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<div class="mute">${d}</div>`).join('') + '<div></div>'.repeat(first.getDay());
  for (let i = 1; i <= days; i++) {
    const d = v.month + '-' + L.pad(i);
    cal += `<div class="${d === L.ymd(today()) ? 'today' : got[d] ? 'got' : ''} ${due[d] ? 'due' : ''}">${i}</div>`;
  }
  const months = [-4, -3, -2, -1, 0].map(n => L.addMonths(v.month, n));
  const max = Math.max(1, ...months.map(m => byMonth[m] || 0));
  const bars = months.map(m => `<div><span>${money(byMonth[m] || 0)}</span><i style="height:${(byMonth[m] || 0) / max * 100}px"></i>${L.MONTHS[Number(m.slice(5)) - 1]}</div>`).join('');
  const pending = db.tenants.filter(t => !t.moveOut).reduce((s, t) => s + Math.max(0, L.outstanding(db, t)), 0);
  return ['Dashboard', '', `<div class="month"><button class="btn" data-act="month" data-n="-1" aria-label="Previous month">‹</button><span>${monthName(v.month)}</span><button class="btn" data-act="month" data-n="1" aria-label="Next month">›</button></div>
    <div class="card"><div class="cal">${cal}</div><p class="mute">Shaded: money received. Outlined: unpaid rent due.</p></div>
    <div class="card"><h3>Total collected</h3><div class="bars">${bars}</div></div>
    <div class="card row"><span>Pending from all tenants</span><b class="bad">${money(pending)}</b></div>`];
};
screens.services = () => {
  const item = (name, act) => `<div class="card tap" data-act="${act}">${name}</div>`;
  return ['Services', '', `<div class="grid">${item('All rent details (Excel/CSV)', 'exportRent')}${item('All tenant and room details (Excel/CSV)', 'exportRooms')}
    ${item('Back up', 'backup')}${item('Restore a backup', 'restore')}</div><br>
    <div class="card"><label class="check"><input type="checkbox" id="lock" ${db.settings.lock ? 'checked' : ''}>Lock the app with the phone's screen lock</label>
    <p class="mute">Your data stays on this phone. Back up often and keep a copy outside the phone, for example in Google Drive.</p></div>
    <input type="file" id="restoreFile" accept=".json,application/json" hidden>`];
};
document.addEventListener('change', e => {
  if (e.target.id === 'lock') { db.settings.lock = e.target.checked; save(); toast(e.target.checked ? 'Lock is on' : 'Lock is off'); }
  if (e.target.id === 'restoreFile' && e.target.files[0]) restoreFrom(e.target.files[0]);
});
async function restoreFrom(file) {
  try {
    const data = JSON.parse(await file.text());
    if (data.version !== 1 || !['places', 'rooms', 'tenants', 'bills', 'expenses'].every(k => Array.isArray(data[k]))) throw new Error('This is not a backup of this app');
    const ids = [].concat(data.places, data.rooms, data.tenants, data.bills, data.expenses, ...data.bills.map(b => b.payments || [])).map(x => x.id);
    if (!ids.every(id => typeof id === 'string' && /^[\w:-]+$/.test(id))) throw new Error('The backup file is damaged');
    if (db.places.length && !confirm('Replace everything on this phone with this backup?')) return;
    db = Object.assign(emptyDb(), data); save(); tab('places'); toast('Backup restored');
  } catch (e) { alert('Restore failed: ' + e.message); }
}
actions.restore = () => $('#restoreFile').click();
window.backupDone = () => { db.settings.lastBackup = L.ymd(today()); save(); render(); toast('Backup saved'); };
actions.backup = () => {
  download(`nandanam-rent-backup-${L.ymd(today())}.json`, 'application/json', b64(JSON.stringify(db)));
  if (!Native) window.backupDone();
};
actions.exportRent = () => {
  const rows = [['Bill No', 'Month', 'Place', 'Room', 'Tenant', 'Rent', 'Electricity', 'Water', 'Other', 'Previous balance', 'Total', 'Paid', 'Balance', 'Payments']];
  for (const b of [...db.bills].sort((a, c) => a.month.localeCompare(c.month))) {
    const r = roomOf(b.roomId), s = L.statement(db, b);
    rows.push([b.billNo || '', b.month, placeOf(r.placeId).name, r.name, tenantOf(b.tenantId).name, b.rent, b.elec, b.water, L.extrasTotal(b), s.previous, s.total, s.paid, s.balance,
      b.payments.map(p => `${p.date} ${p.mode} ${p.amount}`).join('; ')]);
  }
  download('rent-details.csv', 'text/csv', b64(L.csv(rows)));
};
actions.exportRooms = () => {
  const rows = [['Place', 'Room', 'Type', 'Rent', 'Tenant', 'Phone', 'Move in', 'Move out', 'Deposit', 'Balance']];
  for (const r of db.rooms) {
    const list = db.tenants.filter(t => t.roomId === r.id);
    (list.length ? list : [null]).forEach(t => rows.push([placeOf(r.placeId).name, r.name, r.type, r.rent,
      t ? t.name : '', t ? t.phone : '', t ? t.moveIn : '', t ? t.moveOut || '' : '', t ? t.deposit : '', t ? L.outstanding(db, t) : '']));
  }
  download('tenants-and-rooms.csv', 'text/csv', b64(L.csv(rows)));
};

try { load(); render(); save(); }
catch (e) { document.body.textContent = 'Could not open your data: ' + e.message; }
if (Native) Native.askNotify();
