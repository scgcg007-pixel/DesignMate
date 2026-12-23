# Rent app (Android)

A personal, offline rent register: buildings, rooms, tenants, monthly bills, payments,
receipts, deposit settlement, expenses, reminders, CSV export and backup.

- `web/` screens and billing rules (plain HTML and JavaScript)
- `android/` a small WebView wrapper: storage, reminders, sharing, screen lock
- `test/` `node --test test/logic.test.js`, and `node test/ui.test.js` (needs Playwright)
- `build.sh` builds the signed APK; see the comments at the top

Data stays on the phone. Never commit backups or the signing key.
