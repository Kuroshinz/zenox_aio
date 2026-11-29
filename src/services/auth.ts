import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  browserLocalPersistence,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithCredential,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
  signOut,
} from 'firebase/auth';
import firebaseConfigJson from '../../firebase-applet-config.json';

export const CUSTOM_FIREBASE_CONFIG_KEY = 'zenox_custom_firebase_config';

function readCustomFirebaseConfig(): Partial<typeof firebaseConfigJson> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CUSTOM_FIREBASE_CONFIG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed.apiKey === 'string' && typeof parsed.projectId === 'string') {
      return {
        apiKey: String(parsed.apiKey).trim(),
        authDomain:
          typeof parsed.authDomain === 'string' && parsed.authDomain.trim()
            ? parsed.authDomain.trim()
            : `${String(parsed.projectId).trim()}.firebaseapp.com`,
        projectId: String(parsed.projectId).trim(),
        storageBucket:
          typeof parsed.storageBucket === 'string' && parsed.storageBucket.trim()
            ? parsed.storageBucket.trim()
            : `${String(parsed.projectId).trim()}.firebasestorage.app`,
        messagingSenderId:
          typeof parsed.messagingSenderId === 'string' ? parsed.messagingSenderId.trim() : '',
        appId: typeof parsed.appId === 'string' ? parsed.appId.trim() : '',
      };
    }
  } catch {}
  return {};
}

const customFb = readCustomFirebaseConfig();

const envConfig = {
  apiKey:
    customFb.apiKey ||
    (import.meta.env?.VITE_FIREBASE_API_KEY as string | undefined) ||
    firebaseConfigJson.apiKey,
  authDomain:
    customFb.authDomain ||
    (import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) ||
    firebaseConfigJson.authDomain,
  projectId:
    customFb.projectId ||
    (import.meta.env?.VITE_FIREBASE_PROJECT_ID as string | undefined) ||
    firebaseConfigJson.projectId,
  storageBucket: customFb.storageBucket || firebaseConfigJson.storageBucket,
  messagingSenderId: customFb.messagingSenderId || firebaseConfigJson.messagingSenderId,
  appId:
    customFb.appId ||
    (import.meta.env?.VITE_FIREBASE_APP_ID as string | undefined) ||
    firebaseConfigJson.appId,
};

export function getActiveFirebaseProjectInfo(): { projectId: string; isCustom: boolean } {
  return {
    projectId: envConfig.projectId,
    isCustom: Boolean(customFb.projectId),
  };
}

export function saveCustomFirebaseConfig(rawJson: string): { ok: boolean; error?: string; projectId?: string } {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed.apiKey !== 'string' || typeof parsed.projectId !== 'string') {
      return {
        ok: false,
        error: 'JSON Firebase phải chứa tối thiểu apiKey và projectId.',
      };
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_FIREBASE_CONFIG_KEY, JSON.stringify(parsed));
    }
    return { ok: true, projectId: String(parsed.projectId).trim() };
  } catch {
    return { ok: false, error: 'Định dạng JSON cấu hình Firebase không hợp lệ.' };
  }
}

export function clearCustomFirebaseConfig(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(CUSTOM_FIREBASE_CONFIG_KEY);
  }
}

function isCapacitorNativeRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.() || window.location.protocol === 'capacitor:');
}

const app = getApps().length > 0 ? getApp() : initializeApp(envConfig);
// On Capacitor iOS WKWebView, indexedDBLocalPersistence frequently deadlocks after
// returning from ASWebAuthenticationSession; browserLocalPersistence avoids the hang cleanly.
export const auth = (() => {
  if (isCapacitorNativeRuntime()) {
    try {
      return initializeAuth(app, {
        persistence: browserLocalPersistence,
      });
    } catch {
      return getAuth(app);
    }
  }
  return getAuth(app);
})();

// Keep initial sign-in strictly to standard identity scopes (openid/email/profile) so Google
// does not block login with unverified-app warnings. Calendar scopes are requested on Calendar Sync.
const provider = new GoogleAuthProvider();
const calendarProvider = new GoogleAuthProvider();
calendarProvider.addScope('https://www.googleapis.com/auth/calendar.events');
calendarProvider.addScope('https://www.googleapis.com/auth/calendar.readonly');

const REAL_TOKEN_KEY = 'gcal_real_access_token';
const TOKEN_EXPIRY_KEY = 'gcal_real_token_expires_at';

let cachedAccessToken: string | null = null;

export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

