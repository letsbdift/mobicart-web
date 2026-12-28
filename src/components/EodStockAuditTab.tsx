import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  History,
  Lock,
  Play,
  Printer,
  QrCode,
  RotateCcw,
  ScanBarcode,
  Search,
  ShieldAlert,
  Trash2,
  Volume2,
  VolumeX,
  X,
  XCircle
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { Branch, DeviceStatus, PhoneDevice, StockAuditRecord } from '../types/models';
import { isValidLuhnImei } from '../data/tacCatalog';
import { formatCurrency } from '../services/gstAndMath';
import {
  formatBrandModelLabel,
  formatConfiguration,
  formatReadableLocation,
  splitMaskedImei
} from '../utils/stockDisplay';
import { BarcodeScannerModal } from './BarcodeWidgets';

type AuditViewTab = 'missing' | 'scanned' | 'unexpected' | 'all';
type ScanTone = 'matched' | 'duplicate' | 'unexpected';

interface AuditExpectedDevice {
  id: string;
  imei: string;
  imei2?: string;
  brand: string;
  model: string;
  ram: string;
  storage: string;
  color: string;
  grade: string;
  branchId: string;
  branchName: string;
  buyPrice: number;
  sellPrice: number;
}

interface ScannedEntry {
  imei: string;
  rawInput: string;
  deviceId: string;
  scannedAt: number;
}

interface UnexpectedEntry {
  id: string;
  rawInput: string;
  imei: string;
  luhnValid: boolean;
  reason: string;
  detail?: string;
  scannedAt: number;
}

interface EodAuditSession {
  sessionId: string;
  branchId: string;
  branchLabel: string;
  status: 'active' | 'completed';
  startedAt: number;
  completedAt?: number;
  startedBy: string;
  startedByUserId: string;
  expectedDevices: AuditExpectedDevice[];
  scanned: Record<string, ScannedEntry>; // keyed by expected device id
  unexpected: UnexpectedEntry[];
  duplicateAttempts: number;
  notes?: string;
}

interface CompletedAuditLocalSnapshot {
  id: string;
  branchId: string;
  branchLabel: string;
  startedAt: number;
  completedAt: number;
  auditedBy: string;
  auditedByUserId: string;
  totalExpected: number;
  matchedCount: number;
  missingCount: number;
  unexpectedCount: number;
  duplicateAttempts: number;
  missingDevices: AuditExpectedDevice[];
  unexpected: UnexpectedEntry[];
  scannedImeis: string[];
  savedToFirestore: boolean;
}

interface LastScanBanner {
  tone: ScanTone;
  title: string;
  subtitle: string;
  timestamp: number;
}

const HISTORY_STORAGE_KEY = 'mobicart_eod_audit_history_v1';

function getActiveStorageKey(userId: string): string {
  return `mobicart_eod_audit_active_v1_${userId || 'anon'}`;
}

/** Sanitize handheld USB/Bluetooth scanner output (whitespace, control chars, prefixes). */
function sanitizeScannedImei(raw: string): { sanitized: string; digits: string; is15Digits: boolean; luhnValid: boolean } {
  const cleaned = String(raw ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g, '')
    .trim();
  const digits = cleaned.replace(/\D/g, '');
  // Extract a clean 15-digit IMEI if the barcode scanner attached a prefix/label
  const candidate = digits.length >= 15 ? digits.slice(0, 15) : digits;
  const is15Digits = /^\d{15}$/.test(candidate);
  return {
    sanitized: cleaned,
    digits: is15Digits ? candidate : digits || cleaned,
    is15Digits,
    luhnValid: is15Digits ? isValidLuhnImei(candidate) : false
  };
}

