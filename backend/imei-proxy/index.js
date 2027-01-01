/**
 * Shared Secure Backend Proxy for Worldwide IMEI / TAC Lookup (Firebase Cloud Functions v2)
 * Used by BOTH the MobiCart Web Application and the MobiCart Android Application.
 *
 * Security:
 *   - All third-party IMEI API keys stay strictly on the backend (Firebase Functions Secrets).
 *   - Never exposes API keys to browser or Android code.
 *
 * Lookup Priority:
 *   1. Primary commercial IMEI API  : IMEI_API_BASE_URL + IMEI_API_KEY
 *   2. Secondary fallback API       : IMEI_FALLBACK_API_BASE_URL + IMEI_FALLBACK_API_KEY
 *   3. Worldwide open TAC database  : https://mkcommunication-pos.web.app/tac-db/<prefix3>.json
 *      (270,644 real GSMA TAC entries — never fabricates RAM, storage, or colour)
 *
 * Unified JSON Response Contract:
 * {
 *   found: boolean,
 *   status: 'found' | 'not_found' | 'api_error' | 'invalid_imei',
 *   imei: string,
 *   tac: string,
 *   luhnValid: boolean,
 *   brand: string,
 *   model: string,
 *   modelCode: string,
 *   releaseYear: string,
 *   ram: string,
 *   storage: string,
 *   color: string,
 *   variant: string,
 *   variants: Array<{ ram: string, storage: string, color?: string }>,
 *   source: string,
 *   error?: string
 * }
 */

const { onRequest } = require('firebase-functions/v2/https');

const PROVIDER_TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const responseCache = new Map();
const inflightRequests = new Map();
const tacShardCache = new Map();

const TAC_DB_BASE_URLS = [
  'https://mkcommunication-pos.web.app/tac-db',
  'https://letsbdift.github.io/mobicart-web/tac-db'
];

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

function normalizeBrand(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const map = {
    APPLE: 'Apple',
    SAMSUNG: 'Samsung',
    ONEPLUS: 'OnePlus',
    '1+': 'OnePlus',
    XIAOMI: 'Xiaomi',
    REDMI: 'Redmi',
    POCO: 'POCO',
    VIVO: 'Vivo',
    IQOO: 'iQOO',
    OPPO: 'Oppo',
    REALME: 'Realme',
    GOOGLE: 'Google',
    NOTHING: 'Nothing',
    MOTOROLA: 'Motorola',
    NOKIA: 'Nokia',
    HONOR: 'Honor',
    HUAWEI: 'Huawei',
    ASUS: 'Asus',
    SONY: 'Sony',
    INFINIX: 'Infinix',
    TECNO: 'Tecno'
  };
  return map[clean.toUpperCase()] || clean;
}

function normalizeProviderResponse(payload, fallbackSourceName, imei) {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload.object || payload.result || payload.data || payload;
  const brand = normalizeBrand(obj.brand || obj.make || obj.manufacturer || payload.brand || '');
  const model = String(obj.model || obj.modelName || obj.marketing_name || obj.name || payload.model || '').trim();
  if (!brand && !model) return null;

  const variants = Array.isArray(obj.variants)
    ? obj.variants
        .filter((v) => v && typeof v === 'object' && (v.ram || v.storage || v.color || v.colour))
        .map((v) => ({
          ram: String(v.ram || '').trim(),
          storage: String(v.storage || v.rom || '').trim(),
          color: String(v.color || v.colour || '').trim()
        }))
    : [];

  const ram = String(obj.ram || obj.memory || variants[0]?.ram || '').trim();
  const storage = String(obj.storage || obj.rom || obj.capacity || variants[0]?.storage || '').trim();
  const color = String(obj.color || obj.colour || variants[0]?.color || '').trim();
  const variant = String(
    obj.variant ||
      [ram, storage, color].filter(Boolean).join(' / ')
  ).trim();

  return {
    found: true,
    status: 'found',
    imei,
    tac: imei.slice(0, 8),
    luhnValid: true,
    brand,
    model,
    modelCode: String(obj.modelCode || obj.model_code || obj.device_code || '').trim(),
    releaseYear: String(obj.releaseYear || obj.release_year || '').trim(),
    ram,
    storage,
    color,
    variant,
    variants,
    source: String(payload.provider || fallbackSourceName)
  };
}

async function fetchWithRetry(url, options, maxRetries = 1) {
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const resp = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS)
      });
      if (resp.status >= 500 && attempt < maxRetries) {
        lastErr = new Error(`HTTP ${resp.status}`);
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      return resp;
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  }
  throw lastErr;
}

async function queryProvider(baseUrl, apiKey, imei, label) {
  const separator = baseUrl.includes('?') ? '&' : '?';
  const url = `${baseUrl}${separator}imei=${encodeURIComponent(imei)}`;
  const resp = await fetchWithRetry(url, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'x-api-key': apiKey,
      Accept: 'application/json'
    }
  });
  if (resp.status === 401 || resp.status === 403) {
    throw new Error(`${label} authentication failed (HTTP ${resp.status})`);
  }
  if (!resp.ok) {
    throw new Error(`${label} returned HTTP ${resp.status}`);
  }
  const json = await resp.json();
  return normalizeProviderResponse(json, label, imei);
}

