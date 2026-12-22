import { lookupAllTacSpecs, isValidLuhnImei } from '../data/tacCatalog';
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
  source?: 'backend_api' | 'firestore_tac' | 'builtin_tac';
  brand?: string;
  model?: string;
  ram?: string;
  storage?: string;
  color?: string;
  variants: DeviceVariant[];
  baseBuybackPrice?: number;
  typicalRetailPrice?: number;
  message: string;
}

interface BackendLookupPayload {
  found?: boolean;
  brand?: string;
  model?: string;
  ram?: string;
  storage?: string;
  color?: string;
  variants?: DeviceVariant[];
  baseBuybackPrice?: number;
  typicalRetailPrice?: number;
  source?: string;
  error?: string;
}

const IMEI_API_URL = (import.meta.env.VITE_IMEI_API_URL as string | undefined)?.trim() || '';

export function isBackendImeiApiConfigured(): boolean {
  return Boolean(IMEI_API_URL);
}

/**
 * Universal IMEI verification pipeline:
 * 1. Validates 15-digit length and Luhn checksum locally.
 * 2. Calls the configured secure backend proxy (VITE_IMEI_API_URL) if set
 *    so third-party IMEI API keys are never exposed in client code.
 * 3. Falls back to exact 8-digit TAC matches from Firestore `tac_catalog`
 *    and the verified built-in TAC catalog (never fuzzy/fake guesses).
 */
export async function verifyAndLookupImei(
  rawImei: string,
  remoteTacSpecs: TacSpec[] = [],
  signal?: AbortSignal
): Promise<ImeiLookupResult> {
  const digits = rawImei.replace(/\D/g, '').slice(0, 15);
  const tac = digits.slice(0, 8);

  if (!digits) {
    return {
      state: 'idle',
      imei: '',
      tac: '',
      luhnValid: false,
      variants: [],
      message: ''
    };
  }

  if (digits.length < 15) {
    return {
      state: 'incomplete',
      imei: digits,
      tac,
      luhnValid: false,
      variants: [],
      message: `Enter 15 digits (${digits.length}/15)`
    };
  }

  if (!isValidLuhnImei(digits)) {
    return {
      state: 'invalid',
      imei: digits,
      tac,
      luhnValid: false,
      variants: [],
      message: 'INVALID IMEI — Luhn checksum failed. Please re-check or re-scan the 15-digit IMEI.'
    };
  }

  // 1) Try secure backend API proxy first (API keys stay server-side)
  let apiErrorMessage = '';
  if (IMEI_API_URL) {
    try {
      const separator = IMEI_API_URL.includes('?') ? '&' : '?';
      const resp = await fetch(`${IMEI_API_URL}${separator}imei=${encodeURIComponent(digits)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal
      });

      if (resp.ok) {
        const data = (await resp.json()) as BackendLookupPayload;
        if (data.found && data.brand && data.model) {
          const variants = Array.isArray(data.variants)
            ? data.variants.filter((v) => v && (v.ram || v.storage || v.color))
            : [];
          return {
            state: 'verified',
            imei: digits,
            tac,
            luhnValid: true,
            source: 'backend_api',
            brand: data.brand,
            model: data.model,
            ram: data.ram || variants[0]?.ram || '',
            storage: data.storage || variants[0]?.storage || '',
            color: data.color || variants[0]?.color || '',
            variants,
            baseBuybackPrice: data.baseBuybackPrice,
            typicalRetailPrice: data.typicalRetailPrice,
            message: `VALID IMEI — Verified ${data.brand} ${data.model}${data.source ? ` (${data.source})` : ''}.`
          };
        }
      } else {
        apiErrorMessage = `IMEI lookup service returned HTTP ${resp.status}.`;
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        throw err;
      }
      apiErrorMessage = 'Unable to reach IMEI lookup API.';
    }
  }

  // 2) Exact 8-digit TAC lookup from Firestore `tac_catalog` & verified built-in catalog
  const remoteTacSet = new Set(
    remoteTacSpecs.map((s) => (s.tac || '').replace(/\D/g, '')).filter((t) => t.length === 8)
  );
  const matches = lookupAllTacSpecs(digits, remoteTacSpecs);

  if (matches.length > 0) {
    const primary = matches[0];
    const isRemote = remoteTacSet.has(tac);
    const variants: DeviceVariant[] = matches.map((m) => ({
      ram: m.ram,
      storage: m.storage,
      color: m.color
    }));

    return {
      state: 'verified',
      imei: digits,
      tac,
      luhnValid: true,
      source: isRemote ? 'firestore_tac' : 'builtin_tac',
      brand: primary.brand,
      model: primary.model,
      ram: primary.ram,
      storage: primary.storage,
      color: primary.color,
      variants,
      baseBuybackPrice: primary.baseBuybackPrice,
      typicalRetailPrice: primary.typicalRetailPrice,
      message: `VALID IMEI — Matched ${primary.brand} ${primary.model} (TAC ${tac} via ${
        isRemote ? 'Firestore TAC DB' : 'Built-in TAC DB'
      }).`
    };
  }

  // 3) No exact match — never fabricate device specs
  return {
    state: 'not_found',
    imei: digits,
    tac,
    luhnValid: true,
    variants: [],
    message: apiErrorMessage
      ? `VALID IMEI — ${apiErrorMessage} Device not found in local TAC DB (TAC ${tac}). Please fill specifications manually.`
      : IMEI_API_URL
        ? `VALID IMEI — Device details not found for TAC ${tac}. Please enter specifications manually.`
        : `VALID IMEI — Device not found in local TAC DB (TAC ${tac}). Configure VITE_IMEI_API_URL (backend proxy) for worldwide live lookup, or fill specs manually.`
  };
}
