# Architecture, Database Design & Offline Synchronization

## 1. Platform Architecture
- **UI & State:** React 19 + TypeScript (strict) + Vite + Tailwind CSS v4 + Recharts + Lucide icons.
- **Local Persistent Database:** IndexedDB via **Dexie.js** (`ChicCollectionDB`) storing all 17 domain collections plus sync infrastructure tables.
- **Offline App Shell:** **Workbox Service Worker** via `vite-plugin-pwa`, precaching HTML/JS/CSS/icons and caching fonts/images so the app cold-boots offline.
- **Cloud Layer (optional until configured):** Firebase Authentication, Cloud Firestore (multi-tab persistent cache), and Firebase Storage.
- **Future Native Packaging:** `capacitor.config.ts` prepared for Android APK compilation without pretending the web app is already a native APK.

## 2. Database Schema (17 Domain Collections + 3 Sync Tables)
Every domain entity extends `BaseEntity`:
- `id`: UUIDv4 client-generated primary key (idempotency key)
- `createdAt` / `updatedAt`: ISO-8601 timestamps
- `userId`: employee ID responsible
- `deviceId`: persistent device identifier (e.g., `CC-A4F2`)
- `version`: monotonic integer used for optimistic concurrency control
- `syncStatus`: `'synced' | 'pending' | 'error'`

| Collection | Purpose | Sync Policy |
|---|---|---|
| `users` | Login identity mirror | Versioned mutable |
| `employees` | Staff profiles, roles (`OWNER`, `MANAGER`, `CASHIER`), active flag, discount caps | Versioned mutable |
| `categories` | Clothing categories (AR/FR) | Versioned mutable |
| `products` | Style-level clothing records, purchase/selling price, barcode, image | Versioned mutable |
| `productVariants` | Size (`XS`–`XXL`), color, hex, SKU, barcode, quantity, low-stock threshold | Transactional version check |
| `suppliers` | Supplier directory & payable balances | Versioned mutable |
| `purchases` | Purchase orders (`DRAFT`, `ORDERED`, `RECEIVED`, `CANCELLED`) | Versioned mutable |
| `purchaseItems` | Line items per purchase order | Append-only |
| `sales` | Invoices with totals, COGS, gross profit, paid/remaining, offline flag | Append-only (status updates only) |
| `saleItems` | Exact price & cost snapshot per sold variant | Append-only |
| `payments` | All cash flows (`SALE`, `DEBT_PAYMENT`, `PURCHASE`, `SUPPLIER_PAYMENT`, `REFUND`) | Append-only |
| `customers` | Customer directory, total spent, outstanding debt | Versioned mutable |
| `expenses` | Store expenses & reversal entries | Append-only (reversals) |
| `stockMovements` | Immutable inventory delta ledger (`SALE`, `RETURN`, `PURCHASE_RECEIVED`, `ADJUSTMENT`, etc.) | Append-only |
| `returns` | Product returns & financial/cost reversals | Append-only |
| `auditLogs` | Complete employee activity trail | Append-only |
| `settings` | Store metadata, receipt design, thresholds, language, theme | Versioned mutable |
| `syncQueue` | Durable local outbox queue (`PENDING`, `SYNCING`, `SYNCED`, `FAILED`) | Local only |
| `syncMeta` | Last sync time, device ID, stock snapshot timestamp | Local only |
| `syncConflicts` | Unresolved optimistic concurrency conflicts for owner review | Local only |

## 3. Offline-First & Multi-Device Synchronization Strategy
- **Visible Sync Indicator:**
  - **GREEN:** All pending operations synchronized with cloud.
  - **ORANGE:** Offline mode or queued operations waiting to synchronize (plus staleness warning).
  - **RED:** Sync error or unresolved conflict requiring owner review.
- **Unique Offline Invoice Numbers:** `INV-{DEV4}-{YYMMDD}-{SEQ}` (e.g., `INV-A4F2-261226-0001`) eliminates invoice collisions across disconnected devices.
- **Idempotency:** Every queued operation carries a UUIDv4 ID and append-only documents use client-generated UUID document IDs so network retries never create duplicate sales or payments.
- **Multi-Device Offline Rule:** Disconnected devices record sales independently and queue `stockMovements` deltas alongside sale records. On reconnect, optimistic version checking prevents silently overwriting a newer remote stock update; conflicts are surfaced in the Sync Conflict Review drawer instead of being lost.
- **Safe Fallback:** When Firebase environment variables are missing, the app stays fully operational in persistent Local Mode and keeps operations safely queued until cloud credentials are configured.

## 4. Exact Financial Formulas
```
Total Revenue       = (Completed Gross Sales − Discounts) − Returns
Cost of Goods Sold  = Sold Item Purchase Cost − Returned Item Cost Reversal
Gross Profit        = Total Revenue − Cost of Goods Sold
Operating Expenses  = Active Expenses − Expense Reversals
Net Operating Result = Gross Profit − Operating Expenses
Cash Received       = (Sale Payments + Customer Debt Payments) − Cash Refunds
Customer Receivables = Sum of Customer Outstanding Debts
Supplier Payables   = Sum of Supplier Outstanding Debts
```
