import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { db } from '../firebase/config';
import {
  Collections,
  SecurityAuditEvent,
  SecurityAuditEventType,
  SecurityPolicyConfig,
  SessionStatus,
  StaffUser,
  UserSessionRecord
} from '../types/models';
import { normalizeRoleKey } from './rbac';

export const DEFAULT_SECURITY_POLICY: SecurityPolicyConfig = {
  id: 'policy',
  singleDeviceEnabled: true,
  otpEnabled: false,
  roleTimeoutsMinutes: {
    superAdmin: 0, // Till logout
    branchManager: 0, // Till logout
    salesPerson: 0 // Till logout
  },
  failedLoginMaxAttempts: 5,
  failedLoginLockoutMinutes: 15,
  passwordMinLength: 10,
  requireStrongPassword: true
};

export interface DeviceInfo {
  deviceType: 'Desktop' | 'Tablet' | 'Mobile';
  browserName: string;
  osName: string;
  deviceLabel: string;
}

export function detectDeviceInfo(): DeviceInfo {
  if (typeof navigator === 'undefined') {
    return { deviceType: 'Desktop', browserName: 'Browser', osName: 'Unknown OS', deviceLabel: 'Unknown OS / Browser' };
  }
  const ua = navigator.userAgent || '';

  let osName = 'Unknown OS';
  if (/Windows NT/i.test(ua)) osName = 'Windows';
  else if (/Mac OS X/i.test(ua) && !/iPhone|iPad/i.test(ua)) osName = 'macOS';
  else if (/Android/i.test(ua)) osName = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) osName = 'iOS';
  else if (/CrOS/i.test(ua)) osName = 'ChromeOS';
  else if (/Linux/i.test(ua)) osName = 'Linux';

  let browserName = 'Browser';
  if (/Edg\//i.test(ua)) browserName = 'Edge';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browserName = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browserName = 'Chrome';
  else if (/Firefox\//i.test(ua)) browserName = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browserName = 'Safari';

  let deviceType: 'Desktop' | 'Tablet' | 'Mobile' = 'Desktop';
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    deviceType = 'Tablet';
  } else if (/Mobile|iPhone|iPod|Android/i.test(ua)) {
    deviceType = 'Mobile';
  }

  return {
    deviceType,
    browserName,
    osName,
    deviceLabel: `${osName} / ${browserName}`
  };
}

export function getApproxLocationLabel(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz ? `Timezone: ${tz}` : '';
  } catch {
    return '';
  }
}

