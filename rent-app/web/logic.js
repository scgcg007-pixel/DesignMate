/* Billing rules. No DOM access here, so Node can test it. */
(function (root) {
  'use strict';
  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
  const addMonths = (ym, n) => {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  };
  const dayIn = (ym, day) => {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, Math.min(day, new Date(y, m, 0).getDate()));
  };
  const num = v => Math.round((Number(v) || 0) * 100) / 100;

  /* Period covered by the bill of month `ym`, and the date it falls due. */
  function period(place, room, tenant, ym) {
    const startDay = room.cycle === 'relative' && tenant.moveIn ? parseDate(tenant.moveIn).getDate() : 1;
    const start = dayIn(ym, startDay);
    const next = dayIn(addMonths(ym, 1), startDay);
    const end = new Date(next); end.setDate(end.getDate() - 1);
    return { start, end, due: place.billing === 'postpaid' ? next : start };
  }

  function electricityAmount(room, bill) {
    if (room.elecType === 'fixed') return num(room.elecAmount);
    if (room.elecType === 'meter') {
      if (bill.curr === '' || bill.curr == null) return 0;
      return num(Math.max(0, num(bill.curr) - num(bill.prev)) * num(room.elecAmount));
    }
    return 0;
  }

  const extrasTotal = bill => num((bill.extras || []).reduce((s, e) => s + num(e.amount), 0));
  const chargeTotal = bill => num(num(bill.rent) + num(bill.elec) + num(bill.water) + extrasTotal(bill));
  const paidTotal = bill => num((bill.payments || []).reduce((s, p) => s + num(p.amount), 0));

  const tenantBills = (db, tenantId) =>
    db.bills.filter(b => b.tenantId === tenantId).sort((a, b) => a.month.localeCompare(b.month));

  /* Unpaid amount carried into month `ym` (negative means advance held). */
  function previousBalance(db, tenant, ym) {
    return num(tenantBills(db, tenant.id).filter(b => b.month < ym)
      .reduce((s, b) => s + chargeTotal(b) - paidTotal(b), num(tenant.opening)));
  }

  function statement(db, bill) {
    const tenant = db.tenants.find(t => t.id === bill.tenantId);
    const previous = previousBalance(db, tenant, bill.month);
    const current = chargeTotal(bill);
    const paid = paidTotal(bill);
    const total = num(previous + current);
    const balance = num(total - paid);
    const status = balance <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
    return { previous, current, total, paid, balance, status };
  }

  /* Everything the tenant owes across all months. */
  function outstanding(db, tenant) {
    return previousBalance(db, tenant, '9999-99');
  }

  function newBill(db, room, tenant, ym) {
    const last = tenantBills(db, tenant.id).filter(b => b.month < ym).pop();
    const prev = last ? (last.curr === '' || last.curr == null ? last.prev : last.curr) : (tenant.meterStart || 0);
    const bill = {
      id: tenant.id + ':' + ym, tenantId: tenant.id, roomId: room.id, month: ym,
      rent: num(room.rent), prev, curr: '', elec: 0,
      water: room.waterType === 'fixed' ? num(room.waterAmount) : 0,
      extras: [], payments: [], billNo: null
    };
    bill.elec = electricityAmount(room, bill);
    return bill;
  }

  /* Store a bill for each month that has started, so later rent changes do not rewrite history. */
  function ensureBills(db, today) {
    let added = 0;
    const thisMonth = ymd(today).slice(0, 7);
    for (const tenant of db.tenants) {
      if (tenant.moveOut) continue;
      const room = db.rooms.find(r => r.id === tenant.roomId);
      if (!room) continue;
      const place = db.places.find(p => p.id === room.placeId);
      const last = place.billing === 'postpaid' ? addMonths(thisMonth, -1) : thisMonth;
      for (let ym = tenant.billFrom; ym <= last; ym = addMonths(ym, 1)) {
        if (!db.bills.some(b => b.id === tenant.id + ':' + ym)) { db.bills.push(newBill(db, room, tenant, ym)); added++; }
      }
    }
    return added;
  }

  /* On leaving: bill every month up to the leaving month and drop untouched later ones. */
  function closeBills(db, tenant, date) {
    const room = db.rooms.find(r => r.id === tenant.roomId);
    const last = date.slice(0, 7);
    db.bills = db.bills.filter(b => b.tenantId !== tenant.id || b.month <= last || b.payments.length);
    for (let ym = tenant.billFrom; ym <= last; ym = addMonths(ym, 1)) {
      if (!db.bills.some(b => b.id === tenant.id + ':' + ym)) db.bills.push(newBill(db, room, tenant, ym));
    }
  }

  /* Deposit settlement when a tenant leaves. Positive refund is money to hand back. */
  function settlement(db, tenant, deductions) {
    const dues = outstanding(db, tenant);
    return { dues, deductions: num(deductions), refund: num(num(tenant.deposit) - dues - num(deductions)) };
  }

  /* Reminder times for the next `horizon` days, for unpaid bills. */
  function reminders(db, now, horizon) {
    const out = [];
    const limit = now.getTime() + (horizon || 60) * 86400000;
    for (const tenant of db.tenants) {
      if (tenant.moveOut) continue;
      const room = db.rooms.find(r => r.id === tenant.roomId);
      if (!room) continue;
      const place = db.places.find(p => p.id === room.placeId);
      const cfg = place.reminders || {};
      if (!cfg.enabled) continue;
      const [hh, mm] = (cfg.time || '10:00').split(':').map(Number);
      const thisMonth = ymd(now).slice(0, 7);
      for (let i = -2; i <= 2; i++) {
        const ym = addMonths(thisMonth, i);
        if (ym < tenant.billFrom) continue;
        const stored = db.bills.find(b => b.id === tenant.id + ':' + ym);
        const bill = stored || newBill(db, room, tenant, ym);
        let due, amount, paid = 0;
        if (stored) { const s = statement(db, stored); amount = s.balance; paid = s.paid; }
        else amount = num(outstanding(db, tenant) + chargeTotal(bill));
        if (amount <= 0 || (cfg.onlyUnpaid && paid > 0)) continue;
        due = period(place, room, tenant, ym).due;
        const offsets = [];
        for (let d = -(cfg.before || 0); d <= (cfg.after || 0); d++) offsets.push(d);
        for (const d of offsets) {
          const at = new Date(due.getFullYear(), due.getMonth(), due.getDate() + d, hh, mm).getTime();
          if (at <= now.getTime() || at > limit) continue;
          const when = d < 0 ? 'due in ' + -d + ' day(s)' : d === 0 ? 'due today' : d + ' day(s) overdue';
          out.push({ at, title: room.name + ': rent ' + when,
            text: tenant.name + ' - Rs ' + amount.toLocaleString('en-IN') + ' (' + place.name + ')' });
        }
      }
    }
    return out.sort((a, b) => a.at - b.at).slice(0, 200);
  }

  function csv(rows) {
    return '\ufeff' + rows.map(r => r.map(v => {
      let s = v == null ? '' : String(v);
      if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',')).join('\r\n');
  }

  function upiLink(upi, name, amount, note) {
    const q = { pa: upi, pn: name, am: amount > 0 ? amount.toFixed(2) : '', cu: 'INR', tn: note };
    return 'upi://pay?' + Object.keys(q).filter(k => q[k]).map(k => k + '=' + encodeURIComponent(q[k]).replace(/%40/g, '@')).join('&');
  }

  const api = { MONTHS, pad, ymd, parseDate, addMonths, num, period, electricityAmount, extrasTotal,
    chargeTotal, paidTotal, tenantBills, previousBalance, statement, outstanding, newBill, ensureBills,
    closeBills, settlement, reminders, csv, upiLink };
  if (typeof module !== 'undefined') module.exports = api; else root.Logic = api;
})(this);
