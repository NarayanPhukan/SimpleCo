import { getApp, getApps, initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, signInWithPopup, signOut } from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env?.VITE_FIREBASE_API_KEY || 'AIzaSyCsC5EdTvkLVRL3rhwVLf-GwPDqKZb07o8',
  authDomain: import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN || 'babygurl-crochet-dev.firebaseapp.com',
  projectId: import.meta.env?.VITE_FIREBASE_PROJECT_ID || 'babygurl-crochet-dev',
  storageBucket: import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET || 'babygurl-crochet-dev.firebasestorage.app',
  messagingSenderId: import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID || '847852219630',
  appId: import.meta.env?.VITE_FIREBASE_APP_ID || '1:847852219630:web:e0079a8760c37f6e1957ff'
};

function getFirebaseAuthInstance() {
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  return getAuth(app);
}

/**
 * Prompts the user to pick a Google account via Firebase Auth popup
 * and returns their Firebase ID token + profile fields.
 */
export async function signInWithGooglePopup() {
  const auth = getFirebaseAuthInstance();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  const result = await signInWithPopup(auth, provider);
  const user = result.user;
  const idToken = await user.getIdToken();
  return {
    idToken,
    email: String(user.email || '').trim().toLowerCase(),
    name: user.displayName || '',
    photoURL: user.photoURL || ''
  };
}

export async function signOutFirebaseSession() {
  try {
    const auth = getFirebaseAuthInstance();
    await signOut(auth);
  } catch (_) {}
}

export function formatGoogleAuthError(err, fallback = 'Google sign-in could not be completed.') {
  const code = err?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in popup was closed before completing login.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Browser blocked the Google sign-in popup. Please allow popups and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return `Domain "${typeof window !== 'undefined' ? window.location.hostname : ''}" is not added in Firebase Authorized domains.`;
  }
  return err?.message || fallback;
}
