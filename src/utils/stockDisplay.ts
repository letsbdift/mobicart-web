import { PhoneDevice } from '../types/models';

const BRAND_CANONICAL: Record<string, string> = {
  APPLE: 'Apple',
  SAMSUNG: 'Samsung',
  OPPO: 'Oppo',
  VIVO: 'Vivo',
  XIAOMI: 'Xiaomi',
  REDMI: 'Redmi',
  POCO: 'POCO',
  ONEPLUS: 'OnePlus',
  '1+': 'OnePlus',
  REALME: 'Realme',
  MOTOROLA: 'Motorola',
  MOTO: 'Motorola',
  GOOGLE: 'Google',
  NOTHING: 'Nothing',
  IQOO: 'iQOO',
  HONOR: 'Honor',
  HUAWEI: 'Huawei',
  NOKIA: 'Nokia',
  ASUS: 'Asus',
  SONY: 'Sony',
  INFINIX: 'Infinix',
  TECNO: 'Tecno',
  ITEL: 'Itel',
  LAVA: 'Lava',
  MICROMAX: 'Micromax',
  CMF: 'CMF',
  HTC: 'HTC',
  LG: 'LG',
  ZTE: 'ZTE',
  LENOVO: 'Lenovo',
  MEIZU: 'Meizu'
};

export function normalizeBrandCase(raw?: string): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  const upper = clean.toUpperCase();
  if (BRAND_CANONICAL[upper]) return BRAND_CANONICAL[upper];
  return clean
    .toLowerCase()
    .split(/\s+/)
    .map((word) => (word.length <= 2 ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1)))
    .join(' ');
}

export function formatMemorySize(raw?: string): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  if (/^\d+\s?(gb|tb|mb)$/i.test(clean)) {
    const m = clean.match(/^(\d+)\s?(gb|tb|mb)$/i)!;
    return `${m[1]} ${m[2].toUpperCase()}`;
  }
  if (/^\d+$/.test(clean)) {
    const n = Number(clean);
    return n <= 2 ? `${n} TB` : `${n} GB`;
  }
  return clean;
}

function cleanSpecToken(raw?: string): string {
  const clean = (raw || '').trim();
  if (!clean || /^(-|—|–|n\/a|na|none|null|undefined)$/i.test(clean)) return '';
  return clean;
}

export function formatConfiguration(ram?: string, storage?: string, color?: string): string {
  const parts = [
    formatMemorySize(cleanSpecToken(ram)),
    formatMemorySize(cleanSpecToken(storage)),
    cleanSpecToken(color)
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : '—';
}

/**
 * Keeps only the clean model name in DEVICE column:
 * strips duplicate leading brand name and trailing spec tokens like "8/256", "8GB/128GB", "(12/256)".
 */
export function formatCleanModelName(brand?: string, model?: string): string {
  let out = (model || '').trim();
  const cleanBrand = normalizeBrandCase(brand);
  if (!out) return cleanBrand || '—';

  if (cleanBrand && out.toLowerCase().startsWith(cleanBrand.toLowerCase() + ' ')) {
    const stripped = out.slice(cleanBrand.length).trim();
    if (stripped) out = stripped;
  }

  // Strip duplicate trailing spec tokens like "(8 GB/128 GB)", "8/256", "8GB / 128GB", "128GB"
  out = out
    .replace(/\s*\(\s*\d{1,2}\s*(?:GB)?\s*\/\s*\d{2,4}\s*(?:GB|TB)?\s*\)\s*$/i, '')
    .replace(/\s+\d{1,2}\s*(?:GB)?\s*\/\s*\d{2,4}\s*(?:GB|TB)?\s*$/i, '')
    .replace(/\s+\d{2,4}\s*(?:GB|TB)\s*$/i, '')
    .trim();

  return out || (model || '').trim() || '—';
}

const KNOWN_BRAND_PREFIXES = new Set(Object.values(BRAND_CANONICAL).map((b) => b.toLowerCase()));

/**
 * Produces a single standardized "Brand Model" label without duplicate or mixed brand prefixes
 * (e.g. brand="iQOO", model="Samsung Smartphone" -> "Samsung Smartphone";
 *       brand="OPPO", model="Reno 14 Pro 5G" -> "Oppo Reno 14 Pro 5G").
 */
export function formatBrandModelLabel(brand?: string, model?: string): string {
  const cleanBrand = normalizeBrandCase(brand);
  const cleanModel = formatCleanModelName(cleanBrand, model);
  if (!cleanModel || cleanModel === '—') return cleanBrand || '—';
  if (!cleanBrand) return cleanModel;

  const firstWord = cleanModel.split(/\s+/)[0]?.toLowerCase() || '';
  if (firstWord && firstWord !== cleanBrand.toLowerCase() && KNOWN_BRAND_PREFIXES.has(firstWord)) {
    return cleanModel;
  }
  return `${cleanBrand} ${cleanModel}`;
}

export function formatReadableLocation(branchId?: string, resolvedLabel?: string, defaultLocation?: string): string {
  const candidate = (resolvedLabel || '').trim();
  const slug = (branchId || '').trim();
  const rawDefault = (defaultLocation || '').trim();

  // If context returned a real human label (not the raw slug), prefer it
  if (candidate && candidate !== slug && !/^branch[-_]/i.test(candidate)) {
    return candidate;
  }
  if (rawDefault && rawDefault !== slug && !/^branch[-_]/i.test(rawDefault)) {
    return rawDefault;
  }

  const base = slug || candidate || rawDefault;
  if (!base) return '—';

  if (/^branch[-_]/i.test(base)) {
    const namePart = base
      .replace(/^branch[-_]/i, '')
      .split(/[-_]+/)
      .filter(Boolean)
      .map((w) => (w.length <= 3 && /^(nmk|mk|hsr|bng|blr)$/i.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()))
      .join(' ');
    return namePart ? `${namePart} Branch` : 'Main Branch';
  }
  return base;
}

export function splitMaskedImei(imei?: string): { prefix: string; mask: string; tail: string } | null {
  const clean = (imei || '').replace(/\s+/g, '').trim();
  if (!clean) return null;
  if (clean.length <= 5) {
    return { prefix: '', mask: '', tail: clean };
  }
  if (clean.length <= 9) {
    const tail = clean.slice(-5);
    return { prefix: '', mask: '•'.repeat(Math.max(2, clean.length - 5)), tail };
  }
  const tail = clean.slice(-5);
  const prefix = clean.slice(0, 4);
  const maskLen = Math.max(4, clean.length - 9);
  return { prefix, mask: '•'.repeat(maskLen), tail };
}

export function computeDevicePnl(dev: PhoneDevice): {
  value: number | null;
  isRealized: boolean;
} {
  const buy = Number(dev.buyPrice ?? dev.BuyingPrice ?? 0) || 0;
  const repair = Number(dev.repairCost ?? 0) || 0;
  const cost = buy + repair;

  if (dev.status === 'Sold') {
    const sold = Number(dev.soldPrice ?? 0) || 0;
    const disc = Number(dev.discount ?? 0) || 0;
    if (buy <= 0 || sold <= 0) return { value: null, isRealized: true };
    return { value: sold - disc - cost, isRealized: true };
  }

  const sell = Number(dev.targetSellPrice ?? dev.SellingPrice ?? 0) || 0;
  if (buy <= 0 || sell <= 0) return { value: null, isRealized: false };
  return { value: sell - cost, isRealized: false };
}

export function formatSignedCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const formatted = Math.abs(safe).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  if (safe > 0) return `+₹${formatted}`;
  if (safe < 0) return `-₹${formatted}`;
  return '₹0';
}
