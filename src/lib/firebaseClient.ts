/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { getApp, getApps, initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import {
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getFirestore, serverTimestamp, setDoc } from 'firebase/firestore';
import { encryptVaultJson } from './e2eeCrypto';
import { registerClientAppCheck } from './secureApiClient';

// Public Firebase Web App configuration for mintmarket1
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyD3vkXS2jgYL6PaxJ3iFJXBP3o5uvNFrRU',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'mintmarket1.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'mintmarket1',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'mintmarket1.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '235083914014',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:235083914014:web:5d934ae6adeee432e0070f',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-653PEMW99Y',
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Initialize App Check if site key is configured
if (typeof window !== 'undefined') {
  const siteKey = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env
    ?.VITE_FIREBASE_APPCHECK_SITE_KEY;
  if (siteKey) {
    try {
      const appCheck = initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(siteKey),
        isTokenAutoRefreshEnabled: true,
      });
      registerClientAppCheck(appCheck);
    } catch (err) {
      console.warn('Firebase App Check initialization failed:', err);
    }
  }
}

/**
 * Sync authenticated user profile to Firestore `/users/{uid}`.
 * Sensitive profile metadata is vaulted with AES-256-GCM encryption.
 */
export async function syncUserProfile(user: User): Promise<void> {
  try {
    const userRef = doc(db, 'users', user.uid);
    let encryptedVault = null;
    try {
      encryptedVault = await encryptVaultJson({
        secretMaterial: `USER_VAULT:${user.uid}`,
        contextId: user.uid,
        data: {
          email: user.email ?? '',
          photoURL: user.photoURL ?? '',
          lastSyncedAt: new Date().toISOString(),
        },
      });
    } catch {
      encryptedVault = null;
    }

    await setDoc(
      userRef,
      {
        userId: user.uid,
        displayName: user.displayName || user.email?.split('@')[0] || 'Collector',
        ...(encryptedVault ? { encryptedVault } : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Could not sync user profile to Firestore:', err);
  }
}

let redirectConsumedPromise: Promise<User | null> | null = null;
export async function consumeGoogleRedirectSignIn(): Promise<User | null> {
  if (typeof window === 'undefined') return null;
  if (!redirectConsumedPromise) {
    redirectConsumedPromise = getRedirectResult(auth)
      .then(async (result) => {
        if (result?.user) {
          await syncUserProfile(result.user);
          return result.user;
        }
        return null;
      })
      .catch(() => null);
  }
  return redirectConsumedPromise;
}

if (typeof window !== 'undefined') {
  void consumeGoogleRedirectSignIn();
}

export async function signInWithGoogle(): Promise<User | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    await syncUserProfile(result.user);
    return result.user;
  } catch (err: unknown) {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/cancelled-popup-request'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  void syncUserProfile(result.user);
  return result.user;
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName?.trim()) {
    await updateProfile(result.user, { displayName: displayName.trim() });
  }
  void syncUserProfile(result.user);
  return result.user;
}

export async function logOut(): Promise<void> {
  await signOut(auth);
}

export { onAuthStateChanged, type User };
