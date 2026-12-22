# Secure Multi-Provider IMEI / TAC Lookup Backend Proxy

MobiCart Web **never** embeds third-party IMEI API keys in frontend code. Out of the box, the app validates 15-digit IMEIs with the Luhn checksum, checks Firestore `tac_catalog`, and lazily queries the real **270,644-entry worldwide open TAC database** (`public/tac-db/*.json`, MIT-licensed [MoazEb/tac-database](https://github.com/MoazEb/tac-database), updated Dec 2026) covering all global brands including Apple, Samsung, Vivo, Oppo, Xiaomi, OnePlus, Realme, Motorola, Google, Nothing, iQOO, Honor, Huawei, Nokia, Sony, Asus, Infinix, Tecno, and more.

To add **live commercial SKU-level lookups** (RAM, ROM/Storage, Colour, carrier/blacklist data) with automatic **primary → fallback provider failover**:

1. Set your backend secrets (keys stay strictly server-side):
   ```bash
   firebase functions:secrets:set IMEI_API_BASE_URL
   firebase functions:secrets:set IMEI_API_KEY
   # Optional second provider fallback:
   firebase functions:secrets:set IMEI_FALLBACK_API_BASE_URL
   firebase functions:secrets:set IMEI_FALLBACK_API_KEY
   firebase deploy --only functions:imeiLookup --project mobile-town
   ```
2. Set `VITE_IMEI_API_URL` to the deployed HTTPS endpoint URL in `.env.local` (or CI build env) and rebuild the web app.

If the external API is unreachable or missing a record, MobiCart automatically falls back to Firestore `tac_catalog` and the 270,644-entry Global TAC DB.
