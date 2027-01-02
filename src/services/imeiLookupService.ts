import { isValidLuhnImei } from '../data/tacCatalog';
import { TacSpec } from '../types/models';

export interface DeviceVariant {
  ram: string;
  storage: string;
  color?: string;
}

export type ImeiVerificationState =
  | 'idle'
  | 'incomplete'
  | 'invalid'
  | 'loading'
  | 'verified'
  | 'not_found'
  | 'error';

export interface ImeiLookupResult {
  state: ImeiVerificationState;
  imei: string;
  tac: string;
  luhnValid: boolean;
  source?: 'backend_api' | 'firestore_tac' | 'global_tac_db';
  sourceLabel?: string;
  brand?: string;
  model?: string;
  modelCode?: string;
  releaseYear?: string;
  rawSpecs?: string;
  ram?: string;
  storage?: string;
  color?: string;
  variant?: string;
  missingFields: string[];
  variants: DeviceVariant[];
  baseBuybackPrice?: number;
  typicalRetailPrice?: number;
  warning?: string;
  message: string;
}

interface BackendLookupPayload {
  found?: boolean;
  status?: string;
  brand?: string;
  model?: string;
  modelCode?: string;
  releaseYear?: string;
  ram?: string;
  storage?: string;
  internalStorage?: string;
  internal_storage?: string;
  rom?: string;
  capacity?: string;
  storageCapacity?: string;
  storage_capacity?: string;
  color?: string;
  colour?: string;
  variant?: string;
  variants?: (DeviceVariant & { rom?: string; internalStorage?: string; internal_storage?: string; capacity?: string; colour?: string })[];
  baseBuybackPrice?: number;
  typicalRetailPrice?: number;
  source?: string;
  error?: string;
}

const VALID_ROM_GB = new Set([32, 64, 128, 256, 512]);
const VALID_ROM_TB = new Set([1, 2]);
const RAM_GB_VALUES = new Set([1, 2, 3, 4, 6, 8, 12, 16, 18, 24]);

export function normalizeStorageCapacity(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/\b(ram|lpddr\w*)\b/i.test(s) && !/\b(rom|storage|ufs|emmc|nvme|internal)\b/i.test(s)) {
    return '';
  }
  const found = new Set<string>();
  const re = /\b(\d{1,4})\s?(TB|GB)\b(?:\s?(ROM|STORAGE|INTERNAL|UFS|EMMC|NVME|RAM|LPDDR\w*))?/gi;
  let m: RegExpExecArray | null;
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
  // Only return when EXACTLY ONE unique ROM capacity is present
  return found.size === 1 ? Array.from(found)[0] : '';
}

function normalizeRamCapacity(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/\b(\d{1,2})\s?GB\b/i);
  if (!m) return '';
  const val = Number(m[1]);
  return RAM_GB_VALUES.has(val) ? `${val} GB` : '';
}

type TacShardMap = Record<string, [string, string]>;

const IMEI_API_URL = (import.meta.env.VITE_IMEI_API_URL as string | undefined)?.trim() || '';
const BACKEND_TIMEOUT_MS = 8000;
const shardCache = new Map<string, Promise<TacShardMap | null>>();
const inflightBackendLookups = new Map<string, Promise<BackendLookupPayload | null>>();

const TAC_MIRROR_BASES = [
  './tac-db',
  'https://mkcommunication-pos.web.app/tac-db',
  'https://letsbdift.github.io/mobicart-web/tac-db'
];

const BRAND_CASING: Record<string, string> = {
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
  CMF: 'CMF',
  MOTOROLA: 'Motorola',
  NOKIA: 'Nokia',
  HONOR: 'Honor',
  HUAWEI: 'Huawei',
  ASUS: 'Asus',
  SONY: 'Sony',
  INFINIX: 'Infinix',
  TECNO: 'Tecno',
  ITEL: 'Itel',
  LAVA: 'Lava',
  MICROMAX: 'Micromax',
  LENOVO: 'Lenovo',
  HTC: 'HTC',
  LG: 'LG',
  ZTE: 'ZTE',
  MEIZU: 'Meizu',
  FAIRPHONE: 'Fairphone',
  SHARP: 'Sharp',
  ALCATEL: 'Alcatel',
  BLACKBERRY: 'BlackBerry',
  SONYERICSSON: 'Sony Ericsson'
};

