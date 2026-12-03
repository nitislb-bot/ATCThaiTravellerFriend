import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { db, auth } from '../firebase';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export async function logAction(action: string, path?: string, details?: string, userName?: string) {
  // Disabling logs to Firestore to save write quota
  /*
  try {
    const user = auth.currentUser;
    if (!user) return;

    await addDoc(collection(db, 'systemLogs'), {
      uid: user.uid,
      userEmail: user.email || 'unknown',
      userName: userName || user.displayName || 'Unnamed User',
      action,
      path: path || null,
      details: details || null,
      timestamp: serverTimestamp()
    });
  } catch (err) {
    console.error('Logging failed:', err);
  }
  */
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

const QUOTA_STORAGE_KEY = 'atc_firestore_write_quota_pt_date';

function getPacificDateKey(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

let writeQuotaExceeded = (() => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(QUOTA_STORAGE_KEY) === getPacificDateKey();
    }
  } catch {
    // Ignore storage access errors
  }
  return false;
})();

export function isQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error || '');
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as any).code) : '';
  return (
    code === 'resource-exhausted' ||
    msg.includes('Quota exceeded') ||
    msg.includes('resource-exhausted')
  );
}

export function isWriteQuotaExceeded(): boolean {
  return writeQuotaExceeded;
}

export function markWriteQuotaExceeded(detail?: unknown) {
  writeQuotaExceeded = true;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(QUOTA_STORAGE_KEY, getPacificDateKey());
    }
  } catch {
    // Ignore storage access errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('firestore-quota-exceeded', { detail }));
  }
}

export function clearWriteQuotaFlag() {
  writeQuotaExceeded = false;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(QUOTA_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

// Observe Firestore SDK background WriteStream logs so the UI immediately switches
// to read-only mode even when Firestore holds a write promise in backoff.
if (typeof window !== 'undefined') {
  const w = window as unknown as { __atcConsoleQuotaPatched?: boolean };
  if (!w.__atcConsoleQuotaPatched) {
    w.__atcConsoleQuotaPatched = true;
    const origConsoleError = console.error.bind(console);
    console.error = (...args: any[]) => {
      try {
        const joined = args.map((a) => (typeof a === 'string' ? a : a?.message || String(a || ''))).join(' ');
        if (joined.includes('resource-exhausted') || joined.includes('Quota limit exceeded') || joined.includes('Free daily write units')) {
          markWriteQuotaExceeded(joined);
        }
      } catch {
        // Ignore observer errors
      }
      origConsoleError(...args);
    };
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errorMessage = error instanceof Error ? error.message : String(error);
  
  if (errorMessage.includes('Missing or insufficient permissions')) {
    console.warn("Session potentially expired or unauthorized access.");
  }

  const errInfo: FirestoreErrorInfo = {
    error: errorMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  
  if (isQuotaError(error)) {
    markWriteQuotaExceeded(errInfo);
  }
  
  throw new Error(JSON.stringify(errInfo));
}