export function maskEmail(email?: string): string {
  const clean = String(email || '').trim();
  const [local, domain] = clean.split('@');
  if (!local || !domain) return clean || '-';
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}${'*'.repeat(Math.max(3, local.length - prefix.length))}@${domain}`;
}

export function maskPhoneNumber(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '-';
  const tail = digits.length >= 10 ? digits.slice(-10) : digits;
  if (tail.length <= 4) return tail;
  return `${'*'.repeat(tail.length - 4)}${tail.slice(-4)}`;
}

export function getRoleTimeoutMinutes(role: string | undefined, policy: SecurityPolicyConfig): number {
  const canonical = normalizeRoleKey(role);
  if (canonical === 'Super Admin') return Math.max(0, Number(policy.roleTimeoutsMinutes?.superAdmin) || 0);
  if (canonical === 'Branch Manager') return Math.max(0, Number(policy.roleTimeoutsMinutes?.branchManager) || 0);
  return Math.max(0, Number(policy.roleTimeoutsMinutes?.salesPerson) || 0);
}

export function generateSessionId(): string {
  const arr = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  return `SES-${Date.now().toString(36).toUpperCase()}-${hex.slice(0, 12).toUpperCase()}`;
}

const SESSION_KEY_PREFIX = 'mobicart_active_session_';
const LOCKOUT_KEY_PREFIX = 'mobicart_login_lock_';

export function getStoredLocalSessionId(uid: string): string {
  try {
    return localStorage.getItem(`${SESSION_KEY_PREFIX}${uid}`) || '';
  } catch {
    return '';
  }
}

export function setStoredLocalSessionId(uid: string, sessionId: string): void {
  try {
    localStorage.setItem(`${SESSION_KEY_PREFIX}${uid}`, sessionId);
  } catch {
    // ignore storage errors
  }
}

export function clearStoredLocalSessionId(uid: string): void {
  try {
    localStorage.removeItem(`${SESSION_KEY_PREFIX}${uid}`);
  } catch {
    // ignore storage errors
  }
}

interface LockoutRecord {
  attempts: number;
  lockUntil: number;
  lastAttemptAt: number;
}

function normalizeLockKey(identifier: string): string {
  return identifier.trim().toLowerCase().replace(/[^a-z0-9@._-]/g, '_');
}

export function getLoginLockoutRemainingMs(identifier: string): number {
  if (!identifier.trim()) return 0;
  try {
    const raw = localStorage.getItem(`${LOCKOUT_KEY_PREFIX}${normalizeLockKey(identifier)}`);
    if (!raw) return 0;
    const data = JSON.parse(raw) as LockoutRecord;
    if (!data.lockUntil || data.lockUntil <= Date.now()) return 0;
    return data.lockUntil - Date.now();
  } catch {
    return 0;
  }
}

export function recordFailedLoginAttempt(
  identifier: string,
  policy: SecurityPolicyConfig
): { attempts: number; lockedMs: number } {
  const key = `${LOCKOUT_KEY_PREFIX}${normalizeLockKey(identifier)}`;
  const maxAttempts = Math.max(3, Number(policy.failedLoginMaxAttempts) || 5);
  const baseLockMin = Math.max(1, Number(policy.failedLoginLockoutMinutes) || 15);
  let data: LockoutRecord = { attempts: 0, lockUntil: 0, lastAttemptAt: 0 };
  try {
    const raw = localStorage.getItem(key);
    if (raw) data = JSON.parse(raw) as LockoutRecord;
  } catch {
    data = { attempts: 0, lockUntil: 0, lastAttemptAt: 0 };
  }
  const now = Date.now();
  if (now - (data.lastAttemptAt || 0) > 60 * 60 * 1000) {
    data = { attempts: 0, lockUntil: 0, lastAttemptAt: now };
  }
  const attempts = (data.attempts || 0) + 1;
  let lockUntil = 0;
  if (attempts >= maxAttempts) {
    const multiplier = Math.min(4, Math.floor(attempts / maxAttempts));
    lockUntil = now + baseLockMin * multiplier * 60 * 1000;
  }
  try {
    localStorage.setItem(key, JSON.stringify({ attempts, lockUntil, lastAttemptAt: now }));
  } catch {
    // ignore storage errors
  }
  return { attempts, lockedMs: lockUntil > now ? lockUntil - now : 0 };
}

export function clearFailedLoginAttempts(identifier: string): void {
  try {
    localStorage.removeItem(`${LOCKOUT_KEY_PREFIX}${normalizeLockKey(identifier)}`);
  } catch {
    // ignore storage errors
  }
}

export function validateStrongPassword(
  password: string,
  policy: SecurityPolicyConfig = DEFAULT_SECURITY_POLICY
): { valid: boolean; errors: string[]; score: number; label: 'Weak' | 'Fair' | 'Strong' | 'Very Strong' } {
  const minLen = Math.max(10, Number(policy.passwordMinLength) || 10);
  const errors: string[] = [];
  let score = 0;

  if (password.length >= minLen) score++;
  else errors.push(`At least ${minLen} characters`);

  if (/[A-Z]/.test(password)) score++;
  else if (policy.requireStrongPassword) errors.push('One uppercase letter (A–Z)');

  if (/[a-z]/.test(password)) score++;
  else if (policy.requireStrongPassword) errors.push('One lowercase letter (a–z)');

  if (/[0-9]/.test(password)) score++;
  else if (policy.requireStrongPassword) errors.push('One number (0–9)');

  if (/[^A-Za-z0-9]/.test(password)) score++;
  else if (policy.requireStrongPassword) errors.push('One special character (!@#$%...)');

  const label = score >= 5 ? 'Very Strong' : score >= 4 ? 'Strong' : score >= 3 ? 'Fair' : 'Weak';
  return { valid: errors.length === 0, errors, score, label };
}

export function stripUndefinedFields<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

export async function appendSecurityAuditEvent(params: {
  eventType: SecurityAuditEventType;
  userId?: string;
  userName?: string;
  userEmail?: string;
  role?: string;
  branchId?: string;
  actorId?: string;
  actorName?: string;
  actorRole?: string;
  sessionId?: string;
  deviceLabel?: string;
  details: string;
}): Promise<void> {
  try {
    const id = `SEC-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const entry: SecurityAuditEvent = stripUndefinedFields({
      id,
      ...params,
      timestamp: Date.now()
    });
    await setDoc(doc(db, Collections.SECURITY_AUDIT_LOGS, id), entry);
  } catch (err) {
    console.warn('[SecurityAudit] Could not write audit event:', (err as Error).message);
  }
}

export function allowsDualDevice(role?: string): boolean {
  const canonical = normalizeRoleKey(role);
  return canonical === 'Super Admin' || canonical === 'Branch Manager';
}

export function getActiveWebSessionId(user: StaffUser): string {
  if (user.activeWebSessionId) return user.activeWebSessionId;
  // Legacy fallback: single activeSessionId created on web browser
  if (user.activeSessionId && !/android app/i.test(user.activeSessionBrowser || '')) {
    return user.activeSessionId;
  }
  return '';
}

