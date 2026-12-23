/* Drives the screens in Chromium from file://, the way the app loads them. Sample data only. */
const { chromium } = require('playwright');
const assert = require('node:assert');
const path = require('path');
const backupPath = path.join(require('os').tmpdir(), 'rent-ui-backup.json');
(async () => {
  const shots = process.argv[2];
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', d => d.accept());
  await page.goto('file://' + path.resolve(__dirname, '../web/index.html'));
  const act = a => page.click(`[data-act="${a}"]`);
  const fill = async (k, v) => page.fill(`dialog [name="${k}"]`, v);
  const ok = () => page.click('dialog .btn.solid');
  const shot = n => shots && page.screenshot({ path: `${shots}/${n}.png` });

  await act('editPlace'); await fill('name', 'Sample Building'); await fill('owner', 'Sample Owner'); await ok();
  await page.click('[data-s="place"]');
  await act('editReceipt'); await fill('upi', 'sample@upi'); await fill('account', '000111222');
  const box = await page.locator('canvas[data-sign]').boundingBox();
  await page.mouse.move(box.x + 30, box.y + 80); await page.mouse.down(); await page.mouse.move(box.x + 200, box.y + 40); await page.mouse.up();
  await ok();
  await page.click('[data-s="rooms"]');
  await act('editRoom'); await fill('name', 'Shop 1'); await fill('rent', '5000'); await ok();
  await page.click('[data-s="room"]');
  await act('editTenant'); await fill('name', 'Sample Tenant'); await fill('phone', '9000000000'); await fill('deposit', '30000'); await ok();
  await act('back'); await act('back');
  await page.click('[data-s="take"]');
  await act('pay'); await fill('amount', '2000'); await ok();
  assert.match(await page.textContent('#view'), /₹3,000 due/);
  await act('charges'); await fill('label', 'Maintenance'); await fill('amount', '200'); await ok();
  assert.match(await page.textContent('#view'), /₹3,200 due/);
  await shot('take-rent');
  await act('receipt'); await page.waitForSelector('dialog img'); await shot('receipt');
  await page.click('[data-r="x"]');
  await act('back'); await act('back');
  await page.click('[data-s="dashboard"]'); await shot('dashboard');
  await page.click('[data-s="services"]');
  for (const a of ['exportRent', 'exportRooms', 'backup']) {
    const [dl] = await Promise.all([page.waitForEvent('download'), act(a)]);
    assert.ok(dl.suggestedFilename());
    if (a === 'backup') await dl.saveAs(backupPath);
  }
  await page.evaluate(() => localStorage.clear()); await page.reload();
  await page.click('[data-s="services"]');
  await page.setInputFiles('#restoreFile', backupPath);
  await page.waitForSelector('[data-s="place"]'); await shot('places');
  await page.click('[data-s="place"]'); await page.click('[data-s="rooms"]'); await page.click('[data-s="room"]');
  await act('moveOut'); await fill('elec', '1870'); await ok();
  assert.match(await page.textContent('#view'), /Refunded₹24,930/);
  await shot('room-after-leaving');
  assert.deepEqual(errors, []);
  await browser.close();
  console.log('UI test passed');
})().catch(e => { console.error(e); process.exit(1); });
