# Firebase Configuration & Security Rules Setup

When Firebase credentials are absent, **CHIC COLLECTION** runs smoothly in persistent **Local Offline Mode**. Follow these steps to enable real multi-device cloud synchronization.

## 1. Create a Firebase Project
1. Open the [Firebase Console](https://console.firebase.google.com/).
2. Create a new project (e.g., `chic-collection-store`).
3. Register a **Web App** inside the project and copy its config values.

## 2. Enable Required Services
1. **Authentication:** Enable **Google Sign-In** (and optionally Email/Password if preferred). Add your deployed domain(s) to *Authorized domains*.
2. **Cloud Firestore:** Create a Firestore database in production mode (choose the nearest region, e.g., `europe-west1` or `europe-west3` for low latency from Algeria).
3. **Firebase Storage:** Enable Storage for product photos and expense receipt images.

## 3. Configure Environment Variables
Copy `.env.example` to `.env.local` and fill in your Web App configuration:

```env
VITE_FIREBASE_API_KEY=your_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id
VITE_FIREBASE_DATABASE_ID=(default)
```

> **Security Note:** Never commit `.env.local` to git and never place Firebase Admin SDK private keys or service account JSON files in frontend code.

## 4. Deploy Security Rules & Indexes
This repository includes ready-to-deploy security files:
- `firestore.rules` — Enforces `OWNER`, `MANAGER`, and `CASHIER` permissions on the backend, prevents deleting completed sales/payments/audit logs, and guards monotonic inventory updates.
- `storage.rules` — Limits image uploads to authenticated employees with 5 MB max size and `image/*` content type.
- `firestore.indexes.json` — Composite indexes for fast filtered sales, stock movements, expenses, and audit queries.

Deploy them with the Firebase CLI (or paste directly into the Firebase Console Rules tab):

```bash
firebase deploy --only firestore:rules,firestore:indexes,storage
```

## 5. Initial Owner Bootstrap
When using Firestore for the first time, create the owner document in `employees/{yourAuthUid}` with:
```json
{
  "id": "<yourAuthUid>",
  "name": "Owner Name",
  "email": "owner@yourdomain.com",
  "role": "OWNER",
  "active": true,
  "maxDiscountPct": 100
}
```
Subsequent employees can then be managed from **Settings → Employees & Roles**.