function normalizeBrand(rawBrand: string): string {
  const clean = rawBrand.trim();
  if (!clean) return '';
  const upper = clean.toUpperCase();
  if (BRAND_CASING[upper]) return BRAND_CASING[upper];
  // Title-case unknown brands sensibly
  return clean
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

const MFG_PREFIX_RE = /^(1\+|samsung|apple|xiaomi|redmi|poco|vivo mobile|vivo|iqoo|oppo|realme chongqing|realme|oneplus|google|nothing technology|nothing|motorola|honor|huawei|lenovo|nokia|asus|sony|infinix|tecno|itel|lava|micromax|zte)\s+/i;

const RETAIL_TOKEN_MAP: Record<string, string> = {
  IPHONE: 'iPhone',
  IPAD: 'iPad',
  IQOO: 'iQOO',
  ONEPLUS: 'OnePlus',
  POCO: 'POCO',
  REDMI: 'Redmi',
  REALME: 'Realme',
  GALAXY: 'Galaxy',
  PIXEL: 'Pixel',
  '5G': '5G',
  '4G': '4G',
  LTE: 'LTE',
  SE: 'SE',
  FE: 'FE',
  GT: 'GT',
  CE: 'CE',
  XL: 'XL'
};

function isLikelyModelCode(token: string): boolean {
  const t = token.trim();
  if (!t || t === 'N/A') return false;
  if (/^\d{4}$/.test(t)) return true; // year
  if (/^(global|china|india|eu|us|na)(\s+model)?$/i.test(t)) return true;
  if (/^international(\s+model)?$/i.test(t)) return true;
  if (/^(intel|qualcomm|qc|sd|snapdragon|mediatek|mtk|dimensity|tensor|exynos|bionic)\b/i.test(t)) return true;
  const withoutYear = t.replace(/(20[1-2]\d)$/, '').trim() || t;
  const bare = withoutYear.replace(MFG_PREFIX_RE, '').trim();
  const check = bare || withoutYear;
  if (!/\s/.test(check) && /\d/.test(check) && /[A-Z]/i.test(check)) {
    // Standard manufacturer codes: SM-S928B, SM-S928B/DS, A3090, CPH2581, V2312, RMX5555
    if (/^[A-Z]{1,4}-?[A-Z0-9]{2,}(\/[A-Z0-9]{1,4})?$/i.test(check)) return true;
    // Xiaomi / Redmi / POCO numeric-prefix model codes: 2311DRK48I, 23028RNCAG, 2502FRA65G
    if (/^\d{4,7}[A-Z0-9]{2,}(\/[A-Z0-9]{1,4})?$/i.test(check)) return true;
  }
  return false;
}

function cleanSpaces(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/\(/g, ' (').replace(/\s+\(/g, ' (').trim();
}

function titleCaseIfAllCaps(s: string): string {
  if (s !== s.toUpperCase()) {
    return s.replace(/\b(Iphone|Ipad|Iqoo|Oneplus|Poco)\b/g, (m) => RETAIL_TOKEN_MAP[m.toUpperCase()] || m);
  }
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w) => {
      const up = w.toUpperCase();
      if (RETAIL_TOKEN_MAP[up]) return RETAIL_TOKEN_MAP[up];
      if (/^[a-z]\d+x(\+)?$/i.test(w)) {
        const suffix = w.endsWith('+') ? '+' : '';
        const core = suffix ? w.slice(0, -1) : w;
        return core[0].toUpperCase() + core.slice(1, -1).toUpperCase() + 'x' + suffix;
      }
      if (/^(pro|max|ultra|plus|mini|lite|fold|flip|note|air|edge|nord|prime|neo|ace)$/i.test(w)) {
        return w[0].toUpperCase() + w.slice(1);
      }
      if (/^\d/.test(w)) return up;
      if (/^[a-z]\d+[a-z]*\+?$/i.test(w)) return up;
      return w[0] ? w[0].toUpperCase() + w.slice(1) : w;
    })
    .join(' ');
}

