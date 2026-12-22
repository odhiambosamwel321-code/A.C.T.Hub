import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = (() => {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
})();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatUserFacingError(error: unknown): string {
  if (!error) return 'An unexpected error occurred.';
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed.error) {
      if (parsed.error.toLowerCase().includes('permission')) {
        return `Access denied for ${parsed.operationType ?? 'action'} on ${parsed.path ?? 'resource'}. Please confirm your role or contact an admin.`;
      }
      if (parsed.error.toLowerCase().includes('quota')) {
        return 'Daily Firestore quota exceeded. Quota resets at midnight Pacific time.';
      }
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  if (raw.toLowerCase().includes('permission')) {
    return 'You do not have permission to perform this action.';
  }
  if (raw.toLowerCase().includes('popup-closed-by-user')) {
    return 'Sign-in window was closed before completing authentication.';
  }
  if (raw.toLowerCase().includes('popup-blocked')) {
    return 'Pop-up was blocked by your browser. Please allow pop-ups for this site and try again.';
  }
  if (raw.toLowerCase().includes('client is offline') || raw.toLowerCase().includes('unavailable')) {
    return 'Cannot reach Cloud Firestore right now. Check your internet connection or firewall/ad-blocker and retry.';
  }
  return raw;
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    // permission-denied means Firestore IS reachable and rules are actively enforcing access
    if (code === 'permission-denied' || msg.includes('permission')) {
      return;
    }
    if (msg.includes('the client is offline') || code === 'unavailable') {
      console.warn(
        'Cloud Firestore could not be reached right now (network, proxy, or browser extension blocking firestore.googleapis.com).',
      );
      return;
    }
    if (code === 'invalid-argument' || msg.includes('invalid api key') || msg.includes('project')) {
      console.error('Please check your Firebase configuration.', error);
    }
  }
}
