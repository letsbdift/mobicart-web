# MobiCart Web App (`mobile-town` Shared Firebase Backend)

Full-parity web portal for **MobiCart** connecting directly to the exact same Firebase project (`mobile-town`), Firebase Auth user pool, Cloud Firestore database, and Firebase Storage bucket used by the MobiCart Android app (`com.mkcom.mobicart`).

---

## 1. `firebaseConfig` Setup (`mobile-town`)

The web app is pre-configured in [`src/firebase/config.ts`](src/firebase/config.ts) with the `mobile-town` project coordinates from Android `google-services.json`:

- `projectId`: `mobile-town`
- `authDomain`: `mobile-town.firebaseapp.com`
- `storageBucket`: `mobile-town.firebasestorage.app`
- `messagingSenderId`: `11231077194`
- Offline persistence: `initializeFirestore` with `persistentLocalCache({ tabManager: persistentMultipleTabManager() })` (multi-tab IndexedDB persistence).

### Setup Steps
1. Open **Firebase Console -> Project `mobile-town` -> Project Settings -> Your apps -> Add Web App**.
2. Copy the generated Web `appId` into `.env.local` (`VITE_FIREBASE_APP_ID=...`).
3. Ensure **Email/Password** and **Phone** providers are enabled under **Authentication -> Sign-in method**, and add your web domain (`localhost`, Hosting domain) to **Authorized domains**.
4. Deploy composite indexes from [`firestore.indexes.json`](firestore.indexes.json):
   ```bash
   firebase deploy --only firestore:indexes --project mobile-town
   ```

---

## 2. Running Locally & Production Build

```bash
npm install
npm run dev      # Local dev server
npm run build    # TypeScript check + Vite production bundle
```

---

## 3. Role-by-Role Android Parity Verification Checklist

| Capability / Guardrail | Super Admin | Owner | Admin | Cash Handler | Repair Desk Mgr | Staff | Cashier | Seller |
|---|---|---|---|---|---|---|---|---|
| **Admin Approval Gate (`status == approved`)** | Enforced | Enforced | Enforced | Enforced | Enforced | Enforced | Enforced | Enforced |
| **Branch Scope** | All Branches | All Branches | Assigned Branch | Assigned Branch | Assigned Branch | Assigned Store | Assigned Store | Assigned Store |
| **Buy Mobile + Camera + KYC + Shapath Patra** | Full | Full | Create/Edit | Via Role | View | Create | - | Create |
| **Sell Mobile (POS) + GST + Invoices (A4/80mm)** | Full | Full | Full | Counter | - | Create | - | Create |
| **Minimum Selling Price & Live `OVR-` Overrides** | Approves | Approves | Approves | - | - | Guarded | - | Requests `REQ-` |
| **Cost & Profit Visibility (`buyPrice`, `profit`)** | Visible | Visible | Configurable | Stripped | Stripped | Stripped | Stripped | **Stripped in query/UI** |
| **Ready to Sell + Share Stock (`.xlsx` & PDF)** | Full | Full | Full | - | View | Share | - | View Stock |
| **Sold Archive (Read-Only) + Invoice Download** | Full | Full | Full | View | View | View | View | View |
| **Repair Desk (`REP-`), Returns (`RTN-`), Restock (`RST-`)** | Full | Full | Full | - | Repair Full | Intake | - | Intake |
| **Cash Register (`DEP-`) Custody & Reconciliation** | Full | Full | Full | **Counts & Resets** | - | Submits | Submits | Submits |
| **GST Compliance (GSTR-1/3B/2B, Sec 32(5)) & P&L Reports** | Full | Full | Full | - | - | Hidden | - | Hidden |
| **Super Admin Transfer & Cash Handler Custody Invariants** | Transfer Only | Root | Guarded | Protected | - | - | - | - |
