/**
 * Secure Multi-Provider Backend Proxy for Worldwide IMEI / TAC Lookup (Firebase Cloud Functions v2)
 *
 * Keeps all third-party IMEI API keys strictly on the backend (never exposed to browser code).
 * Supports automatic failover across TWO external IMEI/device databases:
 *   1. Primary API  : IMEI_API_BASE_URL  + IMEI_API_KEY
 *   2. Fallback API : IMEI_FALLBACK_API_BASE_URL + IMEI_FALLBACK_API_KEY
 *
 * Expected response JSON consumed by src/services/imeiLookupService.ts:
 * {
 *   found: boolean,
 *   brand?: string,
 *   model?: string,
 *   modelCode?: string,
 *   releaseYear?: string,
 *   ram?: string,
 *   storage?: string,
 *   color?: string,
 *   variants?: Array<{ ram: string, storage: string, color?: string }>,
 *   source?: string,
 *   error?: string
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

function normalizeProviderResponse(payload, fallbackSourceName) {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload.object || payload.result || payload.data || payload;
  const brand = obj.brand || obj.make || obj.manufacturer || payload.brand || '';
  const model = obj.model || obj.modelName || obj.marketing_name || obj.name || payload.model || '';
  if (!brand && !model) return null;

  return {
    found: true,
    brand: String(brand).trim(),
    model: String(model).trim(),
    modelCode: String(obj.modelCode || obj.model_code || obj.device_code || '').trim(),
    releaseYear: String(obj.releaseYear || obj.release_year || '').trim(),
    ram: String(obj.ram || obj.memory || '').trim(),
    storage: String(obj.storage || obj.rom || obj.capacity || '').trim(),
    color: String(obj.color || obj.colour || '').trim(),
    variants: Array.isArray(obj.variants) ? obj.variants : [],
    source: String(payload.provider || fallbackSourceName)
  };
}

async function queryProvider(baseUrl, apiKey, imei, label) {
  const separator = baseUrl.includes('?') ? '&' : '?';
  const url = `${baseUrl}${separator}imei=${encodeURIComponent(imei)}`;
  const resp = await fetch(url, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'x-api-key': apiKey,
      Accept: 'application/json'
    },
    signal: AbortSignal.timeout(8000)
  });

  if (!resp.ok) {
    throw new Error(`${label} returned HTTP ${resp.status}`);
  }
  const json = await resp.json();
  return normalizeProviderResponse(json, label);
}

exports.imeiLookup = onRequest(
  {
    cors: true,
    secrets: ['IMEI_API_KEY', 'IMEI_API_BASE_URL', 'IMEI_FALLBACK_API_KEY', 'IMEI_FALLBACK_API_BASE_URL']
  },
  async (req, res) => {
    const rawImei = String(req.query.imei || req.body?.imei || '').replace(/\D/g, '');
    if (!isValidLuhnImei(rawImei)) {
      return res.status(400).json({ found: false, error: 'Invalid 15-digit IMEI (Luhn checksum failed).' });
    }

    const errors = [];

    // 1. Primary external IMEI / TAC API
    if (process.env.IMEI_API_BASE_URL && process.env.IMEI_API_KEY) {
      try {
        const hit = await queryProvider(
          process.env.IMEI_API_BASE_URL,
          process.env.IMEI_API_KEY,
          rawImei,
          'Primary IMEI API'
        );
        if (hit) return res.status(200).json(hit);
      } catch (err) {
        errors.push(err?.message || 'Primary IMEI API failed');
      }
    }

    // 2. Secondary / alternative device specification API failover
    if (process.env.IMEI_FALLBACK_API_BASE_URL && process.env.IMEI_FALLBACK_API_KEY) {
      try {
        const hit = await queryProvider(
          process.env.IMEI_FALLBACK_API_BASE_URL,
          process.env.IMEI_FALLBACK_API_KEY,
          rawImei,
          'Fallback Device Specs API'
        );
        if (hit) return res.status(200).json(hit);
      } catch (err) {
        errors.push(err?.message || 'Fallback Device Specs API failed');
      }
    }

    if (!process.env.IMEI_API_BASE_URL && !process.env.IMEI_FALLBACK_API_BASE_URL) {
      return res.status(503).json({
        found: false,
        error: 'No external IMEI API providers configured on the backend.'
      });
    }

    return res.status(200).json({
      found: false,
      error: errors.length ? errors.join(' | ') : 'Device details were not returned by upstream providers.'
    });
  }
);
