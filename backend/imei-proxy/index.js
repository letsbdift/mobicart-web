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

const VALID_ROM_GB = new Set([32, 64, 128, 256, 512]);
const VALID_ROM_TB = new Set([1, 2]);
const RAM_GB_VALUES = new Set([1, 2, 3, 4, 6, 8, 12, 16, 18, 24]);

function normalizeStorageCapacity(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  // Reject strings explicitly labeled as RAM/LPDDR
  if (/\b(ram|lpddr\w*)\b/i.test(s) && !/\b(rom|storage|ufs|emmc|nvme|internal)\b/i.test(s)) {
    return '';
  }
  const found = new Set();
  const re = /\b(\d{1,4})\s?(TB|GB)\b(?:\s?(ROM|STORAGE|INTERNAL|UFS|EMMC|NVME|RAM|LPDDR\w*))?/gi;
  let m;
  while ((m = re.exec(s)) !== null) {
    const val = Number(m[1]);
    const unit = m[2].toUpperCase();
    const label = (m[3] || '').toUpperCase();
    if (label === 'RAM' || label.startsWith('LPDDR')) continue;
    if (unit === 'TB' && VALID_ROM_TB.has(val)) {
      found.add(`${val} TB`);
    } else if (unit === 'GB') {
      if (val === 1024) found.add('1 TB');
      else if (val === 2048) found.add('2 TB');
      else if (VALID_ROM_GB.has(val)) found.add(`${val} GB`);
      else if (RAM_GB_VALUES.has(val)) continue; // Never confuse RAM with storage
    }
  }
  // Only return storage when EXACTLY ONE unique ROM capacity is present
  if (found.size === 1) return Array.from(found)[0];
  return '';
}

function normalizeRamCapacity(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/\b(\d{1,2})\s?GB\b/i);
  if (!m) return '';
  const val = Number(m[1]);
  if (!RAM_GB_VALUES.has(val)) return ''; // Never confuse ROM (64/128/256/512 GB) with RAM
  return `${val} GB`;
}

