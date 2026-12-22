/**
 * Secure Backend Proxy for Worldwide IMEI / TAC Lookup (Firebase Cloud Functions v2)
 *
 * Keeps IMEI_API_KEY strictly on the server (never exposed to the browser bundle).
 * Deploy this endpoint (or port to Cloudflare Workers / Vercel API Routes) and set
 * VITE_IMEI_API_URL to its HTTPS URL in the web app build environment.
 *
 * Expected response JSON consumed by src/services/imeiLookupService.ts:
 * {
 *   found: boolean,
 *   brand?: string,
 *   model?: string,
 *   ram?: string,
 *   storage?: string,
 *   color?: string,
 *   variants?: Array<{ ram: string, storage: string, color?: string }>,
 *   baseBuybackPrice?: number,
 *   typicalRetailPrice?: number,
 *   source?: string
 * }
 */

const { onRequest } = require('firebase-functions/v2/https');

function isValidLuhnImei(imei) {
  if (!/^\d{15}$/.test(imei)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = Number(imei[i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

exports.imeiLookup = onRequest({ cors: true, secrets: ['IMEI_API_KEY', 'IMEI_API_BASE_URL'] }, async (req, res) => {
  const rawImei = String(req.query.imei || req.body?.imei || '').replace(/\D/g, '');
  if (!isValidLuhnImei(rawImei)) {
    return res.status(400).json({ found: false, error: 'Invalid 15-digit IMEI (Luhn checksum failed).' });
  }

  const apiKey = process.env.IMEI_API_KEY;
  const baseUrl = process.env.IMEI_API_BASE_URL; // e.g. your licensed GSMA / IMEI.info / IMEIcheck endpoint
  if (!apiKey || !baseUrl) {
    return res.status(503).json({
      found: false,
      error: 'IMEI_API_KEY or IMEI_API_BASE_URL secret is not configured on the backend.'
    });
  }

  try {
    const separator = baseUrl.includes('?') ? '&' : '?';
    const upstream = await fetch(`${baseUrl}${separator}imei=${encodeURIComponent(rawImei)}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json'
      }
    });

    if (!upstream.ok) {
      return res.status(502).json({ found: false, error: `Upstream IMEI provider returned ${upstream.status}.` });
    }

    const payload = await upstream.json();

    // Adapt field names below to match your chosen IMEI provider's schema.
    const brand = payload.brand || payload.make || payload.object?.brand || '';
    const model = payload.model || payload.modelName || payload.object?.model || payload.object?.name || '';
    const ram = payload.ram || payload.object?.ram || '';
    const storage = payload.storage || payload.rom || payload.object?.storage || '';
    const color = payload.color || payload.colour || payload.object?.color || '';
    const variants = Array.isArray(payload.variants) ? payload.variants : [];

    if (!brand || !model) {
      return res.status(200).json({ found: false, error: 'No matching device details returned by provider.' });
    }

    return res.status(200).json({
      found: true,
      brand,
      model,
      ram,
      storage,
      color,
      variants,
      source: payload.provider || 'IMEI API'
    });
  } catch (err) {
    return res.status(500).json({ found: false, error: err?.message || 'IMEI lookup failed.' });
  }
});