/** Check if the stored Google access token has passed its expiration time */
export const isTokenExpired = (): boolean => {
  if (typeof window === 'undefined') return false;
  const expiryStr = localStorage.getItem(TOKEN_EXPIRY_KEY);
  if (!expiryStr) return false;
  const expiresAt = parseInt(expiryStr, 10);
  if (Number.isNaN(expiresAt)) return false;
  return Date.now() >= expiresAt;
};

/** Store a token obtained through Google Identity Services / OAuth with 2-minute safety buffer */
export const setAccessToken = (token: string, expiresInSeconds: number = 3600) => {
  cachedAccessToken = token;
  if (typeof window !== 'undefined') {
    localStorage.setItem(REAL_TOKEN_KEY, token);
    const expiresAt = Date.now() + Math.max(60, expiresInSeconds - 120) * 1000;
    localStorage.setItem(TOKEN_EXPIRY_KEY, String(expiresAt));
  }
};

/** Clear cached token both from memory and localStorage without logging out user profile */
export const clearAccessToken = () => {
  cachedAccessToken = null;
  if (typeof window !== 'undefined') {
    localStorage.removeItem(REAL_TOKEN_KEY);
    localStorage.removeItem(TOKEN_EXPIRY_KEY);
  }
};

/** Synchronously check for stored token, auto-clearing stale tokens */
export const getStoredAccessTokenSync = (): string | null => {
  if (typeof window === 'undefined') return null;
  if (isTokenExpired()) {
    clearAccessToken();
    return null;
  }
  if (cachedAccessToken) return cachedAccessToken;
  const stored = localStorage.getItem(REAL_TOKEN_KEY);
  cachedAccessToken = stored || null;
  return cachedAccessToken;
};

/** Returns a real access token or null. Never returns an expired sentinel. */
export const getAccessToken = async (): Promise<string | null> => {
  return getStoredAccessTokenSync();
};

/** Check if there is currently an active, unexpired Google access token */
export const hasValidGoogleToken = (): boolean => {
  return Boolean(getStoredAccessTokenSync());
};

/**
 * Restore a previously authorized session. Preserves user profile locally even if
 * the Google Calendar token has expired, avoiding jarring cold-start 401 errors.
 */
export const initAuth = (
  onAuthSuccess?: (user: AppUser, token: string) => void,
  onAuthFailure?: () => void
) => {
  const savedUser = localStorage.getItem('gcal_active_user');
  const savedToken = getStoredAccessTokenSync();

  if (savedUser) {
    try {
      const parsed = JSON.parse(savedUser) as AppUser;
      if (parsed?.email) {
        if (savedToken) {
          cachedAccessToken = savedToken;
          if (onAuthSuccess) onAuthSuccess(parsed, savedToken);
        } else {
          // Token expired or not present, but user profile is safely remembered locally
          if (onAuthSuccess) onAuthSuccess(parsed, '');
        }
      } else {
        if (onAuthFailure) onAuthFailure();
      }
    } catch {
      localStorage.removeItem('gcal_active_user');
      clearAccessToken();
      if (onAuthFailure) onAuthFailure();
    }
  } else if (onAuthFailure) {
    onAuthFailure();
  }

  return onAuthStateChanged(auth, async (user: User | null) => {
    if (!user) return;
    const token = cachedAccessToken || getStoredAccessTokenSync();

    const appUser: AppUser = {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      photoURL: user.photoURL,
    };
    if (onAuthSuccess) onAuthSuccess(appUser, token || '');
  });
};

/**
 * Firebase Google popup sign-in.
 */