function parseTacSpecs(rawBrand: string, rawSpecs: string): {
  brand: string;
  model: string;
  modelCode: string;
  releaseYear: string;
  ram: string;
  storage: string;
  color: string;
} {
  const brand = normalizeBrand(rawBrand);
  const specs = (rawSpecs || '').trim();
  const parts = specs
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p && p.toUpperCase() !== 'N/A');

  // Extract 4-digit release year (even if glued onto end of model code like "SM-S94802026" or "V2443A2025")
  let releaseYear = '';
  for (const p of parts) {
    const standalone = p.match(/\b(20[0-2]\d)\b/);
    if (standalone) {
      releaseYear = standalone[1];
      break;
    }
    const glued = p.match(/[A-Z0-9-](20[1-2]\d)$/i);
    if (glued) {
      releaseYear = glued[1];
      break;
    }
  }

  // Extract model code if present (e.g. CPH2739, A2296, SM-S9480, RMX5555, PLQ110, 2502FRA65G)
  let modelCode = '';
  for (const p of parts) {
    const stripped = p.replace(new RegExp(`^(${rawBrand}|Oppo|Apple|Samsung|Xiaomi|Vivo Mobile|Vivo|Realme Chongqing|Realme|Google|NOTHING Technology|NOTHING|HONOR|Lenovo)\\s+`, 'i'), '').trim();
    const withoutYear = releaseYear && stripped.endsWith(releaseYear) && stripped.length > releaseYear.length + 3
      ? stripped.slice(0, -releaseYear.length).trim()
      : stripped;
    if (!/\s/.test(withoutYear) && /[A-Z]/i.test(withoutYear) && /\d/.test(withoutYear) && withoutYear.length >= 4 && withoutYear.length <= 16) {
      modelCode = withoutYear;
      break;
    }
  }

  // Choose the best human-readable marketing name (prefer mixed-case part that isn't a bare model code)
  const brandRegex = new RegExp(`^(${rawBrand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|1\\+|Xiaomi|Oppo|Apple|Samsung|Vivo|Realme|OnePlus|Google|Nothing|Motorola|HONOR|Honor|Huawei|iQOO|IQOO|Poco|POCO|Redmi)\\s+`, 'i');

  const candidateNames = parts
    .filter((p) => !isLikelyModelCode(p))
    .map((p) => {
      // Strip trailing glued year like "V2443A2025" or "XT2025-32019"
      let clean = p.replace(/(20[1-2]\d)$/, '').trim();
      if (!clean) clean = p;
      return clean;
    })
    .filter((p) => p && !/^[\d\s-]+$/.test(p) && p.toUpperCase() !== rawBrand.toUpperCase());

  const descriptive = candidateNames.filter((c) => {
    const stripped = c.replace(brandRegex, '').trim();
    return stripped.length > 0 && !isLikelyModelCode(stripped);
  });

  let picked =
    descriptive.find((c) => c !== c.toUpperCase() && !/^.+\s+(mobile|chongqing|technology)\s+/i.test(c)) ||
    descriptive.find((c) => !/^.+\s+(mobile|chongqing|technology)\s+/i.test(c)) ||
    modelCode ||
    candidateNames[0] ||
    '';

  // Clean brand prefix from model name when redundant (keeps "iPhone", "POCO", "Redmi", "OnePlus 12", "Nothing Phone (2a)")
  if (picked) {
    picked = cleanSpaces(titleCaseIfAllCaps(picked));
    if (brand && picked.toLowerCase().startsWith(brand.toLowerCase() + ' ')) {
      const rest = picked.slice(brand.length).trim();
      if (rest && !/^phone\b/i.test(rest) && !/^\d+[a-z]*\+?$/i.test(rest)) {
        picked = rest;
      }
    }
    if (brand.toLowerCase() === 'nothing' && !/^nothing/i.test(picked) && /^phone\b/i.test(picked)) {
      picked = `Nothing ${picked}`;
    }
    if (brand.toLowerCase() === 'oneplus' && /^ace\b/i.test(picked)) {
      picked = `OnePlus ${picked}`;
    }
    if (brand.toLowerCase() === 'iqoo' && /^\d/.test(picked)) {
      picked = `iQOO ${picked}`;
    }
  }

  // Only extract RAM / Storage / Color if explicitly & UNAMBIGUOUSLY written in specs (NEVER guess!)
  const ramMatch = specs.match(/\b(\d{1,2})\s?GB\s?RAM\b/i);
  const ram = ramMatch ? normalizeRamCapacity(`${ramMatch[1]} GB`) : '';

  const storage = normalizeStorageCapacity(specs);

  return {
    brand,
    model: picked,
    modelCode,
    releaseYear,
    ram,
    storage,
    color: ''
  };
}