export async function createOrReplaceUserSession(params: {
  user: StaffUser;
  branchName?: string;
  policy: SecurityPolicyConfig;
  replaceExistingSessionId?: string;
}): Promise<UserSessionRecord> {
  const { user, branchName, policy, replaceExistingSessionId } = params;
  const now = Date.now();
  const device = detectDeviceInfo();
  const approxLocation = getApproxLocationLabel();
  const newSessionId = generateSessionId();
  const timeoutMin = getRoleTimeoutMinutes(user.role, policy);
  const expiresAt = timeoutMin > 0 ? now + timeoutMin * 60 * 1000 : 0;

  let nextEpoch = 1;
  let displacedSessionId = '';

  const userRef = doc(db, Collections.USERS, user.id);
  const newSessionRef = doc(db, Collections.USER_SESSIONS, newSessionId);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    const data = snap.exists() ? (snap.data() as StaffUser) : user;
    if (data.accountBlocked || data.status === 'disabled' || data.status === 'rejected') {
      throw new Error('Your account has been blocked or deactivated. Contact the Super Admin.');
    }

    const dual = allowsDualDevice(data.role || user.role);
    const prevSessionId = dual
      ? getActiveWebSessionId(data)
      : data.activeSessionId || '';
    const prevEpoch = Number(data.sessionEpoch) || 0;
    nextEpoch = prevEpoch + 1;

    if (prevSessionId && prevSessionId !== newSessionId) {
      displacedSessionId = replaceExistingSessionId || prevSessionId;
      const oldRef = doc(db, Collections.USER_SESSIONS, displacedSessionId);
      const oldSnap = await tx.get(oldRef);
      if (oldSnap.exists()) {
        tx.update(oldRef, {
          status: 'Replaced by New Login' as SessionStatus,
          logoutAt: now,
          logoutReason: `Replaced by web login from ${device.deviceLabel}`
        });
      }
    }

    const sessionRecord: UserSessionRecord = stripUndefinedFields({
      id: newSessionId,
      userId: user.id,
      userName: user.name || user.email || 'User',
      userEmail: user.email || '',
      role: user.role || 'Sales Person',
      branchId: user.branchId || '',
      branchName: branchName || '',
      deviceType: device.deviceType,
      platform: 'web',
      browserName: device.browserName,
      osName: device.osName,
      deviceLabel: device.deviceLabel,
      approxLocation,
      loginAt: now,
      lastActivityAt: now,
      expiresAt,
      status: 'Active',
      sessionEpoch: nextEpoch
    });

    tx.set(newSessionRef, sessionRecord);
    tx.update(userRef, {
      activeSessionId: newSessionId,
      activeSessionDevice: device.deviceLabel,
      activeSessionBrowser: device.browserName,
      activeSessionLocation: approxLocation,
      activeSessionLoginAt: now,
      activeSessionLastActivityAt: now,
      activeWebSessionId: newSessionId,
      activeWebSessionDevice: device.deviceLabel,
      activeWebSessionLocation: approxLocation,
      activeWebSessionLoginAt: now,
      activeWebSessionLastActivityAt: now,
      sessionEpoch: nextEpoch,
      sessionExpiresAt: expiresAt,
      lastLoginAt: now
    });
  });

  setStoredLocalSessionId(user.id, newSessionId);

  if (displacedSessionId) {
    await appendSecurityAuditEvent({
      eventType: 'Previous Session Replaced',
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      role: user.role,
      branchId: user.branchId,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      sessionId: displacedSessionId,
      deviceLabel: device.deviceLabel,
      details: `Previous session ${displacedSessionId} was replaced by a new login from ${device.deviceLabel}.`
    });
    await appendSecurityAuditEvent({
      eventType: 'New Device Login',
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      role: user.role,
      branchId: user.branchId,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      sessionId: newSessionId,
      deviceLabel: device.deviceLabel,
      details: `Authorized login from ${device.deviceLabel} after terminating previous session.`
    });
  } else {
    await appendSecurityAuditEvent({
      eventType: 'Successful Login',
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      role: user.role,
      branchId: user.branchId,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      sessionId: newSessionId,
      deviceLabel: device.deviceLabel,
      details: `Signed in successfully from ${device.deviceLabel}.`
    });
  }

  return {
    id: newSessionId,
    userId: user.id,
    userName: user.name || user.email || 'User',
    userEmail: user.email || '',
    role: user.role || 'Sales Person',
    branchId: user.branchId || '',
    branchName: branchName || '',
    deviceType: device.deviceType,
    platform: 'web',
    browserName: device.browserName,
    osName: device.osName,
    deviceLabel: device.deviceLabel,
    approxLocation,
    loginAt: now,
    lastActivityAt: now,
    expiresAt,
    status: 'Active',
    sessionEpoch: nextEpoch
  };
}

