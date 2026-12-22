# Secure IMEI / TAC Lookup Backend Proxy

The MobiCart Web frontend **never** stores third-party IMEI API keys. To enable live worldwide device lookup (Apple, Samsung, Vivo, Oppo, Xiaomi, OnePlus, Realme, Motorola, etc.) beyond the Firestore `tac_catalog` and verified built-in TAC table:

1. Deploy `index.js` as a Firebase Cloud Function v2 (or adapt it to a Cloudflare Worker / Vercel API route).
2. Store your provider credentials as backend secrets:
   ```bash
   firebase functions:secrets:set IMEI_API_KEY
   firebase functions:secrets:set IMEI_API_BASE_URL
   firebase deploy --only functions:imeiLookup --project mobile-town
   ```
3. Set the deployed HTTPS endpoint as `VITE_IMEI_API_URL` in `.env.local` (or your CI build environment) and rebuild the web app.

Until `VITE_IMEI_API_URL` is configured, MobiCart Web still validates 15-digit IMEIs with the Luhn checksum, checks inventory duplicates, and performs **exact 8-digit TAC lookups** against Firestore `tac_catalog` and the built-in verified TAC catalog (never fabricating fake specs).