function getMissingFields(r: { brand?: string; model?: string; ram?: string; storage?: string; color?: string }): string[] {
  const missing: string[] = [];
  if (!r.brand) missing.push('Brand');
  if (!r.model) missing.push('Model Name');
  if (!r.ram) missing.push('RAM');
  if (!r.storage) missing.push('Storage');
  if (!r.color) missing.push('Colour');
  return missing;
}

async function fetchTacShard(prefix3: string): Promise<TacShardMap | null> {
  if (!/^\d{3}$/.test(prefix3)) return null;
  if (!shardCache.has(prefix3)) {
    const req = (async (): Promise<TacShardMap | null> => {
      for (const base of TAC_MIRROR_BASES) {
        try {
          const res = await fetch(`${base}/${prefix3}.json`, { cache: 'force-cache' });
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.includes('json')) {
            return (await res.json()) as TacShardMap;
          }
        } catch {
          // try next mirror
        }
      }
      return null;
    })();
    shardCache.set(prefix3, req);
  }
  return shardCache.get(prefix3) || null;
}

async function fetchBackendWithTimeoutAndRetry(
  url: string,
  digits: string,
  outerSignal?: AbortSignal
): Promise<{ ok: boolean; status: number; data?: BackendLookupPayload; errorMsg?: string }> {
  const dedupeKey = digits;
  const run = async (): Promise<BackendLookupPayload | null> => {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= 1; attempt++) {
      const timeoutCtrl = new AbortController();
      const timer = window.setTimeout(() => timeoutCtrl.abort(), BACKEND_TIMEOUT_MS);
      const onOuterAbort = () => timeoutCtrl.abort();
      outerSignal?.addEventListener('abort', onOuterAbort, { once: true });
      try {
        const resp = await fetch(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: timeoutCtrl.signal
        });
        window.clearTimeout(timer);
        outerSignal?.removeEventListener('abort', onOuterAbort);
        if (resp.status >= 500 && attempt < 1) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        if (!resp.ok) {
          return { found: false, error: `HTTP ${resp.status}` };
        }
        const contentType = (resp.headers.get('content-type') || '').toLowerCase();
        if (!contentType.includes('json')) {
          return { found: false, error: 'HTTP 502 Invalid non-JSON response' };
        }
        return (await resp.json()) as BackendLookupPayload;
      } catch (err) {
        window.clearTimeout(timer);
        outerSignal?.removeEventListener('abort', onOuterAbort);
        if (outerSignal?.aborted) throw err;
        lastErr = err;
        if (attempt < 1) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }
    }
    throw lastErr;
  };

  let pending = inflightBackendLookups.get(dedupeKey);
  if (!pending) {
    pending = run().finally(() => inflightBackendLookups.delete(dedupeKey));
    inflightBackendLookups.set(dedupeKey, pending);
  }

  try {
    const data = await pending;
    if (!data) return { ok: false, status: 0, errorMsg: 'Empty response' };
    if (!data.found && data.error && /^HTTP \d+/.test(data.error)) {
      const status = Number(data.error.replace(/\D/g, '')) || 500;
      return { ok: false, status, data, errorMsg: data.error };
    }
    return { ok: true, status: 200, data };
  } catch (err) {
    if (outerSignal?.aborted) throw err;
    return {
      ok: false,
      status: 0,
      errorMsg: (err as Error)?.name === 'AbortError' ? 'Request timed out' : 'API connection failed.'
    };
  }
}

function buildVerifiedMessage(
  brand: string,
  model: string,
  modelCode: string,
  releaseYear: string,
  sourceLabel: string,
  missingFields: string[]
): string {
  const meta = [modelCode ? `Model No: ${modelCode}` : '', releaseYear].filter(Boolean).join(' · ');
  const name = [brand, model].filter(Boolean).join(' ').trim();
  const base = `${name}${meta ? ` (${meta})` : ''} • ${sourceLabel}`;
  const isCodeOnly = Boolean(modelCode && model && model.replace(/\s+/g, '').toUpperCase().includes(modelCode.toUpperCase()) && model.length <= modelCode.length + brand.length + 3);
  if (isCodeOnly) {
    return `${base} — Technical model code only; verify marketing name manually.`;
  }
  if (missingFields.length > 0) {
    return `${base} — Select ${missingFields.join(', ')} manually.`;
  }
  return base;
}