export async function terminateUserSession(params: {
  userId: string;
  sessionId?: string;
  status: SessionStatus;
  reason: string;
  clearActiveIfMatches?: boolean;
}): Promise<void> {
  const { userId, sessionId, status, reason, clearActiveIfMatches = true } = params;
  const now = Date.now();
  const userRef = doc(db, Collections.USERS, userId);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    const data = snap.exists() ? (snap.data() as StaffUser) : null;
    const targetSessionId = sessionId || data?.activeSessionId || '';
    if (targetSessionId) {
      const sRef = doc(db, Collections.USER_SESSIONS, targetSessionId);
      const sSnap = await tx.get(sRef);
      if (sSnap.exists()) {
        tx.update(sRef, { status, logoutAt: now, logoutReason: reason });
      }
    }
    const patch: Record<string, unknown> = {};
    if (data && (!clearActiveIfMatches || !sessionId || data.activeWebSessionId === sessionId || (!data.activeWebSessionId && data.activeSessionId === sessionId))) {
      patch.activeWebSessionId = '';
      patch.activeWebSessionDevice = '';
      patch.activeWebSessionLocation = '';
      patch.activeWebSessionLastActivityAt = now;
    }
    if (data && (!clearActiveIfMatches || !sessionId || data.activeAndroidSessionId === sessionId)) {
      patch.activeAndroidSessionId = '';
      patch.activeAndroidSessionDevice = '';
      patch.activeAndroidSessionLocation = '';
      patch.activeAndroidSessionLastActivityAt = now;
    }
    if (data && (!clearActiveIfMatches || !sessionId || data.activeSessionId === sessionId)) {
      patch.activeSessionId = '';
      patch.activeSessionDevice = '';
      patch.activeSessionBrowser = '';
      patch.activeSessionLocation = '';
      patch.activeSessionLastActivityAt = now;
      patch.sessionExpiresAt = 0;
    }
    if (data && Object.keys(patch).length > 0) {
      patch.sessionEpoch = (Number(data.sessionEpoch) || 0) + 1;
      patch.lastLogoutReason = reason;
      tx.update(userRef, patch);
    }
  });
}

export async function revokeAllSessionsForUser(params: {
  targetUser: StaffUser;
  status: SessionStatus;
  reason: string;
}): Promise<number> {
  const { targetUser, status, reason } = params;
  const now = Date.now();
  const q = query(
    collection(db, Collections.USER_SESSIONS),
    where('userId', '==', targetUser.id),
    where('status', '==', 'Active')
  );
  const snap = await getDocs(q);
  const batch = writeBatch(db);
  snap.docs.forEach((d) => {
    batch.set(
      d.ref,
      { status, logoutAt: now, logoutReason: reason },
      { merge: true }
    );
  });
  batch.update(doc(db, Collections.USERS, targetUser.id), {
    activeSessionId: '',
    activeSessionDevice: '',
    activeSessionBrowser: '',
    activeSessionLocation: '',
    activeSessionLastActivityAt: now,
    activeWebSessionId: '',
    activeWebSessionDevice: '',
    activeWebSessionLocation: '',
    activeWebSessionLastActivityAt: now,
    activeAndroidSessionId: '',
    activeAndroidSessionDevice: '',
    activeAndroidSessionLocation: '',
    activeAndroidSessionLastActivityAt: now,
    sessionExpiresAt: 0,
    sessionEpoch: (Number(targetUser.sessionEpoch) || 0) + 1,
    lastLogoutReason: reason
  });
  await batch.commit();
  return snap.size;
}

export async function touchUserSessionActivity(
  userId: string,
  sessionId: string,
  expiresAt: number
): Promise<void> {
  if (!userId || !sessionId) return;
  const now = Date.now();
  try {
    await Promise.all([
      updateDoc(doc(db, Collections.USERS, userId), {
        activeSessionLastActivityAt: now,
        activeWebSessionLastActivityAt: now,
        sessionExpiresAt: expiresAt
      }),
      updateDoc(doc(db, Collections.USER_SESSIONS, sessionId), {
        lastActivityAt: now,
        expiresAt
      })
    ]);
  } catch {
    // non-fatal heartbeat failure
  }
}

export async function saveSecurityPolicyDoc(
  policy: SecurityPolicyConfig,
  actor: StaffUser
): Promise<void> {
  const payload: SecurityPolicyConfig = stripUndefinedFields({
    ...policy,
    id: 'policy',
    singleDeviceEnabled: true, // Always locked ON
    updatedAt: Date.now(),
    updatedBy: actor.name || actor.email || actor.id
  });
  await setDoc(doc(db, Collections.SECURITY_CONFIG, 'policy'), payload, { merge: true });
}