export const googleSignIn = async (
  withCalendarScopes: boolean = false
): Promise<{ user: AppUser; accessToken: string; idToken: string }> => {
  const activeProvider = withCalendarScopes ? calendarProvider : provider;
  activeProvider.setCustomParameters({
    prompt: withCalendarScopes ? 'consent select_account' : 'select_account',
  });

  const popupPromise = signInWithPopup(auth, activeProvider).then((result) => {
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || '';
    const idToken = credential?.idToken || '';

    if (accessToken) {
      setAccessToken(accessToken, 3600);
    }
    const appUser: AppUser = {
      uid: result.user.uid,
      email: result.user.email,
      displayName: result.user.displayName,
      photoURL: result.user.photoURL,
    };

    return { user: appUser, accessToken, idToken };
  });

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return popupPromise;
  }

  return new Promise<{ user: AppUser; accessToken: string; idToken: string }>((resolve, reject) => {
    let settled = false;
    let wentBackground = false;
    let returnTimer: number | null = null;
    let hardTimer: number | null = null;

    const cleanup = () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
      if (returnTimer !== null) window.clearTimeout(returnTimer);
      if (hardTimer !== null) window.clearTimeout(hardTimer);
    };

    const tryResolveFromAuth = async (): Promise<boolean> => {
      try {
        await auth.authStateReady();
      } catch {}
      const current = auth.currentUser;
      if (current?.email) {
        settled = true;
        cleanup();
        resolve({
          user: {
            uid: current.uid,
            email: current.email,
            displayName: current.displayName,
            photoURL: current.photoURL,
          },
          accessToken: getStoredAccessTokenSync() || '',
          idToken: '',
        });
        return true;
      }
      return false;
    };

    const handleVisibility = () => {
      if (settled) return;
      if (document.visibilityState === 'hidden') {
        wentBackground = true;
        if (returnTimer !== null) {
          window.clearTimeout(returnTimer);
          returnTimer = null;
        }
        return;
      }
      if (wentBackground && document.visibilityState === 'visible') {
        if (returnTimer !== null) window.clearTimeout(returnTimer);
        returnTimer = window.setTimeout(async () => {
          if (settled) return;
          const recovered = await tryResolveFromAuth();
          if (recovered || settled) return;
          settled = true;
          cleanup();
          const err: any = new Error(
            'Không nhận được phản hồi từ cửa sổ đăng nhập Google trên iPhone. Đang chuyển sang phương thức dự phòng...'
          );
          err.code = 'auth/popup-blocked';
          reject(err);
        }, 3500);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);

    hardTimer = window.setTimeout(async () => {
      if (settled) return;
      const recovered = await tryResolveFromAuth();
      if (recovered || settled) return;
      settled = true;
      cleanup();
      const err: any = new Error(
        'Cửa sổ đăng nhập Google quá thời gian phản hồi. Vui lòng thử lại hoặc dùng Email/Mật khẩu.'
      );
      err.code = 'auth/popup-closed-by-user';
      reject(err);
    }, 45000);

    popupPromise
      .then((res) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(res);
      })
      .catch((err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      });
  });
};

export const googleSignInRedirect = async (): Promise<void> => {
  provider.setCustomParameters({
    prompt: 'select_account',
  });
  await signInWithRedirect(auth, provider);
};

export const resolveGoogleRedirectResult = async (): Promise<{ user: AppUser; accessToken: string; idToken: string } | null> => {
  const result = await getRedirectResult(auth);
  if (!result?.user) return null;
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken || '';
  const idToken = credential?.idToken || '';
  if (accessToken) {
    setAccessToken(accessToken, 3600);
  }
  return {
    user: {
      uid: result.user.uid,
      email: result.user.email,
      displayName: result.user.displayName,
      photoURL: result.user.photoURL,
    },
    accessToken,
    idToken,
  };
};

/**
 * Exchange Google OAuth credentials (from Web Relay or GIS) into a real Firebase Auth session
 * so native iOS app and Web share the exact same Firebase UID & Firestore access.
 */
export const signInWithGoogleTokensInFirebase = async (
  idToken?: string | null,
  accessToken?: string | null
): Promise<AppUser> => {
  const cleanId = idToken?.trim() || null;
  const cleanAccess = accessToken?.trim() || null;
  if (!cleanId && !cleanAccess) {
    throw new Error('Thiếu Google credential token để xác thực Firebase.');
  }
  const credential = GoogleAuthProvider.credential(cleanId, cleanAccess);
  const result = await signInWithCredential(auth, credential);
  if (cleanAccess) {
    setAccessToken(cleanAccess, 3600);
  }
  return {
    uid: result.user.uid,
    email: result.user.email,
    displayName: result.user.displayName,
    photoURL: result.user.photoURL,
  };
};

export const registerWithFirebaseEmail = async (
  name: string,
  email: string,
  password: string
): Promise<AppUser> => {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (name.trim()) {
    await updateProfile(cred.user, { displayName: name.trim() }).catch(() => undefined);
  }
  return {
    uid: cred.user.uid,
    email: cred.user.email,
    displayName: name.trim() || cred.user.displayName,
    photoURL: cred.user.photoURL,
  };
};

export const loginWithFirebaseEmail = async (
  email: string,
  password: string
): Promise<AppUser> => {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return {
    uid: cred.user.uid,
    email: cred.user.email,
    displayName: cred.user.displayName,
    photoURL: cred.user.photoURL,
  };
};

export const sendFirebasePasswordReset = async (email: string): Promise<void> => {
  auth.languageCode = 'vi';
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
};

export const logout = async () => {
  try {
    await signOut(auth);
  } catch {}
  clearAccessToken();
  localStorage.removeItem('gcal_active_user');
};
