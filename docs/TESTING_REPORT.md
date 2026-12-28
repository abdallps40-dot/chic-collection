# CHIC COLLECTION — Testing & Quality Assurance Report

## 1. Automated Scenario Suite (`vitest run`)
All 10 requested store scenarios were verified via `tests/business-logic.test.ts` using `fake-indexeddb` with strict TypeScript checking (`tsc -b --noEmit`):

| # | Scenario | Result | Verification Summary |
|---|---|---|---|
| 1 | Create dress with different colors & sizes | ✅ PASS | Created 5 variants (Black S/M/L, Beige S/M) with unique SKUs and GS1 barcodes. |
| 2 | Sell two black dresses, size M | ✅ PASS | Sale recorded with invoice number, COGS (`8,000 DZD`), gross profit (`8,000 DZD`), and cashier ID. |
| 3 | Verify only target variant stock decreases | ✅ PASS | Black M dropped `5 → 3`; Black S (`3`) and Beige M (`2`) remained untouched; `stockMovements` logged `-2`. |
| 4 | Register partial payment & debt | ✅ PASS | `7,000 DZD` sale with `3,000 DZD` paid → `PARTIAL`, `4,000 DZD` debt; later `2,500 DZD` payment reduced debt to `1,500 DZD`. |
| 5 | Disconnect internet & complete sale | ✅ PASS | Offline sale persisted locally with `madeOffline: true`, `syncStatus: 'pending'`, sync badge `ORANGE`. |
| 6 | Reconnect & verify auto-sync | ✅ PASS | Idempotent replay succeeded with zero duplicates; `syncStatus: 'synced'`, badge returned to `GREEN`, queue drained to `0`. |
| 7 | Two employees/devices offline merge | ✅ PASS | `DEV-1` (cashier) and `DEV-2` (owner) generated distinct UUIDs & invoice numbers and both merged cleanly. |
| 8 | Cashier blocked from owner-only reports | ✅ PASS | UI route guards blocked `reports`, `expenses`, `settings`, `audit`, cost viewing; `createExpense` threw `UNAUTHORIZED`. |
| 9 | Expense updates profit calculations | ✅ PASS | Revenue `22,000` − COGS `12,000` = Gross Profit `10,000` − Expense `3,000` = Net Operating Result `7,000`. |
| 10 | Product return adjusts stock & financials | ✅ PASS | Returned 1 coat (`11,000 DZD`), stock restored `3 → 4`, sale preserved immutably (`PARTIAL_RETURN`), Net Result updated to `2,000 DZD`. |
| + | Purchase order goods receipt rule | ✅ PASS | Stock stayed `2` while PO was `ORDERED` and increased to `7` only after `receivePurchaseGoods`. |

**Bug caught & fixed during automated testing:**
- Fixed `src/db/syncEngine.ts` where Node 22 defined `globalThis.navigator` without `navigator.onLine`, causing `isOnline()` to return falsy during tests, and guarded background `setSimulatedOffline(false)` auto-sync behind `isFirebaseConfigured` to prevent races.

## 2. Live Browser QA Inspection (`http://localhost:4173`)
Verified in live headless browser across desktop (`1280×712`) and mobile (`390×844`) viewports in both Arabic (RTL) and French (LTR):
- Onboarding / Splash Screen & CHIC COLLECTION brand aesthetic verified.
- Demo environment loader & OWNER authentication verified.
- Dashboard KPIs, live updates after POS sale (`25,900 → 34,800 DZD`), Recharts charts, best sellers, and low-stock alerts verified.
- Products & Inventory variant badges verified.
- POS checkout flow (variant picker → cart → confirm sale → printable receipt modal `INV-...`) verified.
- Sync drawer (`#sync-status-btn`) showing pending operations & offline toggle verified.
- Financial Reports & dual Recharts charts verified.
- French (LTR) layout flip verified.
- **Zero application JS runtime errors** (only external Google Fonts blocked in offline sandbox).

**Visual/RTL polish fixes applied after browser inspection:**
1. Moved `.input-luxury` / `.btn-*` / `.card-*` into `@layer components` in `src/index.css` so Tailwind `ps-9`/`ps-10`/`px-*` utilities properly clear search icons and prevent cramped POS payment selects.
2. Added Unicode LTR bidi isolation (`\u2066...\u2069`) to `formatDZD` / `formatCompactDZD` and `dir="ltr"` to phone inputs so Arabic RTL displays `25 900 دج`, `-18 700 دج`, and `0550 12 34 56` accurately without reversal.
3. Fixed mobile header overlap (`390×844`) by rendering compact `SyncIndicator` (dot + pending count) below `sm` and refining `BrandLogo` spacing.
4. Widened desktop sidebar (`lg:w-72`) so `CHIC COLLECTION` has generous breathing room.
5. Constrained `Modal` height (`max-h-[84vh]`) so dialog headers and close buttons never clip on short desktop screens.
6. Repositioned `ToastContainer` to bottom center (`left-1/2 -translate-x-1/2`) so toasts never cover modal/receipt headers.
7. Shortened French mobile bottom-nav labels (`Accueil`, `Caisse`, `Stock`, `Ventes`) and prevented KPI currency wrapping inside `StatCard`.
