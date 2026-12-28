# CHIC COLLECTION — Internal Fashion Store Management System

**CHIC COLLECTION** is a mobile-first, offline-first Progressive Web Application (PWA) built exclusively for the owner and authorized employees of a physical women's clothing store in Algeria.

> **Important:** This is an **internal store management tool**, not an e-commerce website. There is no public shopping cart, public catalog, or online checkout.

## Key Features
- **Offline-First Architecture:** Powered by IndexedDB (Dexie.js) + Service Worker (Workbox). Create products, process sales, register payments, record expenses, and view stock even without internet. Automatic idempotent synchronization occurs when connectivity returns.
- **Luxury Minimalist Design:** Warm cream (`#F6F4F0`), Obsidian (`#171717`), Champagne Gold (`#C6A46C`), light & dark themes, mobile-first bottom navigation + desktop sidebar.
- **Arabic (RTL) & French (LTR):** Default Arabic interface with instant French switcher and Algerian Dinar (`DZD`) precision accounting.
- **Fashion Variant Inventory:** Size matrix (`XS`–`XXL`), colors with swatches, individual SKUs, GS1 Algeria barcodes (`613...`), stock adjustments, movement ledger, and Excel/CSV import-export.
- **Ultra-Fast POS:** Barcode Enter-to-add, quick variant picker, discounts with role-based caps, split/partial/debt payments, printable 80mm thermal & A4 PDF receipts.
- **Role-Based Access Control (RBAC):** Separate employee accounts for `OWNER`, `MANAGER`, and `CASHIER`, enforced both in the UI and in `firestore.rules`.
- **Financial Engine:** Clear separation between Total Revenue, COGS, Gross Profit, Operating Expenses, Net Operating Result, Cash Received, Customer Receivables, and Supplier Payables.
- **Immutable Ledger & Audit Trail:** Completed sales and stock movements are never deleted; corrections use returns and reversal entries. Every important action is logged with employee ID and timestamp.
- **Installable PWA + Capacitor Ready:** Install directly on Android smartphones via Chrome's "Add to Home Screen", and packaged cleanly for future Android APK builds via `capacitor.config.ts`.

## Quick Start

```bash
# Install dependencies (Bun or npm)
bun install

# Start development server
bun run dev

# Run automated QA scenario tests (10 store scenarios)
bun run test

# Type-check & build production PWA bundle
bun run typecheck && bun run build
```

## Documentation
- [Architecture & Offline Sync Strategy](docs/ARCHITECTURE.md)
- [Firebase Configuration & Security Rules](docs/FIREBASE_SETUP.md)
- [Android Installation & Capacitor APK Guide](docs/ANDROID_AND_CAPACITOR.md)
- [Build & Deployment Guide](docs/DEPLOYMENT.md)
- [Testing & Quality Report](docs/TESTING_REPORT.md)
