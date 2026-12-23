const test = require('node:test');
const assert = require('node:assert');
const L = require('../web/logic.js');

const make = (billing = 'prepaid', room = {}) => ({
  billSeq: 1, expenses: [], bills: [],
  places: [{ id: 'p', name: 'Test Building', billing, reminders: { enabled: true, before: 1, after: 3, time: '10:00' } }],
  rooms: [Object.assign({ id: 'r', placeId: 'p', name: 'A', rent: 5000, cycle: 'fixed', elecType: 'none', waterType: 'none' }, room)],
  tenants: [{ id: 't', roomId: 'r', name: 'Sample', moveIn: '2026-01-22', billFrom: '2026-10', deposit: 30000, opening: 0 }]
});

test('unpaid months carry forward', () => {
  const db = make();
  assert.equal(L.ensureBills(db, new Date(2026, 11, 23)), 3);
  assert.equal(L.ensureBills(db, new Date(2026, 11, 23)), 0);
  db.bills[0].payments.push({ amount: 3000 });
  const s = L.statement(db, db.bills[2]);
  assert.deepEqual([s.previous, s.total, s.balance, s.status], [7000, 12000, 12000, 'unpaid']);
});

test('post-paid bills the month after', () => {
  const db = make('postpaid');
  L.ensureBills(db, new Date(2026, 11, 23));
  assert.deepEqual(db.bills.map(b => b.month), ['2026-10', '2026-11']);
});

test('later rent change leaves old bills alone', () => {
  const db = make();
  L.ensureBills(db, new Date(2026, 9, 1));
  db.rooms[0].rent = 6000;
  L.ensureBills(db, new Date(2026, 10, 1));
  assert.deepEqual(db.bills.map(b => b.rent), [5000, 6000]);
});

test('date-to-date period', () => {
  const db = make('prepaid', { cycle: 'relative' });
  const p = L.period(db.places[0], db.rooms[0], db.tenants[0], '2026-12');
  assert.deepEqual([L.ymd(p.start), L.ymd(p.end), L.ymd(p.due)], ['2026-12-22', '2027-01-21', '2026-12-22']);
});

test('meter readings chain between months', () => {
  const db = make('prepaid', { elecType: 'meter', elecAmount: 8 });
  L.ensureBills(db, new Date(2026, 9, 1));
  db.bills[0].curr = 100;
  L.ensureBills(db, new Date(2026, 10, 1));
  assert.equal(db.bills[1].prev, 100);
  db.bills[1].curr = 130;
  assert.equal(L.electricityAmount(db.rooms[0], db.bills[1]), 240);
});

test('leaving: final month billed in post-paid, deposit settled', () => {
  const db = make('postpaid');
  L.ensureBills(db, new Date(2026, 11, 23));
  db.bills.forEach(b => b.payments.push({ amount: 5000 }));
  L.closeBills(db, db.tenants[0], '2026-12-15');
  db.bills[2].extras.push({ label: 'Final electricity', amount: 1870 });
  assert.deepEqual(L.settlement(db, db.tenants[0], 0), { dues: 6870, deductions: 0, refund: 23130 });
});

test('reminders only for unpaid rent, around the due date', () => {
  const db = make();
  db.tenants[0].billFrom = '2026-12';
  const now = new Date(2026, 11, 30, 12);
  L.ensureBills(db, now);
  const list = L.reminders(db, now, 10);
  assert.equal(L.ymd(new Date(list[0].at)), '2026-12-31');
  db.bills[0].payments.push({ amount: 5000 });
  db.places[0].reminders.enabled = false;
  assert.equal(L.reminders(db, now, 10).length, 0);
});

test('CSV quotes text and blocks formulas', () => {
  assert.equal(L.csv([['=1+1', 'a,b', -5]]), '\ufeff\'=1+1,"a,b",-5');
});