/** Lightweight synthesized Web Audio feedback (zero external audio files). */
function playScanTone(tone: ScanTone, muted: boolean) {
  if (muted || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const beep = (freq: number, startSec: number, durSec: number, type: OscillatorType, gainVal = 0.14) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startSec);
      gain.gain.setValueAtTime(gainVal, ctx.currentTime + startSec);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startSec + durSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startSec);
      osc.stop(ctx.currentTime + startSec + durSec);
    };
    if (tone === 'matched') {
      beep(920, 0, 0.085, 'sine', 0.14);
    } else if (tone === 'duplicate') {
      beep(470, 0, 0.075, 'triangle', 0.16);
      beep(470, 0.11, 0.085, 'triangle', 0.16);
    } else {
      beep(210, 0, 0.24, 'sawtooth', 0.13);
    }
    setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 550);
  } catch {
    // ignore audio playback restrictions
  }
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeCsv(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function formatTimeShort(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function normalizeToken(val?: string): string {
  return String(val ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isInStockForAudit(d: PhoneDevice): boolean {
  const s = normalizeToken(d.status);
  const raw = normalizeToken(d.Status);
  if (s === normalizeToken(DeviceStatus.SOLD) || raw === 'sold') return false;
  if (s === normalizeToken(DeviceStatus.IN_TRANSIT) || raw === 'in transit') return false;
  if (s === normalizeToken(DeviceStatus.IN_REPAIR) || raw === 'under repair' || raw === 'in repair') return false;
  return (
    d.status === DeviceStatus.IN_STOCK ||
    s === 'in stock' ||
    s === 'ready to sell' ||
    s === 'ready to sale' ||
    raw === 'ready to sell' ||
    raw === 'ready to sale' ||
    raw === 'in stock'
  );
}

/** Matches a device against a branch ID tolerating id, code, name, or DefaultLocation aliases. */
function matchesBranch(d: PhoneDevice, targetBranchId: string, branches: Branch[]): boolean {
  const target = normalizeToken(targetBranchId);
  if (!target || target === 'all') return true;

  const branchObj = branches.find(
    (b) =>
      normalizeToken(b.id) === target ||
      normalizeToken(b.code) === target ||
      normalizeToken(b.name) === target
  );

  const branchKeys = new Set<string>([target]);
  if (branchObj) {
    if (branchObj.id) branchKeys.add(normalizeToken(branchObj.id));
    if (branchObj.code) branchKeys.add(normalizeToken(branchObj.code));
    if (branchObj.name) branchKeys.add(normalizeToken(branchObj.name));
    branchKeys.add(normalizeToken(formatReadableLocation(branchObj.id, branchObj.name)));
  }

  const devBranchId = normalizeToken(d.branchId);
  const devDefaultLoc = normalizeToken(d.DefaultLocation);

  if (devBranchId && branchKeys.has(devBranchId)) return true;
  if (devDefaultLoc && branchKeys.has(devDefaultLoc)) return true;

  // Also check if device slug matches branch short code (e.g. "branch-mk" vs "mk")
  const devSlug = devBranchId.replace(/^branch[-_]/, '');
  if (devSlug && branchKeys.has(devSlug)) return true;

  return false;
}

function toExpectedSnapshot(d: PhoneDevice, resolveBranch: (id: string) => string): AuditExpectedDevice {
  return {
    id: d.id,
    imei: (d.imei || '').trim(),
    imei2: (d.imei2 || d.IMEI2 || '').trim() || undefined,
    brand: d.brand || '',
    model: d.model || '',
    ram: d.ram || '',
    storage: d.storage || '',
    color: d.color || '',
    grade: d.grade || '',
    branchId: d.branchId || '',
    branchName: resolveBranch(d.branchId || ''),
    buyPrice: Number(d.buyPrice || d.BuyingPrice || 0),
    sellPrice: Number(d.targetSellPrice || 0)
  };
}

export const EodStockAuditTab: React.FC = () => {
  const {
    devices,
    rawDevicesForAdmin,
    branches,
    selectedBranchId,
    currentUser,
    activeRole,
    isAdmin,
    stockAudits,
    branchName,
    saveStockAuditReport,
    logAudit,
    showToast
  } = useMobiCart();

  const userId = currentUser?.id || 'local-user';
  const activeKey = useMemo(() => getActiveStorageKey(userId), [userId]);
  const canSwitchBranch =
    isAdmin ||
    activeRole?.branchRestriction === 'ALL_BRANCHES' ||
    !currentUser?.branchId ||
    currentUser.branchId === 'ALL';

  const allDbDevices = useMemo(
    () => (isAdmin && rawDevicesForAdmin.length ? rawDevicesForAdmin : devices),
    [isAdmin, rawDevicesForAdmin, devices]
  );

  const defaultBranch = useMemo(() => {
    if (selectedBranchId && selectedBranchId !== 'ALL') return selectedBranchId;
    if (!canSwitchBranch && currentUser?.branchId && currentUser.branchId !== 'ALL') return currentUser.branchId;
    return branches[0]?.id || 'ALL';
  }, [selectedBranchId, canSwitchBranch, currentUser?.branchId, branches]);

  const [auditBranchId, setAuditBranchId] = useState<string>(defaultBranch);
  useEffect(() => {
    if (!canSwitchBranch && currentUser?.branchId && currentUser.branchId !== 'ALL') {
      setAuditBranchId(currentUser.branchId);
      return;
    }
    if (selectedBranchId && selectedBranchId !== 'ALL') {
      setAuditBranchId(selectedBranchId);
    } else if (auditBranchId === 'ALL' && defaultBranch !== 'ALL') {
      setAuditBranchId(defaultBranch);
    }
  }, [selectedBranchId, defaultBranch, canSwitchBranch, currentUser?.branchId, auditBranchId]);

  const [session, setSession] = useState<EodAuditSession | null>(() => {
    try {
      const raw = window.localStorage.getItem(activeKey);
      return raw ? (JSON.parse(raw) as EodAuditSession) : null;
    } catch {
      return null;
    }
  });

  const [history, setHistory] = useState<CompletedAuditLocalSnapshot[]>(() => {
    try {
      const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CompletedAuditLocalSnapshot[]) : [];
    } catch {
      return [];
    }
  });

  const [viewTab, setViewTab] = useState<AuditViewTab>('missing');
  const [scanValue, setScanValue] = useState('');
  const [tableSearch, setTableSearch] = useState('');
  const [focusLock, setFocusLock] = useState(true);
  const [autoSubmit15, setAutoSubmit15] = useState(true);
  const [soundMuted, setSoundMuted] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [lastBanner, setLastBanner] = useState<LastScanBanner | null>(null);
  const [flashClass, setFlashClass] = useState<string>('');
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [copiedImei, setCopiedImei] = useState<string | null>(null);
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);
  const [inputFocused, setInputFocused] = useState(false);

  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  const resolveBranchLabel = useCallback(
    (id: string) => {
      if (!id || id === 'ALL') return 'All Branches';
      const found = branches.find((b: Branch) => b.id === id);
      return found ? formatReadableLocation(found.id, found.name) : formatReadableLocation(id, branchName(id));
    },
    [branches, branchName]
  );

  // Persist active session to localStorage so a page refresh never loses progress
  useEffect(() => {
    try {
      if (session) {
        window.localStorage.setItem(activeKey, JSON.stringify(session));
      } else {
        window.localStorage.removeItem(activeKey);
      }
    } catch {
      // ignore quota errors
    }
  }, [session, activeKey]);

  // Persist local audit history snapshots
  useEffect(() => {
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 30)));
    } catch {
      // ignore quota errors
    }
  }, [history]);

  const refocusScanner = useCallback(() => {
    window.setTimeout(() => {
      scanInputRef.current?.focus({ preventScroll: true });
    }, 30);
  }, []);

  // Auto-focus when active session starts or resumes
  useEffect(() => {
    if (session?.status === 'active' && focusLock && !cameraOpen && !confirmCompleteOpen) {
      refocusScanner();
    }
  }, [session?.sessionId, session?.status, focusLock, cameraOpen, confirmCompleteOpen, refocusScanner]);

  // Global F2 / Escape focus helpers
  useEffect(() => {
    if (session?.status !== 'active') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        setFocusLock(true);
        refocusScanner();
        showToast('Scanner focus locked');
      } else if (e.key === 'Escape' && confirmCompleteOpen) {
        e.preventDefault();
        setConfirmCompleteOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session?.status, confirmCompleteOpen, refocusScanner, showToast]);

  const triggerVisualFlash = useCallback((tone: ScanTone) => {
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    setFlashClass(
      tone === 'matched'
        ? 'ring-2 ring-emerald-500 bg-emerald-50/70 border-emerald-400'
        : tone === 'duplicate'
          ? 'ring-2 ring-amber-400 bg-amber-50/80 border-amber-400'
          : 'ring-2 ring-rose-500 bg-rose-50/80 border-rose-400'
    );
    flashTimerRef.current = window.setTimeout(() => setFlashClass(''), 650);
  }, []);

  // Count live In-Stock units per branch for dropdown clarity
  const branchUnitCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: 0 };
    allDbDevices.forEach((d) => {
      if (!isInStockForAudit(d)) return;
      counts.ALL = (counts.ALL || 0) + 1;
      branches.forEach((b) => {
        if (matchesBranch(d, b.id, branches)) {
          counts[b.id] = (counts[b.id] || 0) + 1;
        }
      });
    });
    return counts;
  }, [allDbDevices, branches]);

  const buildExpectedForBranch = useCallback(
    (targetBranchId: string) =>
      allDbDevices
        .filter((d) => isInStockForAudit(d) && matchesBranch(d, targetBranchId, branches))
        .map((d) => toExpectedSnapshot(d, resolveBranchLabel)),
    [allDbDevices, branches, resolveBranchLabel]
  );

  // Baseline In-Stock devices for the selected branch (preview before starting)
  const previewBaselineDevices = useMemo(() => {
    const targetBranch = !canSwitchBranch && currentUser?.branchId && currentUser.branchId !== 'ALL'
      ? currentUser.branchId
      : auditBranchId;
    return allDbDevices.filter((d) => isInStockForAudit(d) && matchesBranch(d, targetBranch, branches));
  }, [allDbDevices, auditBranchId, canSwitchBranch, currentUser?.branchId, branches]);

  const handleStartAudit = () => {
    const targetBranch = !canSwitchBranch && currentUser?.branchId && currentUser.branchId !== 'ALL'
      ? currentUser.branchId
      : auditBranchId;
    const expected = previewBaselineDevices.map((d) => toExpectedSnapshot(d, resolveBranchLabel));
    const newSession: EodAuditSession = {
      sessionId: `AUD-${Date.now().toString().slice(-6)}`,
      branchId: targetBranch,
      branchLabel: resolveBranchLabel(targetBranch),
      status: 'active',
      startedAt: Date.now(),
      startedBy: currentUser?.name || 'Staff',
      startedByUserId: userId,
      expectedDevices: expected,
      scanned: {},
      unexpected: [],
      duplicateAttempts: 0
    };
    setSession(newSession);
    setViewTab('missing');
    setScanValue('');
    setTableSearch('');
    setLastBanner(null);
    setFocusLock(true);
    showToast(`Audit started for ${newSession.branchLabel} — ${expected.length} expected device(s)`);
    refocusScanner();
  };

  /** Switch target branch mid-audit and automatically re-evaluate all scanned IMEIs against it. */
  const handleSwitchActiveBranch = (nextBranchId: string) => {
    setAuditBranchId(nextBranchId);
    if (!session || session.status !== 'active') return;
    if (nextBranchId === session.branchId) return;

    const nextExpected = buildExpectedForBranch(nextBranchId);
    const nextByImei = new Map<string, AuditExpectedDevice>();
    nextExpected.forEach((dev) => {
      const i1 = (dev.imei || '').replace(/\D/g, '');
      const i2 = (dev.imei2 || '').replace(/\D/g, '');
      if (i1) nextByImei.set(i1, dev);
      if (i2) nextByImei.set(i2, dev);
    });

    // Collect every raw scan already performed in this session (verified + unexpected)
    const priorScans: { imei: string; rawInput: string; scannedAt: number }[] = [
      ...Object.values(session.scanned).map((s) => ({ imei: s.imei, rawInput: s.rawInput, scannedAt: s.scannedAt })),
      ...session.unexpected.map((u) => ({ imei: u.imei, rawInput: u.rawInput, scannedAt: u.scannedAt }))
    ];

    const reScanned: Record<string, ScannedEntry> = {};
    const reUnexpected: UnexpectedEntry[] = [];
    const seenUnexpected = new Set<string>();

    priorScans.forEach((sc) => {
      const { digits, is15Digits, luhnValid } = sanitizeScannedImei(sc.rawInput || sc.imei);
      const match = nextByImei.get(digits);
      if (match) {
        if (!reScanned[match.id]) {
          reScanned[match.id] = { imei: digits || match.imei, rawInput: sc.rawInput, deviceId: match.id, scannedAt: sc.scannedAt };
        }
        return;
      }
      if (digits && seenUnexpected.has(digits)) return;
      if (digits) seenUnexpected.add(digits);

      const existingInDb = allDbDevices.find((d) => {
        const d1 = (d.imei || '').replace(/\D/g, '');
        const d2 = (d.imei2 || d.IMEI2 || '').replace(/\D/g, '');
        return (d1 && d1 === digits) || (d2 && d2 === digits);
      });
      let reason = 'Unknown / Not in Inventory';
      let detail = '';
      if (!is15Digits) {
        reason = 'Invalid Format (not 15 digits)';
        detail = `Received ${digits.length} digit(s)`;
      } else if (!luhnValid && !existingInDb) {
        reason = 'Invalid IMEI Checksum';
        detail = 'Failed Luhn validation & not found in DB';
      } else if (existingInDb) {
        const devName = formatBrandModelLabel(existingInDb.brand, existingInDb.model);
        if (existingInDb.status === DeviceStatus.SOLD) {
          reason = 'Already Sold';
          detail = `${devName} · marked Sold`;
        } else if (existingInDb.status === DeviceStatus.IN_TRANSIT) {
          reason = 'In Transit';
          detail = `${devName} · ${resolveBranchLabel(existingInDb.branchId)}`;
        } else if (existingInDb.status === DeviceStatus.IN_REPAIR) {
          reason = 'Under Repair';
          detail = `${devName} · ${resolveBranchLabel(existingInDb.branchId)}`;
        } else if (nextBranchId !== 'ALL' && !matchesBranch(existingInDb, nextBranchId, branches)) {
          reason = `Wrong Branch (${resolveBranchLabel(existingInDb.branchId || existingInDb.DefaultLocation || '')})`;
          detail = `${devName} belongs to another branch`;
        } else {
          reason = `Status: ${existingInDb.status}`;
          detail = devName;
        }
      }
      reUnexpected.push({
        id: `UX-${sc.scannedAt}-${Math.random().toString(36).slice(2, 6)}`,
        rawInput: sc.rawInput,
        imei: digits,
        luhnValid,
        reason,
        detail,
        scannedAt: sc.scannedAt
      });
    });

    const nextLabel = resolveBranchLabel(nextBranchId);
    setSession({
      ...session,
      branchId: nextBranchId,
      branchLabel: nextLabel,
      expectedDevices: nextExpected,
      scanned: reScanned,
      unexpected: reUnexpected
    });
    setLastBanner(null);
    showToast(
      `Switched audit to ${nextLabel} — ${Object.keys(reScanned).length}/${nextExpected.length} matched`
    );
    refocusScanner();
  };

  // Lookup index for expected devices (supports both IMEI1 and IMEI2)
  const expectedIndex = useMemo(() => {
    const byImei = new Map<string, AuditExpectedDevice>();
    (session?.expectedDevices || []).forEach((dev) => {
      const i1 = (dev.imei || '').replace(/\D/g, '');
      const i2 = (dev.imei2 || '').replace(/\D/g, '');
      if (i1) byImei.set(i1, dev);
      if (i2) byImei.set(i2, dev);
    });
    return byImei;
  }, [session?.expectedDevices]);

  // Process a single scanned IMEI barcode
  const processScan = useCallback(
    (rawInput: string) => {
      if (!session || session.status !== 'active') return;
      const { sanitized, digits, is15Digits, luhnValid } = sanitizeScannedImei(rawInput);
      if (!sanitized) {
        refocusScanner();
        return;
      }

      const matched = expectedIndex.get(digits);
      if (matched) {
        if (session.scanned[matched.id]) {
          // Duplicate scan — warn in amber without double counting
          playScanTone('duplicate', soundMuted);
          triggerVisualFlash('duplicate');
          const label = formatBrandModelLabel(matched.brand, matched.model);
          setLastBanner({
            tone: 'duplicate',
            title: 'Already Scanned',
            subtitle: `${label} · IMEI ${matched.imei} was already verified at ${formatTimeShort(session.scanned[matched.id].scannedAt)}.`,
            timestamp: Date.now()
          });
          setSession((prev) => (prev ? { ...prev, duplicateAttempts: prev.duplicateAttempts + 1 } : prev));
          showToast(`Already scanned: ${label}`);
        } else {
          // Matched new scan
          playScanTone('matched', soundMuted);
          triggerVisualFlash('matched');
          const label = formatBrandModelLabel(matched.brand, matched.model);
          const entry: ScannedEntry = {
            imei: digits || matched.imei,
            rawInput: sanitized,
            deviceId: matched.id,
            scannedAt: Date.now()
          };
          setLastBanner({
            tone: 'matched',
            title: 'Verified Match',
            subtitle: `${label} · ${formatConfiguration(matched.ram, matched.storage, matched.color)} · ${matched.imei}`,
            timestamp: Date.now()
          });
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  scanned: { ...prev.scanned, [matched.id]: entry }
                }
              : prev
          );
        }
      } else {
        // Unexpected / unknown scan — diagnose against full live DB
        playScanTone('unexpected', soundMuted);
        triggerVisualFlash('unexpected');

        const existingInDb = allDbDevices.find((d) => {
          const d1 = (d.imei || '').replace(/\D/g, '');
          const d2 = (d.imei2 || d.IMEI2 || '').replace(/\D/g, '');
          return (d1 && d1 === digits) || (d2 && d2 === digits);
        });

        let reason = 'Unknown / Not in Inventory';
        let detail = '';
        if (!is15Digits) {
          reason = 'Invalid Format (not 15 digits)';
          detail = `Received ${digits.length} digit(s)`;
        } else if (!luhnValid && !existingInDb) {
          reason = 'Invalid IMEI Checksum';
          detail = 'Failed Luhn validation & not found in DB';
        } else if (existingInDb) {
          const devName = formatBrandModelLabel(existingInDb.brand, existingInDb.model);
          if (existingInDb.status === DeviceStatus.SOLD) {
            reason = 'Already Sold';
            detail = `${devName} · marked Sold`;
          } else if (existingInDb.status === DeviceStatus.IN_TRANSIT) {
            reason = 'In Transit';
            detail = `${devName} · ${resolveBranchLabel(existingInDb.branchId)}`;
          } else if (existingInDb.status === DeviceStatus.IN_REPAIR) {
            reason = 'Under Repair';
            detail = `${devName} · ${resolveBranchLabel(existingInDb.branchId)}`;
          } else if (session.branchId !== 'ALL' && !matchesBranch(existingInDb, session.branchId, branches)) {
            reason = `Wrong Branch (${resolveBranchLabel(existingInDb.branchId || existingInDb.DefaultLocation || '')})`;
            detail = `${devName} belongs to another branch`;
          } else {
            reason = `Status: ${existingInDb.status}`;
            detail = devName;
          }
        }

        const alreadyLogged = session.unexpected.some((u) => u.imei === digits && digits.length > 0);
        if (alreadyLogged) {
          setLastBanner({
            tone: 'duplicate',
            title: 'Unexpected IMEI Already Logged',
            subtitle: `${digits} — ${reason}`,
            timestamp: Date.now()
          });
          setSession((prev) => (prev ? { ...prev, duplicateAttempts: prev.duplicateAttempts + 1 } : prev));
        } else {
          const unexpectedItem: UnexpectedEntry = {
            id: `UX-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            rawInput: sanitized,
            imei: digits,
            luhnValid,
            reason,
            detail,
            scannedAt: Date.now()
          };
          setLastBanner({
            tone: 'unexpected',
            title: `Unexpected: ${reason}`,
            subtitle: `${digits}${detail ? ` — ${detail}` : ''}`,
            timestamp: Date.now()
          });
          setSession((prev) => (prev ? { ...prev, unexpected: [unexpectedItem, ...prev.unexpected] } : prev));
          showToast(`Unexpected IMEI: ${reason}`);
        }
      }

      setScanValue('');
      refocusScanner();
    },
    [session, expectedIndex, allDbDevices, branches, resolveBranchLabel, soundMuted, triggerVisualFlash, refocusScanner, showToast]
  );

  // Derived counters & lists
  const expectedDevices = session?.expectedDevices || [];
  const scannedDevices = useMemo(
    () => expectedDevices.filter((d) => Boolean(session?.scanned[d.id])),
    [expectedDevices, session?.scanned]
  );
  const missingDevices = useMemo(
    () => expectedDevices.filter((d) => !session?.scanned[d.id]),
    [expectedDevices, session?.scanned]
  );
  const unexpectedList = session?.unexpected || [];

  const totalExpected = expectedDevices.length;
  const matchedCount = scannedDevices.length;
  const missingCount = missingDevices.length;
  const unexpectedCount = unexpectedList.length;
  const matchPct = totalExpected > 0 ? Math.round((matchedCount / totalExpected) * 100) : 0;

  // Filtered view rows for active tab
  const filteredExpectedRows = useMemo(() => {
    const base = viewTab === 'missing' ? missingDevices : viewTab === 'scanned' ? scannedDevices : expectedDevices;
    const q = tableSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter((d) => {
      const hay = `${d.brand} ${d.model} ${d.ram} ${d.storage} ${d.color} ${d.imei} ${d.imei2 || ''} ${d.branchName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [viewTab, missingDevices, scannedDevices, expectedDevices, tableSearch]);

  const filteredUnexpectedRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return unexpectedList;
    return unexpectedList.filter((u) => `${u.imei} ${u.rawInput} ${u.reason} ${u.detail || ''}`.toLowerCase().includes(q));
  }, [unexpectedList, tableSearch]);

  const handleCopyImei = async (imei: string) => {
    try {
      await navigator.clipboard.writeText(imei);
      setCopiedImei(imei);
      window.setTimeout(() => setCopiedImei(null), 1500);
    } catch {
      showToast('Copy failed');
    }
  };

  const handleRemoveUnexpected = (id: string) => {
    setSession((prev) => (prev ? { ...prev, unexpected: prev.unexpected.filter((u) => u.id !== id) } : prev));
    refocusScanner();
  };

  // Export CSV report (works for active or completed session or saved snapshot)
  const exportReportCsv = (opts: {
    sessionId: string;
    branchLabel: string;
    auditedBy: string;
    startedAt: number;
    completedAt?: number;
    missing: AuditExpectedDevice[];
    scanned: AuditExpectedDevice[];
    scannedMap?: Record<string, ScannedEntry>;
    unexpected: UnexpectedEntry[];
  }) => {
    const lines = [
      'AuditID,Branch,Auditor,Section,Status,IMEI,Brand,Model,RAM,Storage,Color,Grade,Location,BuyPrice,ScannedAt,Reason'
    ];
    opts.missing.forEach((d) => {
      lines.push(
        [
          opts.sessionId,
          opts.branchLabel,
          opts.auditedBy,
          'Expected',
          'Missing',
          d.imei,
          d.brand,
          d.model,
          d.ram,
          d.storage,
          d.color,
          d.grade,
          d.branchName,
          d.buyPrice,
          '',
          'Not physically scanned'
        ]
          .map(escapeCsv)
          .join(',')
      );
    });
    opts.scanned.forEach((d) => {
      const scannedAt = opts.scannedMap?.[d.id]?.scannedAt ? formatDateTime(opts.scannedMap[d.id].scannedAt) : '';
      lines.push(
        [
          opts.sessionId,
          opts.branchLabel,
          opts.auditedBy,
          'Expected',
          'Verified',
          d.imei,
          d.brand,
          d.model,
          d.ram,
          d.storage,
          d.color,
          d.grade,
          d.branchName,
          d.buyPrice,
          scannedAt,
          ''
        ]
          .map(escapeCsv)
          .join(',')
      );
    });
    opts.unexpected.forEach((u) => {
      lines.push(
        [
          opts.sessionId,
          opts.branchLabel,
          opts.auditedBy,
          'Unexpected',
          'Unexpected',
          u.imei,
          '',
          '',
          '',
          '',
          '',
          '',
          opts.branchLabel,
          '',
          formatDateTime(u.scannedAt),
          `${u.reason}${u.detail ? ` (${u.detail})` : ''}`
        ]
          .map(escapeCsv)
          .join(',')
      );
    });
    const blob = new Blob(['\uFEFF' + lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Stock_Audit_${opts.sessionId}_${new Date(opts.completedAt || Date.now()).toISOString().slice(0, 10)}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast('Stock audit CSV exported');
  };

  // Printable Reconciliation Report
  const printReportHtml = (opts: {
    sessionId: string;
    branchLabel: string;
    auditedBy: string;
    startedAt: number;
    completedAt?: number;
    totalExpected: number;
    matchedCount: number;
    missing: AuditExpectedDevice[];
    unexpected: UnexpectedEntry[];
  }) => {
    const html = `<!doctype html><html><head><meta charset="utf-8" /><title>Stock Audit - ${escapeHtml(opts.sessionId)}</title>
    <style>
      @page { size: A4 portrait; margin: 12mm; }
      body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 11px; margin: 0; }
      h1 { font-size: 18px; margin: 0 0 4px; }
      .meta { font-size: 10px; color: #444; margin-bottom: 12px; }
      .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; }
      .kpi { border: 1px solid #222; border-radius: 6px; padding: 8px; }
      .kpi .l { font-size: 9px; text-transform: uppercase; color: #555; font-weight: 700; }
      .kpi .v { font-size: 18px; font-weight: 800; margin-top: 2px; }
      h2 { font-size: 12px; margin: 14px 0 6px; text-transform: uppercase; border-bottom: 1.5px solid #111; padding-bottom: 3px; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
      th, td { border: 1px solid #444; padding: 5px 6px; text-align: left; font-size: 10px; }
      th { background: #efefef; font-weight: 700; }
      .mono { font-family: monospace; }
      .signs { display: flex; justify-content: space-between; margin-top: 34px; font-size: 10px; }
      .sign-line { border-top: 1px solid #222; width: 180px; text-align: center; padding-top: 4px; }
    </style></head><body>
    <h1>IMEI Stock Reconciliation Report</h1>
    <div class="meta">
      <strong>Audit ID:</strong> ${escapeHtml(opts.sessionId)} &nbsp;|&nbsp;
      <strong>Branch:</strong> ${escapeHtml(opts.branchLabel)} &nbsp;|&nbsp;
      <strong>Auditor:</strong> ${escapeHtml(opts.auditedBy)}<br/>
      <strong>Started:</strong> ${escapeHtml(formatDateTime(opts.startedAt))} &nbsp;|&nbsp;
      <strong>Completed:</strong> ${escapeHtml(formatDateTime(opts.completedAt || Date.now()))}
    </div>
    <div class="kpis">
      <div class="kpi"><div class="l">Expected</div><div class="v">${opts.totalExpected}</div></div>
      <div class="kpi"><div class="l">Scanned / Matched</div><div class="v">${opts.matchedCount}</div></div>
      <div class="kpi"><div class="l">Missing</div><div class="v">${opts.missing.length}</div></div>
      <div class="kpi"><div class="l">Unexpected</div><div class="v">${opts.unexpected.length}</div></div>
    </div>
    <h2>Missing Devices (${opts.missing.length})</h2>
    ${
      opts.missing.length === 0
        ? '<p>All expected devices were verified physically. No missing units.</p>'
        : `<table><thead><tr><th>#</th><th>Device</th><th>Color</th><th>Storage</th><th>RAM</th><th>IMEI</th><th>Grade</th><th>Location</th></tr></thead><tbody>
          ${opts.missing
            .map(
              (d, i) => `<tr><td>${i + 1}</td><td>${escapeHtml(formatBrandModelLabel(d.brand, d.model))}</td><td>${escapeHtml(d.color || '—')}</td><td>${escapeHtml(d.storage || '—')}</td><td>${escapeHtml(d.ram || '—')}</td><td class="mono">${escapeHtml(d.imei)}</td><td>${escapeHtml(d.grade || '—')}</td><td>${escapeHtml(d.branchName)}</td></tr>`
            )
            .join('')}
        </tbody></table>`
    }
    <h2>Unexpected / Unknown Scans (${opts.unexpected.length})</h2>
    ${
      opts.unexpected.length === 0
        ? '<p>No unexpected IMEIs scanned.</p>'
        : `<table><thead><tr><th>#</th><th>Scanned IMEI</th><th>Reason</th><th>Detail</th><th>Time</th></tr></thead><tbody>
          ${opts.unexpected
            .map(
              (u, i) => `<tr><td>${i + 1}</td><td class="mono">${escapeHtml(u.imei)}</td><td>${escapeHtml(u.reason)}</td><td>${escapeHtml(u.detail || '—')}</td><td>${escapeHtml(formatTimeShort(u.scannedAt))}</td></tr>`
            )
            .join('')}
        </tbody></table>`
    }
    <div class="signs">
      <div class="sign-line">Audited By (${escapeHtml(opts.auditedBy)})</div>
      <div class="sign-line">Branch Manager Verification</div>
    </div>
    </body></html>`;

    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(iframe);
    const win = iframe.contentWindow;
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      window.setTimeout(() => {
        try {
          win.focus();
          win.print();
        } finally {
          window.setTimeout(() => iframe.remove(), 1200);
        }
      }, 250);
    }
  };

  // Finalize and lock the audit session
  const handleCompleteAudit = async () => {
    if (!session || completing) return;
    setCompleting(true);
    const completedAt = Date.now();
    const missingImeis = missingDevices.map((d) => d.imei);
    const unexpectedImeis = unexpectedList.map((u) => u.imei);
    let savedToFirestore = false;

    try {
      await saveStockAuditReport(session.branchId, matchedCount, missingImeis, unexpectedImeis, totalExpected);
      savedToFirestore = true;
    } catch {
      showToast('Audit locked locally (Firestore report sync requires manager permission)');
    }

    try {
      await logAudit({
        action: 'EOD_STOCK_AUDIT_COMPLETED',
        module: 'inventory_management',
        severity: missingCount > 0 || unexpectedCount > 0 ? 'warning' : 'info',
        branchId: session.branchId,
        summary: `Stock Audit ${session.sessionId} (${session.branchLabel}): ${matchedCount}/${totalExpected} matched, ${missingCount} missing, ${unexpectedCount} unexpected.`
      });
    } catch {
      // non-fatal
    }

    const snapshot: CompletedAuditLocalSnapshot = {
      id: session.sessionId,
      branchId: session.branchId,
      branchLabel: session.branchLabel,
      startedAt: session.startedAt,
      completedAt,
      auditedBy: session.startedBy,
      auditedByUserId: session.startedByUserId,
      totalExpected,
      matchedCount,
      missingCount,
      unexpectedCount,
      duplicateAttempts: session.duplicateAttempts,
      missingDevices,
      unexpected: unexpectedList,
      scannedImeis: scannedDevices.map((d) => d.imei),
      savedToFirestore
    };

    setHistory((prev) => [snapshot, ...prev.filter((h) => h.id !== snapshot.id)]);
    setSession({ ...session, status: 'completed', completedAt });
    setConfirmCompleteOpen(false);
    setViewTab(missingCount > 0 ? 'missing' : 'scanned');
    setCompleting(false);
  };

  const handleDiscardSession = () => {
    setSession(null);
    setLastBanner(null);
    setScanValue('');
    setTableSearch('');
    setConfirmCompleteOpen(false);
    showToast('Audit session discarded');
  };

  return (
    <div className="space-y-4">
      {cameraOpen && (
        <BarcodeScannerModal
          onDetected={(code) => {
            setCameraOpen(false);
            processScan(code);
          }}
          onClose={() => {
            setCameraOpen(false);
            refocusScanner();
          }}
        />
      )}

      {/* Confirm Complete Modal */}
      {confirmCompleteOpen && session && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#DCDCDC] bg-white p-5 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#171717]">Complete &amp; Lock Stock Audit?</h3>
                <p className="mt-1 text-xs text-[#525252]">
                  Once locked, you cannot scan more IMEIs into <strong>{session.sessionId}</strong>. The reconciliation summary will be saved to audit logs.
                </p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[#E5E5E5] bg-[#F7F7F7] p-3 text-center">
              <div>
                <p className="text-[10px] font-semibold uppercase text-[#646464]">Matched</p>
                <p className="text-lg font-bold text-emerald-700 tabular-nums">{matchedCount}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-[#646464]">Missing</p>
                <p className="text-lg font-bold text-rose-700 tabular-nums">{missingCount}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-[#646464]">Unexpected</p>
                <p className="text-lg font-bold text-amber-700 tabular-nums">{unexpectedCount}</p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmCompleteOpen(false);
                  refocusScanner();
                }}
                className="min-h-0 rounded-xl border border-[#CFCFCF] bg-white px-4 py-2 text-xs font-semibold text-[#171717] hover:bg-[#F3F3F3]"
              >
                Keep Scanning
              </button>
              <button
                type="button"
                disabled={completing}
                onClick={() => void handleCompleteAudit()}
                className="min-h-0 rounded-xl bg-[#171717] px-4 py-2 text-xs font-bold text-white hover:bg-[#303030] disabled:opacity-50"
              >
                {completing ? 'Saving...' : 'Complete Audit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IDLE STATE — Start New Audit */}
      {!session && (
        <div className="rounded-[22px] border border-[#DCDCDC] bg-[#EBEBEB] p-5 sm:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#171717] text-white">
                <ClipboardCheck className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#171717]">Stock Audit</h2>
                <p className="mt-0.5 text-xs text-[#525252]">
                  Rapidly scan physical IMEI barcodes with a USB/Bluetooth handheld scanner (or camera) to verify every In-Stock device and catch missing or unexpected units.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:flex-nowrap">
              <select
                aria-label="Select branch for audit"
                value={!canSwitchBranch && currentUser?.branchId && currentUser.branchId !== 'ALL' ? currentUser.branchId : auditBranchId}
                disabled={!canSwitchBranch && Boolean(currentUser?.branchId && currentUser.branchId !== 'ALL')}
                onChange={(e) => setAuditBranchId(e.target.value)}
                className="h-10 rounded-xl border border-[#CFCFCF] bg-white px-3 text-xs font-semibold text-[#171717] disabled:opacity-70"
              >
                {canSwitchBranch && (
                  <option value="ALL">All Branches ({branchUnitCounts.ALL || 0} units)</option>
                )}
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {formatReadableLocation(b.id, b.name)} ({branchUnitCounts[b.id] || 0} units)
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleStartAudit}
                className="inline-flex h-10 min-h-0 items-center gap-2 rounded-xl bg-[#171717] px-5 text-xs font-bold text-white transition hover:bg-[#303030]"
              >
                <Play className="h-4 w-4" />
                Start New Audit ({previewBaselineDevices.length} units)
              </button>
            </div>
          </div>
          {previewBaselineDevices.length === 0 && (
            <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              No <strong>In Stock</strong> devices found for this branch right now. You can still start an audit to detect unexpected physical units.
            </div>
          )}
        </div>
      )}

      {/* ACTIVE OR COMPLETED SESSION */}
      {session && (
        <div className="space-y-4">
          {/* Session Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[#DCDCDC] bg-white px-4 py-3">
            <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:flex-nowrap">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  session.status === 'active'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-200 text-slate-800'
                }`}
              >
                {session.status === 'active' ? (
                  <>
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-600" />
                    Scanning Active
                  </>
                ) : (
                  <>
                    <Lock className="h-3 w-3" />
                    Audit Completed &amp; Locked
                  </>
                )}
              </span>
              <span className="font-mono text-xs font-bold text-[#171717]">{session.sessionId}</span>
              <div className="inline-flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[#646464]">Branch:</span>
                {session.status === 'active' && canSwitchBranch ? (
                  <select
                    aria-label="Switch branch being audited"
                    value={session.branchId}
                    onChange={(e) => handleSwitchActiveBranch(e.target.value)}
                    className="h-8 rounded-lg border border-[#CFCFCF] bg-[#F7F7F7] px-2.5 text-xs font-bold text-[#171717]"
                  >
                    <option value="ALL">All Branches ({branchUnitCounts.ALL || 0})</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {formatReadableLocation(b.id, b.name)} ({branchUnitCounts[b.id] || 0})
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="rounded-lg bg-[#F0F0F0] px-2.5 py-1 text-xs font-bold text-[#171717]">
                    {session.branchLabel}
                  </span>
                )}
              </div>
              <span className="text-xs text-[#646464]">· Started {formatDateTime(session.startedAt)}</span>
              {session.duplicateAttempts > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-semibold text-amber-800">
                  {session.duplicateAttempts} duplicate{session.duplicateAttempts === 1 ? '' : 's'} blocked
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {session.status === 'active' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirmCompleteOpen(true)}
                    className="inline-flex h-9 min-h-0 items-center gap-1.5 rounded-xl bg-[#171717] px-4 text-xs font-bold text-white hover:bg-[#303030]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Complete Audit
                  </button>
                  <button
                    type="button"
                    onClick={handleDiscardSession}
                    className="inline-flex h-9 min-h-0 items-center gap-1.5 rounded-xl border border-[#CFCFCF] bg-white px-3 text-xs font-semibold text-[#525252] hover:bg-[#F3F3F3]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reset
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      exportReportCsv({
                        sessionId: session.sessionId,
                        branchLabel: session.branchLabel,
                        auditedBy: session.startedBy,
                        startedAt: session.startedAt,
                        completedAt: session.completedAt,
                        missing: missingDevices,
                        scanned: scannedDevices,
                        scannedMap: session.scanned,
                        unexpected: unexpectedList
                      })
                    }
                    className="inline-flex h-9 min-h-0 items-center gap-1.5 rounded-xl border border-[#CFCFCF] bg-white px-3.5 text-xs font-semibold text-[#171717] hover:bg-[#F3F3F3]"
                  >
                    <Download className="h-3.5 w-3.5" /> Export CSV
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      printReportHtml({
                        sessionId: session.sessionId,
                        branchLabel: session.branchLabel,
                        auditedBy: session.startedBy,
                        startedAt: session.startedAt,
                        completedAt: session.completedAt,
                        totalExpected,
                        matchedCount,
                        missing: missingDevices,
                        unexpected: unexpectedList
                      })
                    }
                    className="inline-flex h-9 min-h-0 items-center gap-1.5 rounded-xl border border-[#CFCFCF] bg-white px-3.5 text-xs font-semibold text-[#171717] hover:bg-[#F3F3F3]"
                  >
                    <Printer className="h-3.5 w-3.5" /> Print Report
                  </button>
                  <button
                    type="button"
                    onClick={handleDiscardSession}
                    className="inline-flex h-9 min-h-0 items-center gap-1.5 rounded-xl bg-[#171717] px-4 text-xs font-bold text-white hover:bg-[#303030]"
                  >
                    <Play className="h-3.5 w-3.5" /> Start New Audit
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 4 Live KPI Summary Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-[18px] border border-[#DCDCDC] bg-white px-4 py-3.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#646464]">Expected</p>
              <p className="mt-1 text-2xl font-extrabold text-[#171717] tabular-nums">{totalExpected}</p>
              <p className="mt-0.5 text-[11px] text-[#737373]">Baseline In-Stock units</p>
            </div>
            <div className="rounded-[18px] border border-emerald-200 bg-emerald-50/60 px-4 py-3.5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">Scanned / Matched</p>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 tabular-nums">
                  {matchPct}%
                </span>
              </div>
              <p className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">{matchedCount}</p>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-emerald-200/70">
                <div className="h-full rounded-full bg-emerald-600 transition-all duration-200" style={{ width: `${matchPct}%` }} />
              </div>
            </div>
            <div
              className={`rounded-[18px] border px-4 py-3.5 ${
                missingCount > 0 ? 'border-rose-200 bg-rose-50/60' : 'border-[#DCDCDC] bg-white'
              }`}
            >
              <p className={`text-[11px] font-bold uppercase tracking-wide ${missingCount > 0 ? 'text-rose-800' : 'text-[#646464]'}`}>
                Missing
              </p>
              <p className={`mt-1 text-2xl font-extrabold tabular-nums ${missingCount > 0 ? 'text-rose-700' : 'text-[#171717]'}`}>
                {missingCount}
              </p>
              <p className="mt-0.5 text-[11px] text-[#737373]">Remaining unscanned</p>
            </div>
            <div
              className={`rounded-[18px] border px-4 py-3.5 ${
                unexpectedCount > 0 ? 'border-amber-300 bg-amber-50/70' : 'border-[#DCDCDC] bg-white'
              }`}
            >
              <p className={`text-[11px] font-bold uppercase tracking-wide ${unexpectedCount > 0 ? 'text-amber-900' : 'text-[#646464]'}`}>
                Unexpected
              </p>
              <p className={`mt-1 text-2xl font-extrabold tabular-nums ${unexpectedCount > 0 ? 'text-amber-700' : 'text-[#171717]'}`}>
                {unexpectedCount}
              </p>
              <p className="mt-0.5 text-[11px] text-[#737373]">Extra / unknown scans</p>
            </div>
          </div>

          {/* Dedicated Rapid Barcode Scanner Input (Active mode only) */}
          {session.status === 'active' && (
            <div className={`rounded-[20px] border border-[#DCDCDC] bg-white p-4 transition-all duration-150 ${flashClass}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                <div className="flex items-center gap-2">
                  <ScanBarcode className="h-4 w-4 text-[#171717]" />
                  <span className="text-xs font-bold text-[#171717]">Handheld IMEI Barcode Scanner</span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      inputFocused ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {inputFocused ? 'READY TO SCAN' : 'CLICK TO RESUME (F2)'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-[#404040]">
                    <input
                      type="checkbox"
                      checked={focusLock}
                      onChange={(e) => {
                        setFocusLock(e.target.checked);
                        if (e.target.checked) refocusScanner();
                      }}
                      className="h-3.5 w-3.5 accent-[#171717]"
                    />
                    Auto-Focus Lock
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-[#404040]">
                    <input
                      type="checkbox"
                      checked={autoSubmit15}
                      onChange={(e) => setAutoSubmit15(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#171717]"
                    />
                    Auto-submit 15 digits
                  </label>
                  <button
                    type="button"
                    onClick={() => setSoundMuted((m) => !m)}
                    className="inline-flex min-h-0 items-center gap-1 rounded-full border border-[#CFCFCF] bg-[#F7F7F7] px-2.5 py-1 font-semibold text-[#171717] hover:bg-[#EBEBEB]"
                  >
                    {soundMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    {soundMuted ? 'Muted' : 'Sound On'}
                  </button>
                  {!inputFocused && (
                    <button
                      type="button"
                      onClick={() => {
                        setFocusLock(true);
                        refocusScanner();
                      }}
                      className="inline-flex min-h-0 items-center gap-1 rounded-full bg-[#171717] px-3 py-1 font-bold text-white"
                    >
                      Resume Scanning
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <ScanBarcode className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#646464]" />
                  <input
                    ref={scanInputRef}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={scanValue}
                    onFocus={() => setInputFocused(true)}
                    onBlur={() => {
                      setInputFocused(false);
                      // Re-lock focus unless user is interacting with a button/input/select/modal
                      if (focusLock && !cameraOpen && !confirmCompleteOpen) {
                        window.setTimeout(() => {
                          const active = document.activeElement;
                          const tag = active?.tagName?.toLowerCase();
                          const allowAway = tag === 'input' || tag === 'select' || tag === 'textarea' || tag === 'button';
                          if (!allowAway && scanInputRef.current && session.status === 'active') {
                            scanInputRef.current.focus({ preventScroll: true });
                          }
                        }, 60);
                      }
                    }}
                    onChange={(e) => {
                      const next = e.target.value;
                      setScanValue(next);
                      if (autoSubmit15) {
                        const { digits, is15Digits } = sanitizeScannedImei(next);
                        if (is15Digits && digits.length === 15) {
                          processScan(next);
                        }
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        processScan(scanValue);
                      }
                    }}
                    placeholder="Scan IMEI barcode or type 15-digit IMEI and press Enter..."
                    className="h-12 w-full rounded-xl border-2 border-[#171717] bg-[#FAFAFA] pl-10 pr-4 font-mono text-base font-bold tracking-wide text-[#171717] outline-none placeholder:font-sans placeholder:text-sm placeholder:font-normal focus:bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => processScan(scanValue)}
                  className="inline-flex h-12 min-h-0 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#171717] px-5 text-xs font-bold text-white hover:bg-[#303030]"
                >
                  <Check className="h-4 w-4" /> Verify
                </button>
                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  className="inline-flex h-12 min-h-0 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#CFCFCF] bg-white px-4 text-xs font-semibold text-[#171717] hover:bg-[#F3F3F3]"
                >
                  <QrCode className="h-4 w-4" /> Camera Scan
                </button>
              </div>

              {/* Instant Visual Feedback Banner */}
              {lastBanner && (
                <div
                  className={`mt-3 flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                    lastBanner.tone === 'matched'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                      : lastBanner.tone === 'duplicate'
                        ? 'border-amber-300 bg-amber-50 text-amber-900'
                        : 'border-rose-300 bg-rose-50 text-rose-900'
                  }`}
                >
                  {lastBanner.tone === 'matched' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  ) : lastBanner.tone === 'duplicate' ? (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <div className="min-w-0 flex-1">
                    <span className="font-bold">{lastBanner.title}:</span>{' '}
                    <span className="break-all">{lastBanner.subtitle}</span>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] opacity-75">{formatTimeShort(lastBanner.timestamp)}</span>
                </div>
              )}
            </div>
          )}

          {/* Completed Summary Callout */}
          {session.status === 'completed' && (
            <div className="rounded-[20px] border border-[#DCDCDC] bg-[#F7F7F7] px-4 py-3 text-xs text-[#262626]">
              <strong>Reconciliation Complete:</strong> {matchedCount} of {totalExpected} expected devices verified ({matchPct}%).{' '}
              {missingCount > 0 ? (
                <span className="font-semibold text-rose-700">{missingCount} device(s) missing — review below, export CSV, or print report.</span>
              ) : (
                <span className="font-semibold text-emerald-700">Perfect match — zero missing devices!</span>
              )}
              {unexpectedCount > 0 && (
                <span className="ml-1 font-semibold text-amber-800">{unexpectedCount} unexpected scan(s) logged.</span>
              )}
            </div>
          )}

          {/* Tabbed Reconciliation Table Container (Monochrome #EBEBEB ERP Style) */}
          <div className="overflow-hidden rounded-[22px] border border-[#D8D8D8] bg-[#EBEBEB]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D8D8D8] px-4 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setViewTab('missing')}
                  className={`inline-flex min-h-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    viewTab === 'missing' ? 'bg-[#171717] text-white' : 'bg-white text-[#404040] hover:bg-[#E2E2E2]'
                  }`}
                >
                  Missing
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold tabular-nums ${
                      viewTab === 'missing'
                        ? 'bg-rose-500 text-white'
                        : missingCount > 0
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-[#E5E5E5] text-[#525252]'
                    }`}
                  >
                    {missingCount}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewTab('scanned')}
                  className={`inline-flex min-h-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    viewTab === 'scanned' ? 'bg-[#171717] text-white' : 'bg-white text-[#404040] hover:bg-[#E2E2E2]'
                  }`}
                >
                  Scanned
                  <span
                    className={`rounded-full px-1.5 text-[10px] font-bold tabular-nums ${
                      viewTab === 'scanned' ? 'bg-emerald-500 text-white' : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {matchedCount}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewTab('unexpected')}
                  className={`inline-flex min-h-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    viewTab === 'unexpected' ? 'bg-[#171717] text-white' : 'bg-white text-[#404040] hover:bg-[#E2E2E2]'
                  }`}
                >
                  Unexpected
                  <span
                    className={`rounded-full px-1.5 text-[10px] font-bold tabular-nums ${
                      viewTab === 'unexpected'
                        ? 'bg-amber-500 text-white'
                        : unexpectedCount > 0
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-[#E5E5E5] text-[#525252]'
                    }`}
                  >
                    {unexpectedCount}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewTab('all')}
                  className={`inline-flex min-h-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    viewTab === 'all' ? 'bg-[#171717] text-white' : 'bg-white text-[#404040] hover:bg-[#E2E2E2]'
                  }`}
                >
                  All Expected
                  <span className={`rounded-full px-1.5 text-[10px] font-bold tabular-nums ${viewTab === 'all' ? 'bg-white/20 text-white' : 'bg-[#E5E5E5] text-[#525252]'}`}>
                    {totalExpected}
                  </span>
                </button>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#646464]" />
                <input
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Filter model, color, storage, IMEI..."
                  className="h-9 w-full rounded-full border border-[#CFCFCF] bg-white pl-8 pr-8 text-xs text-[#171717] outline-none"
                />
                {tableSearch && (
                  <button
                    type="button"
                    onClick={() => setTableSearch('')}
                    className="absolute right-2.5 top-1/2 min-h-0 -translate-y-1/2 text-[#646464] hover:text-[#171717]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Table Body */}
            <div className="overflow-x-auto">
              {viewTab === 'unexpected' ? (
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="h-12 border-b border-[#D8D8D8] bg-[#E3E3E3] text-[12px] font-semibold text-[#646464]">
                      <th className="px-4">Scanned IMEI</th>
                      <th className="px-4">Luhn</th>
                      <th className="px-4">Diagnostic Reason</th>
                      <th className="px-4">Details</th>
                      <th className="px-4">Scanned At</th>
                      <th className="px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUnexpectedRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-xs text-[#646464]">
                          {unexpectedList.length === 0
                            ? 'No unexpected IMEIs scanned yet.'
                            : 'No unexpected scans match your filter.'}
                        </td>
                      </tr>
                    ) : (
                      filteredUnexpectedRows.map((u) => (
                        <tr key={u.id} className="h-14 border-b border-[#D8D8D8] bg-white/80 text-[13px] font-medium text-[#171717] hover:bg-[#E2E2E2]">
                          <td className="px-4 font-mono font-bold">
                            <div className="flex items-center gap-1.5">
                              <span>{u.imei}</span>
                              <button type="button" onClick={() => void handleCopyImei(u.imei)} className="min-h-0 rounded p-1 text-[#646464] hover:bg-[#DFDFDF]">
                                {copiedImei === u.imei ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                              </button>
                            </div>
                          </td>
                          <td className="px-4">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                u.luhnValid ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {u.luhnValid ? 'Valid' : 'Invalid'}
                            </span>
                          </td>
                          <td className="px-4">
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                              <ShieldAlert className="h-3 w-3" /> {u.reason}
                            </span>
                          </td>
                          <td className="px-4 text-xs text-[#525252]">{u.detail || '—'}</td>
                          <td className="px-4 text-xs text-[#525252] tabular-nums">{formatTimeShort(u.scannedAt)}</td>
                          <td className="px-4 text-right">
                            {session.status === 'active' && (
                              <button
                                type="button"
                                title="Remove scan entry"
                                onClick={() => handleRemoveUnexpected(u.id)}
                                className="inline-flex h-8 w-8 min-h-0 items-center justify-center rounded-lg text-[#646464] hover:bg-rose-100 hover:text-rose-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              ) : (
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="h-12 border-b border-[#D8D8D8] bg-[#E3E3E3] text-[12px] font-semibold text-[#646464]">
                      <th className="px-4">Device</th>
                      <th className="px-4">Configuration</th>
                      <th className="px-4">IMEI</th>
                      <th className="px-4">Grade</th>
                      <th className="px-4">Location</th>
                      <th className="px-4 text-right">Buy Price</th>
                      <th className="px-4">Status</th>
                      {viewTab === 'scanned' && <th className="px-4">Verified At</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExpectedRows.length === 0 ? (
                      <tr>
                        <td colSpan={viewTab === 'scanned' ? 8 : 7} className="px-4 py-10 text-center text-xs text-[#646464]">
                          {viewTab === 'missing'
                            ? totalExpected > 0 && missingCount === 0
                              ? 'All expected devices have been verified!'
                              : 'No missing devices found.'
                            : viewTab === 'scanned'
                              ? 'No devices scanned yet. Start scanning barcodes above.'
                              : 'No expected devices match your filter.'}
                        </td>
                      </tr>
                    ) : (
                      filteredExpectedRows.map((d) => {
                        const scanInfo = session.scanned[d.id];
                        const isVerified = Boolean(scanInfo);
                        const parts = splitMaskedImei(d.imei);
                        return (
                          <tr
                            key={d.id}
                            className="h-14 border-b border-[#D8D8D8] bg-white/80 text-[13px] font-medium text-[#171717] transition hover:bg-[#E2E2E2]"
                          >
                            <td className="px-4 font-bold">{formatBrandModelLabel(d.brand, d.model)}</td>
                            <td className="px-4 text-xs text-[#525252]">
                              {formatConfiguration(d.ram, d.storage, d.color)}
                            </td>
                            <td className="px-4 font-mono text-xs">
                              <div className="flex items-center gap-1.5">
                                <span title={d.imei}>
                                  {parts ? (
                                    <>
                                      {parts.prefix}
                                      <span className="text-[#9CA3AF]">{parts.mask}</span>
                                      <strong className="font-extrabold text-[#171717]">{parts.tail}</strong>
                                    </>
                                  ) : (
                                    <strong className="font-extrabold text-[#171717]">{d.imei || '—'}</strong>
                                  )}
                                </span>
                                <button
                                  type="button"
                                  title="Copy full IMEI"
                                  onClick={() => void handleCopyImei(d.imei)}
                                  className="min-h-0 rounded p-1 text-[#646464] hover:bg-[#DFDFDF]"
                                >
                                  {copiedImei === d.imei ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                            </td>
                            <td className="px-4 text-xs text-[#525252]">{d.grade || '—'}</td>
                            <td className="px-4 text-xs text-[#525252]">{d.branchName}</td>
                            <td className="px-4 text-right text-xs tabular-nums">{d.buyPrice > 0 ? formatCurrency(d.buyPrice) : '—'}</td>
                            <td className="px-4">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                  isVerified ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {isVerified ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                                {isVerified ? 'Verified' : 'Missing'}
                              </span>
                            </td>
                            {viewTab === 'scanned' && (
                              <td className="px-4 text-xs text-[#525252] tabular-nums">
                                {scanInfo ? formatTimeShort(scanInfo.scannedAt) : '—'}
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* COMPLETED AUDIT HISTORY (Local rich snapshots + Firestore stock_audits) */}
      <div className="overflow-hidden rounded-[22px] border border-[#D8D8D8] bg-[#EBEBEB]">
        <div className="flex items-center gap-2 border-b border-[#D8D8D8] px-4 py-3">
          <History className="h-4 w-4 text-[#171717]" />
          <h3 className="text-sm font-bold text-[#171717]">Recent Completed Audits</h3>
          <span className="rounded-full bg-[#DFDFDF] px-2 py-0.5 text-[10.5px] font-bold text-[#404040] tabular-nums">
            {Math.max(history.length, stockAudits.length)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="h-11 border-b border-[#D8D8D8] bg-[#E3E3E3] text-[12px] font-semibold text-[#646464]">
                <th className="px-4">Date &amp; Time</th>
                <th className="px-4">Branch</th>
                <th className="px-4">Auditor</th>
                <th className="px-4 text-right">Expected</th>
                <th className="px-4 text-right">Matched</th>
                <th className="px-4 text-right">Missing</th>
                <th className="px-4 text-right">Unexpected</th>
                <th className="px-4 text-right">Report</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 && stockAudits.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-xs text-[#646464]">
                    No completed stock audits recorded yet.
                  </td>
                </tr>
              ) : (
                <>
                  {history.map((h) => (
                    <React.Fragment key={h.id}>
                      <tr className="h-12 border-b border-[#D8D8D8] bg-white/80 text-xs font-medium text-[#171717] hover:bg-[#E2E2E2]">
                        <td className="px-4 tabular-nums">{formatDateTime(h.completedAt)}</td>
                        <td className="px-4">{h.branchLabel}</td>
                        <td className="px-4">{h.auditedBy}</td>
                        <td className="px-4 text-right tabular-nums">{h.totalExpected}</td>
                        <td className="px-4 text-right font-bold text-emerald-700 tabular-nums">{h.matchedCount}</td>
                        <td className="px-4 text-right font-bold text-rose-700 tabular-nums">{h.missingCount}</td>
                        <td className="px-4 text-right font-bold text-amber-700 tabular-nums">{h.unexpectedCount}</td>
                        <td className="px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setExpandedReportId((prev) => (prev === h.id ? null : h.id))}
                              className="min-h-0 rounded-lg border border-[#CFCFCF] bg-white px-2 py-1 text-[11px] font-semibold hover:bg-[#F3F3F3]"
                            >
                              {expandedReportId === h.id ? 'Hide' : 'View'}
                            </button>
                            <button
                              type="button"
                              title="Export CSV"
                              onClick={() =>
                                exportReportCsv({
                                  sessionId: h.id,
                                  branchLabel: h.branchLabel,
                                  auditedBy: h.auditedBy,
                                  startedAt: h.startedAt,
                                  completedAt: h.completedAt,
                                  missing: h.missingDevices,
                                  scanned: [],
                                  unexpected: h.unexpected
                                })
                              }
                              className="inline-flex h-7 w-7 min-h-0 items-center justify-center rounded-lg border border-[#CFCFCF] bg-white hover:bg-[#F3F3F3]"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Print report"
                              onClick={() =>
                                printReportHtml({
                                  sessionId: h.id,
                                  branchLabel: h.branchLabel,
                                  auditedBy: h.auditedBy,
                                  startedAt: h.startedAt,
                                  completedAt: h.completedAt,
                                  totalExpected: h.totalExpected,
                                  matchedCount: h.matchedCount,
                                  missing: h.missingDevices,
                                  unexpected: h.unexpected
                                })
                              }
                              className="inline-flex h-7 w-7 min-h-0 items-center justify-center rounded-lg border border-[#CFCFCF] bg-white hover:bg-[#F3F3F3]"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {expandedReportId === h.id && (
                        <tr className="border-b border-[#D8D8D8] bg-[#F7F7F7]">
                          <td colSpan={8} className="px-4 py-3 text-xs">
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                              <div>
                                <p className="mb-1 font-bold text-rose-800">Missing IMEIs ({h.missingDevices.length})</p>
                                {h.missingDevices.length === 0 ? (
                                  <p className="text-[#646464]">None</p>
                                ) : (
                                  <ul className="space-y-1">
                                    {h.missingDevices.map((d) => (
                                      <li key={d.id} className="flex items-center justify-between rounded-lg border border-[#E2E2E2] bg-white px-2.5 py-1">
                                        <span>{formatBrandModelLabel(d.brand, d.model)} · {formatConfiguration(d.ram, d.storage, d.color)}</span>
                                        <span className="font-mono font-bold">{d.imei}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                              <div>
                                <p className="mb-1 font-bold text-amber-900">Unexpected Scans ({h.unexpected.length})</p>
                                {h.unexpected.length === 0 ? (
                                  <p className="text-[#646464]">None</p>
                                ) : (
                                  <ul className="space-y-1">
                                    {h.unexpected.map((u) => (
                                      <li key={u.id} className="flex items-center justify-between rounded-lg border border-[#E2E2E2] bg-white px-2.5 py-1">
                                        <span className="font-mono font-bold">{u.imei}</span>
                                        <span className="text-amber-800">{u.reason}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                  {history.length === 0 &&
                    stockAudits.slice(0, 15).map((sa: StockAuditRecord) => (
                      <tr key={sa.id} className="h-12 border-b border-[#D8D8D8] bg-white/80 text-xs font-medium text-[#171717]">
                        <td className="px-4 tabular-nums">{formatDateTime(sa.timestamp)}</td>
                        <td className="px-4">{formatReadableLocation(sa.branchId, sa.branchName)}</td>
                        <td className="px-4">{sa.auditedBy}</td>
                        <td className="px-4 text-right tabular-nums">{sa.totalExpected}</td>
                        <td className="px-4 text-right font-bold text-emerald-700 tabular-nums">{sa.matchedCount}</td>
                        <td className="px-4 text-right font-bold text-rose-700 tabular-nums">{sa.missingImeis?.length || 0}</td>
                        <td className="px-4 text-right font-bold text-amber-700 tabular-nums">{sa.unrecordedImeis?.length || 0}</td>
                        <td className="px-4 text-right text-[11px] text-[#646464]">Cloud record</td>
                      </tr>
                    ))}
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
