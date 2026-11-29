import { registerPlugin } from '@capacitor/core';

export interface ZenoxNativeAuthPluginInterface {
  isAvailable(): Promise<{ available: boolean }>;
  startWebAuthSession(options: {
    url: string;
    callbackScheme?: string;
    ephemeral?: boolean;
  }): Promise<{ url: string }>;
}

const ZenoxNativeAuth = registerPlugin<ZenoxNativeAuthPluginInterface>('ZenoxNativeAuth');

export const IOS_AUTH_CALLBACK_URL = 'io.zenox.app://auth-callback';
const WEB_AUTH_ORIGIN_KEY = 'zenox_web_auth_origin';

const ENV_WEB_URL =
  ((typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PUBLIC_WEB_URL) ||
    '').trim();

export const DEFAULT_WEB_AUTH_ORIGIN = ENV_WEB_URL || 'https://zenoxyz.vercel.app';

export function normalizeWebOrigin(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getWebAuthOrigin(): string {
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem(WEB_AUTH_ORIGIN_KEY);
    if (saved) {
      const normalized = normalizeWebOrigin(saved);
      if (normalized) return normalized;
    }
  }
  return normalizeWebOrigin(DEFAULT_WEB_AUTH_ORIGIN) || 'https://zenoxyz.vercel.app';
}

export function setWebAuthOrigin(url: string): string | null {
  const normalized = normalizeWebOrigin(url);
  if (!normalized) return null;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(WEB_AUTH_ORIGIN_KEY, normalized);
  }
  return normalized;
}

export interface NativeGoogleAuthPayload {
  idToken: string;
  accessToken: string;
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  nonce: string;
}

