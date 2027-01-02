import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  GoogleAuthProvider,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  indexedDBLocalPersistence,
  browserPopupRedirectResolver,
  signInWithPopup,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  type Auth,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function createResilientAuth(): Auth {
  try {
    // Prefer localStorage persistence first to avoid @firebase/auth 1.13.x IndexedDB
    // 2.5s DB_TIMEOUT errors inside iframes, mobile WebViews, and strict browsers,
    // while gracefully falling back to IndexedDB, sessionStorage, or memory.
    return initializeAuth(app, {
      persistence: [
        browserLocalPersistence,
        indexedDBLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    // Already initialized (e.g. during module reload)
    return getAuth(app);
  }
}

export const auth = createResilientAuth();

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.addScope('email');
googleAuthProvider.addScope('profile');
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export function formatAuthError(err: unknown, context: 'google' | 'email' | 'reset'): string {
  const anyErr = err as { code?: string; message?: string; customData?: { originalError?: { message?: string } } };
  const code = anyErr?.code || '';
  const detail = anyErr?.customData?.originalError?.message || '';

  switch (code) {
    case 'auth/operation-not-allowed':
    case 'auth/password-login-disabled':
      return 'Email/Password sign-in is disabled for this Firebase project. Enable it in Firebase Console → Authentication → Sign-in method → Email/Password.';
    case 'auth/unauthorized-domain':
      return `This domain (${window.location.hostname}) is not authorized in Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before finishing. Please try again.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in window is already open. Complete or close it and try again.';
    case 'auth/email-already-in-use':
      return 'An account already exists with this email. Switch to Sign In or reset your password.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials or use Forgot Password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network request failed while reaching Google/Firebase. Check your connection or firewall and try again.';
    case 'auth/internal-error': {
      const hint =
        context === 'google'
          ? 'Ensure popups, third-party cookies for firebaseapp.com, and scripts from apis.google.com are not blocked by your browser or ad blocker, or try opening the app in a standalone tab.'
          : 'Check that your browser is not blocking identitytoolkit.googleapis.com and that Email/Password is enabled in Firebase Console.';
      return `Authentication error (auth/internal-error)${detail ? `: ${detail}` : ''}. ${hint}`;
    }
    default: {
      const raw = err instanceof Error ? err.message : 'Authentication failed.';
      return raw.replace(/^Firebase:\s*/i, '');
    }
  }
}

export const signInWithGoogle = () =>
  signInWithPopup(auth, googleAuthProvider, browserPopupRedirectResolver);

export async function registerWithEmail(fullName: string, email: string, password: string) {
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  if (fullName.trim()) {
    try {
      await updateProfile(credential.user, { displayName: fullName.trim() });
    } catch (profileErr) {
      // Account creation succeeded; profile name will still sync via backend/fallback
      console.warn('Could not update display name right after signup:', profileErr);
    }
  }
  return credential;
}

export const loginWithEmail = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email, password);

export const requestPasswordReset = (email: string) =>
  sendPasswordResetEmail(auth, email);

export const logOut = () => signOut(auth);

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
