import { initializeApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  getFirestore,
  type Firestore
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

/**
 * Shared Firebase configuration pointing directly to the existing `mobile-town` project
 * used by the Android application (`com.mkcom.mobicart`).
 *
 * Web App Registration Note:
 * In Firebase Console -> Project Settings -> Your apps -> Add Web App (`mobile-town`),
 * register the Web App and set `VITE_FIREBASE_APP_ID` (and optional measurementId) in `.env.local`
 * if your web API restrictions enforce a specific web `appId`.
 */
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDyeHyzGIH36gDOlRHegu7YG5gB9jFYkZE',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'mobile-town.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'mobile-town',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'mobile-town.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '11231077194',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:11231077194:web:mobicartportal'
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  });
} catch {
  firestoreInstance = getFirestore(app);
}

export const auth = getAuth(app);
export const db = firestoreInstance;
export const storage = getStorage(app);
export default app;