export function generateAuthNonce(): string {
  const bytes = new Uint8Array(12);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function buildNativeGoogleAuthRelayUrl(options: {
  webOrigin: string;
  nonce: string;
  callbackUrl?: string;
  customClientId?: string;
  withCalendarScopes?: boolean;
}): string {
  const baseOrigin = normalizeWebOrigin(options.webOrigin) || DEFAULT_WEB_AUTH_ORIGIN;
  const url = new URL(baseOrigin);
  url.searchParams.set('zenox_app_auth', '1');
  url.searchParams.set('callback', options.callbackUrl || IOS_AUTH_CALLBACK_URL);
  url.searchParams.set('nonce', options.nonce);
  if (options.withCalendarScopes) {
    url.searchParams.set('scope', 'calendar');
  }
  if (options.customClientId?.trim()) {
    url.searchParams.set('client_id', options.customClientId.trim());
  }
  return url.toString();
}

export function buildRelaySuccessRedirectUrl(
  callbackUrl: string,
  payload: NativeGoogleAuthPayload
): string {
  const baseCallback = callbackUrl.startsWith('io.zenox.app://')
    ? callbackUrl
    : IOS_AUTH_CALLBACK_URL;
  const params = new URLSearchParams();
  if (payload.idToken) params.set('id_token', payload.idToken);
  if (payload.accessToken) params.set('access_token', payload.accessToken);
  if (payload.uid) params.set('uid', payload.uid);
  if (payload.email) params.set('email', payload.email);
  if (payload.displayName) params.set('name', payload.displayName);
  if (payload.photoURL) params.set('photo', payload.photoURL);
  if (payload.nonce) params.set('nonce', payload.nonce);
  return `${baseCallback.split('#')[0]}#${params.toString()}`;
}

export function parseNativeGoogleAuthCallbackUrl(
  rawUrl: string,
  expectedNonce?: string
): {
  success: boolean;
  payload?: NativeGoogleAuthPayload;
  error?: string;
} {
  if (!rawUrl) {
    return { success: false, error: 'Không nhận được URL phản hồi từ Google.' };
  }

  let hashParams = new URLSearchParams();
  let searchParams = new URLSearchParams();

  try {
    const parsed = new URL(rawUrl);
    if (parsed.hash && parsed.hash.startsWith('#')) {
      hashParams = new URLSearchParams(parsed.hash.slice(1));
    }
    searchParams = parsed.searchParams;
  } catch {
    const hashIdx = rawUrl.indexOf('#');
    if (hashIdx >= 0) {
      hashParams = new URLSearchParams(rawUrl.slice(hashIdx + 1));
    }
  }

  const getParam = (key: string): string =>
    (hashParams.get(key) || searchParams.get(key) || '').trim();

  const remoteError = getParam('error');
  if (remoteError) {
    return { success: false, error: remoteError };
  }

  const nonce = getParam('nonce');
  if (expectedNonce && nonce !== expectedNonce) {
    return {
      success: false,
      error: 'Phiên xác thực Google không khớp mã bảo mật (nonce mismatch). Vui lòng thử lại.',
    };
  }

  const idToken = getParam('id_token');
  const accessToken = getParam('access_token');
  const email = getParam('email').toLowerCase();
  const displayName = getParam('name') || (email ? email.split('@')[0] : 'Google User');
  const photoURL = getParam('photo') || null;
  const uid = getParam('uid');

  if (!idToken && !accessToken) {
    return {
      success: false,
      error: 'Web Relay không trả về mã xác thực Google. Vui lòng thử đăng nhập lại.',
    };
  }

  return {
    success: true,
    payload: {
      idToken,
      accessToken,
      uid,
      email,
      displayName,
      photoURL,
      nonce,
    },
  };
}

/**
 * Native iOS App (.ipa) Google Sign-In via Apple ASWebAuthenticationSession + Web Relay.
 * Opens secure Safari auth sheet -> completes Google OAuth on HTTPS Web origin ->
 * returns credentials via io.zenox.app://auth-callback -> exchanges into Firebase Auth.
 */
export async function signInWithGoogleViaNativeAppRelay(options?: {
  webOrigin?: string;
  customClientId?: string;
  withCalendarScopes?: boolean;
}): Promise<{
  success: boolean;
  error?: string;
  user?: {
    uid: string;
    email: string | null;
    displayName: string | null;
    photoURL: string | null;
  };
  accessToken?: string;
  firebaseUid?: string;
}> {
  try {
    const bridgeReady = await Promise.race([
      ZenoxNativeAuth.isAvailable()
        .then((r) => Boolean(r?.available))
        .catch(() => false),
      new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), 2500)),
    ]);

    if (!bridgeReady) {
      return {
        success: false,
        error:
          'Plugin Google Safari trên bản App iOS này chưa sẵn sàng hoặc đang là bản .ipa cũ. Hãy cài file .ipa mới nhất hoặc đăng nhập bằng Email & Mật khẩu (vẫn đồng bộ Cloud với Web).',
      };
    }

    const activeOrigin = options?.webOrigin
      ? setWebAuthOrigin(options.webOrigin) || getWebAuthOrigin()
      : getWebAuthOrigin();
    const nonce = generateAuthNonce();
    const relayUrl = buildNativeGoogleAuthRelayUrl({
      webOrigin: activeOrigin,
      callbackUrl: IOS_AUTH_CALLBACK_URL,
      nonce,
      customClientId: options?.customClientId,
      withCalendarScopes: options?.withCalendarScopes,
    });

    const result = await ZenoxNativeAuth.startWebAuthSession({
      url: relayUrl,
      callbackScheme: 'io.zenox.app',
      ephemeral: false,
    });

    const parsed = parseNativeGoogleAuthCallbackUrl(result?.url, nonce);
    if (!parsed.success || !parsed.payload) {
      return { success: false, error: parsed.error || 'Đăng nhập Google thất bại.' };
    }

    // Give iOS WKWebView a brief beat to thaw network sockets after ASWebAuthenticationSession closes.
    await new Promise((resolve) => window.setTimeout(resolve, 250));

    const { signInWithGoogleTokensInFirebase } = await import('./auth');
    const attemptFirebaseSignIn = () =>
      Promise.race([
        signInWithGoogleTokensInFirebase(
          parsed.payload!.idToken || null,
          parsed.payload!.accessToken || null
        ),
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error('FIREBASE_TOKEN_TIMEOUT')), 10000)
        ),
      ]);

    let fbUser: {
      uid: string;
      email: string | null;
      displayName: string | null;
      photoURL: string | null;
    } | null = null;

    try {
      fbUser = await attemptFirebaseSignIn();
    } catch {
      await new Promise((resolve) => window.setTimeout(resolve, 450));
      try {
        fbUser = await attemptFirebaseSignIn();
      } catch (retryErr: any) {
        // If Firebase network stalled temporarily right after Safari resume but Google + Relay
        // already verified email & UID, allow immediate entry and finish Firebase link in background.
        if (parsed.payload.email && parsed.payload.uid) {
          if (typeof sessionStorage !== 'undefined') {
            try {
              sessionStorage.setItem(
                'zenox_pending_fb_google_cred',
                JSON.stringify({
                  idToken: parsed.payload.idToken || null,
                  accessToken: parsed.payload.accessToken || null,
                })
              );
            } catch {}
          }
          return {
            success: true,
            user: {
              uid: parsed.payload.uid,
              email: parsed.payload.email,
              displayName: parsed.payload.displayName || null,
              photoURL: parsed.payload.photoURL,
            },
            accessToken: parsed.payload.accessToken || '',
            firebaseUid: parsed.payload.uid,
          };
        }
        throw new Error(
          retryErr?.message && retryErr.message !== 'FIREBASE_TOKEN_TIMEOUT'
            ? retryErr.message
            : 'Xác thực Firebase quá thời gian chờ sau khi quay lại từ Safari. Vui lòng thử lại hoặc kiểm tra mạng.'
        );
      }
    }

    return {
      success: true,
      user: {
        uid: fbUser.uid || parsed.payload.uid,
        email: fbUser.email || parsed.payload.email || null,
        displayName: fbUser.displayName || parsed.payload.displayName || null,
        photoURL: fbUser.photoURL || parsed.payload.photoURL,
      },
      accessToken: parsed.payload.accessToken || '',
      firebaseUid: fbUser.uid,
    };
  } catch (err: any) {
    const code = err?.code || '';
    const msg = String(err?.message || err || '');
    if (code === 'AUTH_CANCELLED' || msg.includes('AUTH_CANCELLED')) {
      return {
        success: false,
        error: 'Bạn đã hủy cửa sổ đăng nhập Google trên iPhone.',
      };
    }
    return {
      success: false,
      error:
        msg ||
        'Không thể mở phiên đăng nhập Google qua Safari. Hãy kiểm tra mạng hoặc URL Web Relay trong phần nâng cao.',
    };
  }
}