/**
 * Real worldwide IMEI verification pipeline:
 * 1. Validates 15-digit length and Luhn checksum.
 * 2. Queries the secure multi-provider backend proxy (`VITE_IMEI_API_URL`) if configured
 *    (API keys stay server-side; backend can chain primary + fallback device APIs).
 * 3. Queries Firestore `tac_catalog` for exact 8-digit TAC entries added by Super Admin.
 * 4. Queries the real 270,644-entry worldwide open TAC database (`./tac-db/<prefix3>.json`,
 *    MIT-licensed MoazEb/tac-database, updated Dec 2026) lazily on demand.
 * 5. Never uses hardcoded fake device results or fuzzy guesses.
 */
export async function verifyAndLookupImei(
  rawImei: string,
  remoteTacSpecs: TacSpec[] = [],
  signal?: AbortSignal
): Promise<ImeiLookupResult> {
  const digits = rawImei.replace(/\D/g, '').slice(0, 15);
  const tac = digits.slice(0, 8);

  if (!digits) {
    return { state: 'idle', imei: '', tac: '', luhnValid: false, missingFields: [], variants: [], message: '' };
  }

  if (digits.length < 15) {
    return {
      state: 'incomplete',
      imei: digits,
      tac,
      luhnValid: false,
      missingFields: [],
      variants: [],
      message: `Checking IMEI... (${digits.length}/15 digits)`
    };
  }

  if (!isValidLuhnImei(digits)) {
    return {
      state: 'invalid',
      imei: digits,
      tac,
      luhnValid: false,
      missingFields: [],
      variants: [],
      message: 'INVALID IMEI — Luhn checksum failed. Please check or re-scan the 15-digit IMEI.'
    };
  }

  // 1) Secure backend multi-provider API proxy (if configured)
  let backendWarning = '';
  let backendFailed = false;
  if (IMEI_API_URL) {
    const separator = IMEI_API_URL.includes('?') ? '&' : '?';
    const url = `${IMEI_API_URL}${separator}imei=${encodeURIComponent(digits)}`;
    const backend = await fetchBackendWithTimeoutAndRetry(url, digits, signal);
    if (backend.ok && backend.data?.found && (backend.data.brand || backend.data.model)) {
      const data = backend.data;
      const brand = data.brand ? normalizeBrand(data.brand) : '';
      const model = data.model || '';
      const variants: DeviceVariant[] = Array.isArray(data.variants)
        ? data.variants
            .filter((v) => v && (v.ram || v.storage || v.rom || v.internalStorage || v.internal_storage || v.capacity || v.color || v.colour))
            .map((v) => ({
              ram: normalizeRamCapacity(v.ram) || String(v.ram || '').trim(),
              storage: normalizeStorageCapacity(
                v.storage || v.internalStorage || v.internal_storage || v.rom || v.capacity || ''
              ),
              color: String(v.color || v.colour || '').trim()
            }))
            .filter((v) => v.ram || v.storage || v.color)
        : [];
      // Map RAM and ROM independently — NEVER auto-select variants[0] when ambiguous!
      const ram = normalizeRamCapacity(data.ram);
      const explicitStorage = normalizeStorageCapacity(
        data.internalStorage ||
          data.internal_storage ||
          data.storageCapacity ||
          data.storage_capacity ||
          data.storage ||
          data.rom ||
          data.capacity ||
          ''
      );
      const distinctStorages = Array.from(new Set(variants.map((v) => v.storage).filter(Boolean)));
      const storage = explicitStorage || (distinctStorages.length === 1 ? distinctStorages[0] : '');
      const color = String(data.color || data.colour || '').trim();
      const variant = (data.variant || [ram, storage, color].filter(Boolean).join(' / ')).trim();
      const missingFields = getMissingFields({ brand, model, ram, storage, color });
      const sourceLabel = data.source || 'Live IMEI API';

      return {
        state: 'verified',
        imei: digits,
        tac,
        luhnValid: true,
        source: 'backend_api',
        sourceLabel,
        brand,
        model,
        modelCode: data.modelCode || '',
        releaseYear: data.releaseYear || '',
        ram,
        storage,
        color,
        variant,
        missingFields,
        variants,
        baseBuybackPrice: data.baseBuybackPrice,
        typicalRetailPrice: data.typicalRetailPrice,
        message: `Device details found. ${buildVerifiedMessage(brand, model, data.modelCode || '', data.releaseYear || '', sourceLabel, missingFields)}`
      };
    }
    if (!backend.ok || backend.data?.status === 'api_error') {
      backendFailed = true;
      backendWarning =
        backend.status === 401 || backend.status === 403
          ? 'API connection failed. Authentication error on IMEI lookup backend — using TAC fallback.'
          : backend.errorMsg === 'Request timed out'
            ? 'API connection failed. Backend lookup timed out — using TAC fallback.'
            : 'API connection failed. Switched to global TAC database.';
    }
  }

  // 2) Live Firestore `tac_catalog` exact 8-digit match (Super Admin maintained)
  const remoteMatches = remoteTacSpecs.filter((s) => (s.tac || '').replace(/\D/g, '') === tac);
  if (remoteMatches.length > 0) {
    const primary = remoteMatches[0];
    const variants: DeviceVariant[] = remoteMatches.map((m) => ({
      ram: normalizeRamCapacity(m.ram) || m.ram,
      storage: normalizeStorageCapacity(m.storage),
      color: m.color
    }));
    const distinctStorages = Array.from(new Set(variants.map((v) => v.storage).filter(Boolean)));
    const distinctRams = Array.from(new Set(variants.map((v) => v.ram).filter(Boolean)));
    const distinctColors = Array.from(new Set(variants.map((v) => v.color).filter(Boolean)));
    // Only auto-populate storage/RAM/color if unambiguous (single distinct variant) — never blindly pick index 0
    const resolvedRam = distinctRams.length === 1 ? distinctRams[0] : '';
    const resolvedStorage = distinctStorages.length === 1 ? distinctStorages[0] : '';
    const resolvedColor = distinctColors.length === 1 ? distinctColors[0] : '';
    const missingFields = getMissingFields({
      brand: primary.brand,
      model: primary.model,
      ram: resolvedRam,
      storage: resolvedStorage,
      color: resolvedColor
    });
    return {
      state: 'verified',
      imei: digits,
      tac,
      luhnValid: true,
      source: 'firestore_tac',
      sourceLabel: 'Store TAC Catalog',
      brand: primary.brand,
      model: primary.model,
      ram: resolvedRam,
      storage: resolvedStorage,
      color: resolvedColor,
      missingFields,
      variants,
      baseBuybackPrice: distinctStorages.length <= 1 ? primary.baseBuybackPrice : undefined,
      typicalRetailPrice: distinctStorages.length <= 1 ? primary.typicalRetailPrice : undefined,
      warning: backendWarning || undefined,
      message: `Device details found. ${buildVerifiedMessage(primary.brand, primary.model, '', '', 'Store TAC Catalog', missingFields)}`
    };
  }

  // 3) Real 270,644-entry worldwide TAC database (sharded prefix JSON, lazy-loaded)
  const shard = await fetchTacShard(tac.slice(0, 3));
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const entry = shard?.[tac.slice(3)];
  if (entry) {
    const [rawBrand, rawSpecs] = entry;
    const parsed = parseTacSpecs(rawBrand, rawSpecs);
    const missingFields = getMissingFields(parsed);
    const sourceLabel = 'Global TAC DB';

    return {
      state: 'verified',
      imei: digits,
      tac,
      luhnValid: true,
      source: 'global_tac_db',
      sourceLabel,
      brand: parsed.brand,
      model: parsed.model,
      modelCode: parsed.modelCode,
      releaseYear: parsed.releaseYear,
      rawSpecs,
      ram: parsed.ram,
      storage: parsed.storage,
      color: parsed.color,
      missingFields,
      variants: [],
      warning: backendWarning || undefined,
      message: `Device details found. ${buildVerifiedMessage(
        parsed.brand,
        parsed.model,
        parsed.modelCode,
        parsed.releaseYear,
        sourceLabel,
        missingFields
      )}`
    };
  }

  // 4) Not found in any real database — never fabricate device info
  return {
    state: backendFailed ? 'error' : 'not_found',
    imei: digits,
    tac,
    luhnValid: true,
    missingFields: ['Brand', 'Model Name', 'RAM', 'Storage', 'Colour'],
    variants: [],
    warning: backendWarning || undefined,
    message: backendFailed
      ? 'API connection failed. Manual entry required.'
      : `Device not found. TAC ${tac} not in database — Manual entry required.`
  };
}