async function lookupGlobalTacShard(imei) {
  const tac = imei.slice(0, 8);
  const prefix3 = tac.slice(0, 3);
  if (!/^\d{3}$/.test(prefix3)) return null;

  let shard = tacShardCache.get(prefix3);
  if (!shard) {
    for (const base of TAC_DB_BASE_URLS) {
      try {
        const resp = await fetchWithRetry(`${base}/${prefix3}.json`, { headers: { Accept: 'application/json' } }, 0);
        if (resp.ok && (resp.headers.get('content-type') || '').includes('json')) {
          shard = await resp.json();
          tacShardCache.set(prefix3, shard);
          break;
        }
      } catch {
        // try next mirror
      }
    }
  }
  if (!shard) return null;
  const entry = shard[tac.slice(3)];
  if (!Array.isArray(entry) || (!entry[0] && !entry[1])) return null;

  const rawBrand = String(entry[0] || '');
  const rawSpecs = String(entry[1] || '');
  const brand = normalizeBrand(rawBrand);
  const parts = rawSpecs.split(',').map((p) => p.trim()).filter((p) => p && p.toUpperCase() !== 'N/A');
  const yearMatch = rawSpecs.match(/\b(20[0-2]\d)\b/);
  const model = parts.find((p) => p !== p.toUpperCase() && !/^[\d\s-]+$/.test(p)) || parts[0] || '';

  return {
    found: true,
    status: 'found',
    imei,
    tac,
    luhnValid: true,
    brand,
    model,
    modelCode: '',
    releaseYear: yearMatch ? yearMatch[1] : '',
    ram: '',
    storage: '',
    color: '',
    variant: '',
    variants: [],
    source: 'Global TAC DB'
  };
}

async function executeLookup(rawImei) {
  const cached = responseCache.get(rawImei);
  if (cached && cached.expiresAt > Date.now()) {
    return { statusCode: 200, body: cached.body };
  }

  const errors = [];
  let hadProviderError = false;

  // 1. Primary external IMEI API
  if (process.env.IMEI_API_BASE_URL && process.env.IMEI_API_KEY) {
    try {
      const hit = await queryProvider(
        process.env.IMEI_API_BASE_URL,
        process.env.IMEI_API_KEY,
        rawImei,
        'Primary IMEI API'
      );
      if (hit) {
        responseCache.set(rawImei, { expiresAt: Date.now() + CACHE_TTL_MS, body: hit });
        return { statusCode: 200, body: hit };
      }
    } catch (err) {
      hadProviderError = true;
      errors.push(err?.message || 'Primary IMEI API failed');
    }
  }

  // 2. Secondary fallback device specs API
  if (process.env.IMEI_FALLBACK_API_BASE_URL && process.env.IMEI_FALLBACK_API_KEY) {
    try {
      const hit = await queryProvider(
        process.env.IMEI_FALLBACK_API_BASE_URL,
        process.env.IMEI_FALLBACK_API_KEY,
        rawImei,
        'Fallback Device Specs API'
      );
      if (hit) {
        responseCache.set(rawImei, { expiresAt: Date.now() + CACHE_TTL_MS, body: hit });
        return { statusCode: 200, body: hit };
      }
    } catch (err) {
      hadProviderError = true;
      errors.push(err?.message || 'Fallback Device Specs API failed');
    }
  }

  // 3. Worldwide open TAC DB fallback (never fabricates RAM/storage/colour)
  const tacHit = await lookupGlobalTacShard(rawImei);
  if (tacHit) {
    if (errors.length > 0) tacHit.error = errors.join(' | ');
    responseCache.set(rawImei, { expiresAt: Date.now() + CACHE_TTL_MS, body: tacHit });
    return { statusCode: 200, body: tacHit };
  }

  const body = {
    found: false,
    status: hadProviderError ? 'api_error' : 'not_found',
    imei: rawImei,
    tac: rawImei.slice(0, 8),
    luhnValid: true,
    brand: '',
    model: '',
    modelCode: '',
    releaseYear: '',
    ram: '',
    storage: '',
    color: '',
    variant: '',
    variants: [],
    source: '',
    error: errors.length
      ? errors.join(' | ')
      : !process.env.IMEI_API_BASE_URL
        ? 'No external IMEI API configured; TAC not found in global database.'
        : 'Device not found.'
  };
  return { statusCode: 200, body };
}

exports.imeiLookup = onRequest(
  {
    cors: true,
    secrets: ['IMEI_API_KEY', 'IMEI_API_BASE_URL', 'IMEI_FALLBACK_API_KEY', 'IMEI_FALLBACK_API_BASE_URL']
  },
  async (req, res) => {
    const rawImei = String(req.query.imei || req.body?.imei || '').replace(/\D/g, '');
    if (!isValidLuhnImei(rawImei)) {
      return res.status(400).json({
        found: false,
        status: 'invalid_imei',
        imei: rawImei,
        tac: rawImei.slice(0, 8),
        luhnValid: false,
        variants: [],
        error: 'Invalid 15-digit IMEI (Luhn checksum failed).'
      });
    }

    let pending = inflightRequests.get(rawImei);
    if (!pending) {
      pending = executeLookup(rawImei).finally(() => inflightRequests.delete(rawImei));
      inflightRequests.set(rawImei, pending);
    }

    try {
      const result = await pending;
      return res.status(result.statusCode).json(result.body);
    } catch (err) {
      return res.status(502).json({
        found: false,
        status: 'api_error',
        imei: rawImei,
        tac: rawImei.slice(0, 8),
        luhnValid: true,
        variants: [],
        error: err?.message || 'API connection failed.'
      });
    }
  }
);
