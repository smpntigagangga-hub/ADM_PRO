import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const db =
  firebaseConfig.firestoreDatabaseId &&
  firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);

export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'mursyidin66@admin.smp.belajar.id';
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;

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
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId ?? null,
          email: provider.email ?? null,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Mengubah pesan error Firestore (termasuk JSON dari handleFirestoreError)
 * menjadi pesan bahasa Indonesia yang ramah untuk guru/admin.
 */
export function formatFriendlyFirestoreError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  let extracted = raw;
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (typeof parsed.error === 'string' && parsed.error.length > 0) {
      extracted = parsed.error;
    }
  } catch {
    // bukan JSON terstruktur
  }

  const lower = extracted.toLowerCase();
  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return 'Kuota harian penyimpanan gratis Firestore sedang penuh. Coba lagi setelah reset harian (00:00 PT) atau kelola paket di Firebase Console.';
  }
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return 'Akses ditolak oleh aturan keamanan database. Pastikan akun Anda sudah disetujui Admin dan sesi login masih aktif.';
  }
  if (lower.includes('offline') || lower.includes('network')) {
    return 'Koneksi ke database Firebase terputus. Periksa sambungan internet Anda lalu coba lagi.';
  }
  if (lower.includes('not-found') || lower.includes('no document')) {
    return 'Data yang diminta tidak ditemukan atau sudah dihapus.';
  }
  return extracted || 'Terjadi gangguan saat mengakses database Firestore.';
}

let connectionCheckStarted = false;

export function testConnection(): void {
  if (connectionCheckStarted) return;
  connectionCheckStarted = true;
  void (async () => {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.toLowerCase().includes('the client is offline')
      ) {
        console.error('Please check your Firebase configuration.');
      }
    }
  })();
}

testConnection();