function normalizeProviderResponse(payload, fallbackSourceName, imei) {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload.object || payload.result || payload.data || payload;
  const brand = normalizeBrand(obj.brand || obj.make || obj.manufacturer || payload.brand || '');
  const model = String(
    obj.marketingName ||
      obj.marketing_name ||
      obj.commercialName ||
      obj.commercial_name ||
      obj.deviceName ||
      obj.device_name ||
      obj.modelName ||
      obj.model ||
      obj.name ||
      payload.model ||
      ''
  ).trim();
  if (!brand && !model) return null;

  const variants = Array.isArray(obj.variants)
    ? obj.variants
        .filter((v) => v && typeof v === 'object' && (v.ram || v.storage || v.rom || v.internalStorage || v.internal_storage || v.capacity || v.color || v.colour))
        .map((v) => {
          const vRam = normalizeRamCapacity(v.ram || v.ram_size || v.ramSize || '');
          const vStorage = normalizeStorageCapacity(
            v.storage || v.internalStorage || v.internal_storage || v.rom || v.rom_size || v.capacity || v.storageCapacity || v.storage_capacity || ''
          );
          return {
            ram: vRam || String(v.ram || '').trim(),
            storage: vStorage,
            color: String(v.color || v.colour || '').trim()
          };
        })
        .filter((v) => v.ram || v.storage || v.color)
    : [];

  // Map RAM and ROM independently — NEVER confuse RAM with storage and NEVER pick variants[0]!
  const rawRam = obj.ram || obj.ram_size || obj.ramSize || obj.memory || '';
  const ram = normalizeRamCapacity(rawRam);

  const rawStorage =
    obj.internalStorage ||
    obj.internal_storage ||
    obj.storageCapacity ||
    obj.storage_capacity ||
    obj.storage ||
    obj.rom ||
    obj.rom_size ||
    obj.capacity ||
    obj.flash ||
    '';
  const distinctVariantStorages = Array.from(new Set(variants.map((v) => v.storage).filter(Boolean)));
  const storage =
    normalizeStorageCapacity(rawStorage) ||
    (distinctVariantStorages.length === 1 ? distinctVariantStorages[0] : '');

  const color = String(obj.color || obj.colour || '').trim();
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
    modelCode: String(obj.modelCode || obj.model_code || obj.modelNumber || obj.model_number || obj.device_code || '').trim(),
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

const MFG_PREFIX_RE = /^(1\+|samsung|apple|xiaomi|redmi|poco|vivo mobile|vivo|iqoo|oppo|realme chongqing|realme|oneplus|google|nothing technology|nothing|motorola|honor|huawei|lenovo|nokia|asus|sony|infinix|tecno|itel|lava|micromax|zte)\s+/i;

function isTechnicalModelCode(token) {
  const t = token.trim();
  if (!t || t.toUpperCase() === 'N/A') return false;
  if (/^\d{4}$/.test(t)) return true;
  if (/^(global|china|india|eu|us|na)(\s+model)?$/i.test(t)) return true;
  if (/^international(\s+model)?$/i.test(t)) return true;
  if (/^(intel|qualcomm|qc|sd|snapdragon|mediatek|mtk|dimensity|tensor|exynos|bionic)\b/i.test(t)) return true;
  const withoutYear = t.replace(/(20[1-2]\d)$/, '').trim() || t;
  const bare = withoutYear.replace(MFG_PREFIX_RE, '').trim();
  const check = bare || withoutYear;
  if (!/\s/.test(check) && /\d/.test(check) && /[A-Z]/i.test(check)) {
    if (/^[A-Z]{1,4}-?[A-Z0-9]{2,}(\/[A-Z0-9]{1,4})?$/i.test(check)) return true;
    if (/^\d{4,7}[A-Z0-9]{2,}(\/[A-Z0-9]{1,4})?$/i.test(check)) return true;
  }
  return false;
}

const RETAIL_TOKEN_MAP = {
  IPHONE: 'iPhone', IPAD: 'iPad', IQOO: 'iQOO', ONEPLUS: 'OnePlus', POCO: 'POCO',
  REDMI: 'Redmi', REALME: 'Realme', GALAXY: 'Galaxy', PIXEL: 'Pixel',
  '5G': '5G', '4G': '4G', LTE: 'LTE', SE: 'SE', FE: 'FE', GT: 'GT', CE: 'CE', XL: 'XL'
};

function formatMarketingName(s) {
  const cleaned = s.replace(/\s+/g, ' ').replace(/\s*\(/g, ' (').trim();
  if (cleaned !== cleaned.toUpperCase()) {
    return cleaned.replace(/\b(Iphone|Ipad|Iqoo|Oneplus|Poco)\b/g, (m) => RETAIL_TOKEN_MAP[m.toUpperCase()] || m);
  }
  return cleaned
    .toLowerCase()
    .split(/\s+/)
    .map((w) => {
      const up = w.toUpperCase();
      if (RETAIL_TOKEN_MAP[up]) return RETAIL_TOKEN_MAP[up];
      if (/^[a-z]\d+x(\+)?$/i.test(w)) return w[0].toUpperCase() + w.slice(1, -1).toUpperCase().replace('X', 'x') + (w.endsWith('+') ? '+' : '');
      if (/^\d+[a-z]+\+?$/i.test(w)) return up;
      if (/^[a-z]\d+[a-z]*\+?$/i.test(w)) return up;
      return w[0] ? w[0].toUpperCase() + w.slice(1) : w;
    })
    .join(' ');
}

function parseTacEntry(rawBrand, rawSpecs) {
  const brand = normalizeBrand(rawBrand);
  const parts = String(rawSpecs || '').split(',').map((p) => p.trim()).filter((p) => p && p.toUpperCase() !== 'N/A');
  let releaseYear = '';
  for (const p of parts) {
    const standalone = p.match(/\b(20[0-2]\d)\b/);
    if (standalone) { releaseYear = standalone[1]; break; }
    const glued = p.match(/[A-Z0-9-](20[1-2]\d)$/i);
    if (glued) { releaseYear = glued[1]; break; }
  }
  let modelCode = '';
  for (const p of parts) {
    const stripped = p.replace(MFG_PREFIX_RE, '').trim();
    const withoutYear = releaseYear && stripped.endsWith(releaseYear) && stripped.length > releaseYear.length + 3
      ? stripped.slice(0, -releaseYear.length).trim()
      : stripped;
    if (!/\s/.test(withoutYear) && /[A-Z]/i.test(withoutYear) && /\d/.test(withoutYear) && withoutYear.length >= 4 && withoutYear.length <= 18) {
      modelCode = withoutYear;
      break;
    }
  }
  const descriptive = parts
    .filter((p) => !isTechnicalModelCode(p))
    .map((p) => p.replace(/(20[1-2]\d)$/, '').trim() || p)
    .filter((p) => p && !/^[\d\s-]+$/.test(p) && p.toUpperCase() !== rawBrand.toUpperCase())
    .filter((p) => {
      const stripped = p.replace(MFG_PREFIX_RE, '').trim();
      return stripped.length > 0 && !isTechnicalModelCode(stripped);
    });

  let picked =
    descriptive.find((c) => c !== c.toUpperCase() && !/^.+\s+(mobile|chongqing|technology)\s+/i.test(c)) ||
    descriptive.find((c) => !/^.+\s+(mobile|chongqing|technology)\s+/i.test(c)) ||
    '';

  const hasMarketingName = Boolean(picked);
  if (picked) {
    picked = formatMarketingName(picked);
    if (brand && picked.toLowerCase().startsWith(brand.toLowerCase() + ' ')) {
      const rest = picked.slice(brand.length).trim();
      if (rest && !/^phone\b/i.test(rest) && !/^\d+[a-z]*\+?$/i.test(rest)) {
        picked = rest;
      }
    }
  } else {
    picked = modelCode;
  }
  return { brand, model: picked, modelCode, releaseYear, hasMarketingName };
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

  const parsed = parseTacEntry(String(entry[0] || ''), String(entry[1] || ''));
  return {
    found: true,
    status: 'found',
    imei,
    tac,
    luhnValid: true,
    brand: parsed.brand,
    model: parsed.model,
    modelCode: parsed.modelCode,
    releaseYear: parsed.releaseYear,
    hasMarketingName: parsed.hasMarketingName,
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
