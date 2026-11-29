import React, { useEffect, useState } from 'react';
import { ShieldCheck, AlertCircle, CheckCircle2, ExternalLink, RefreshCw } from 'lucide-react';
import {
  googleSignIn,
  googleSignInRedirect,
  resolveGoogleRedirectResult,
} from '../../services/auth';
import {
  buildRelaySuccessRedirectUrl,
  IOS_AUTH_CALLBACK_URL,
  NativeGoogleAuthPayload,
} from '../../services/nativeGoogleAuth';

export const IosGoogleAuthRelay: React.FC = () => {
  const [status, setStatus] = useState<'ready' | 'authenticating' | 'redirecting' | 'error'>('ready');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [callbackDeepLink, setCallbackDeepLink] = useState<string | null>(null);
  const [authedEmail, setAuthedEmail] = useState<string | null>(null);

  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const callbackUrl = searchParams.get('callback') || IOS_AUTH_CALLBACK_URL;
  const nonce = searchParams.get('nonce') || '';
  const withCalendarScopes = searchParams.get('scope') === 'calendar';

  const finishAndReturnToApp = (payload: Omit<NativeGoogleAuthPayload, 'nonce'>) => {
    const deepLink = buildRelaySuccessRedirectUrl(callbackUrl, {
      ...payload,
      nonce,
    });
    setAuthedEmail(payload.email);
    setCallbackDeepLink(deepLink);
    setStatus('redirecting');
    window.setTimeout(() => {
      window.location.replace(deepLink);
    }, 180);
  };

  useEffect(() => {
    resolveGoogleRedirectResult()
      .then((res) => {
        if (res?.user?.email && (res.idToken || res.accessToken)) {
          finishAndReturnToApp({
            idToken: res.idToken || '',
            accessToken: res.accessToken || '',
            uid: res.user.uid,
            email: res.user.email,
            displayName: res.user.displayName || res.user.email.split('@')[0],
            photoURL: res.user.photoURL,
          });
        }
      })
      .catch((err: any) => {
        setStatus('error');
        setErrorMsg(err?.message || 'Không thể hoàn tất xác thực Google.');
      });
  }, []);

  const handleStartGoogleSignIn = async () => {
    setErrorMsg(null);
    setStatus('authenticating');

    try {
      const res = await googleSignIn(withCalendarScopes);
      if (!res?.user?.email || (!res.idToken && !res.accessToken)) {
        throw new Error('Google không trả về phiên đăng nhập hợp lệ. Vui lòng thử lại.');
      }
      finishAndReturnToApp({
        idToken: res.idToken || '',
        accessToken: res.accessToken || '',
        uid: res.user.uid,
        email: res.user.email,
        displayName: res.user.displayName || res.user.email.split('@')[0],
        photoURL: res.user.photoURL,
      });
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          await googleSignInRedirect();
          return;
        } catch (redirErr: any) {
          setStatus('error');
          setErrorMsg(redirErr?.message || 'Trình duyệt chặn đăng nhập Google.');
          return;
        }
      }
      if (code === 'auth/popup-closed-by-user') {
        setStatus('ready');
        setErrorMsg('Bạn đã đóng cửa sổ chọn tài khoản Google. Hãy bấm lại bên dưới.');
        return;
      }
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setStatus('error');
        setErrorMsg(
          `Tên miền ${host} chưa được thêm vào Firebase Authentication > Settings > Authorized domains.`
        );
        return;
      }
      setStatus('error');
      setErrorMsg(err?.message || 'Đăng nhập Google thất bại. Vui lòng thử lại.');
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[#060103] text-zinc-100 flex items-center justify-center p-5">
      <div className="w-full max-w-md rounded-3xl bg-[#0b0407] border border-white/15 p-6 sm:p-8 shadow-2xl space-y-5 text-center">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/25 text-rose-300 text-[11px] font-mono">
          <ShieldCheck className="w-3.5 h-3.5 text-rose-400" />
          <span>ZENOX iOS GOOGLE AUTH RELAY</span>
        </div>

        <div className="flex justify-center">
          <img src="/zenox-logo.png" alt="ZENOX" className="h-9 w-auto object-contain" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-lg font-bold text-white">
            Đăng nhập Google vào ứng dụng ZENOX
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Xác thực qua Google bằng Safari bảo mật của iPhone để đồng bộ toàn bộ Lịch, Việc làm, Tài chính và Thể hình với tài khoản Web.
          </p>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2 text-left">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {status === 'redirecting' && callbackDeepLink ? (
          <div className="space-y-3 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/35">
            <div className="flex items-center justify-center gap-2 text-emerald-300 text-sm font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              <span>Đã xác thực: {authedEmail}</span>
            </div>
            <p className="text-xs text-zinc-300">
              Đang chuyển phiên đăng nhập trở lại ứng dụng ZENOX...
            </p>
            <a
              href={callbackDeepLink}
              className="w-full py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <span>Mở lại ứng dụng ZENOX</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleStartGoogleSignIn}
            disabled={status === 'authenticating'}
            className="w-full py-3.5 px-5 rounded-2xl bg-white text-zinc-950 hover:bg-zinc-100 font-semibold text-sm flex items-center justify-center gap-2.5 shadow-lg transition-all cursor-pointer disabled:opacity-60"
          >
            {status === 'authenticating' ? (
              <RefreshCw className="w-4 h-4 animate-spin text-zinc-700" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
            )}
            <span>
              {status === 'authenticating' ? 'Đang mở Google...' : 'Tiếp tục bằng tài khoản Google'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
