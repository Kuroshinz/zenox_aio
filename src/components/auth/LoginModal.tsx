import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  ShieldCheck,
  Mail,
  User,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  KeyRound,
  CheckCircle2,
  HeartPulse,
  Sparkles,
  Copy,
} from 'lucide-react';
import {
  loginZenoxAccount,
  registerZenoxAccount,
  loginWithGoogleAccount,
  completeGoogleRedirectLogin,
  setAccountSyncConsent,
  requestPasswordReset,
  resetLocalAccountPassword,
  ZenoxUser,
} from '../../services/zenoxAuth';
import { accountStorage } from '../../services/accountStorage';
import { getWebAuthOrigin, setWebAuthOrigin } from '../../services/nativeGoogleAuth';
import { formatDateString } from '../../utils/calendarUtils';
import { notifySuccess } from '../../utils/notify';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (user: ZenoxUser, syncGoogleCalendar?: boolean) => void;
  lang?: 'vi' | 'en';
  initialMode?: 'login' | 'register';
  standalone?: boolean;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  onLoginSuccess,
  lang = 'vi',
  initialMode = 'login',
  standalone = false,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Register fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Forgot password & account recovery fields
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotStep, setForgotStep] = useState<'email' | 'firebase_sent' | 'local_verify' | 'recovered'>('email');
  const [forgotMethod, setForgotMethod] = useState<'local_recovery_code' | 'local_legacy_identity'>('local_recovery_code');
  const [forgotVerificationValue, setForgotVerificationValue] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotNotice, setForgotNotice] = useState<string | null>(null);
  const [issuedRecoveryCode, setIssuedRecoveryCode] = useState<string | null>(null);
  const [recoveredUser, setRecoveredUser] = useState<ZenoxUser | null>(null);

  // Isolated status flags
  const [isSubmittingForm, setIsSubmittingForm] = useState(false);
  const [isSubmittingGoogle, setIsSubmittingGoogle] = useState(false);
  const [isSubmittingConsent, setIsSubmittingConsent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Onboarding Step: Prompt new user to enter real body biometrics (optional; required later to open Health tab)
  const [pendingUser, setPendingUser] = useState<ZenoxUser | null>(null);
  const [isAskingBiometrics, setIsAskingBiometrics] = useState(false);
  const [bioSex, setBioSex] = useState<'male' | 'female'>('male');
  const [bioAge, setBioAge] = useState('');
  const [bioHeightCm, setBioHeightCm] = useState('');
  const [bioWeightKg, setBioWeightKg] = useState('');
  const [bioGoal, setBioGoal] = useState<'cut' | 'maintain' | 'bulk'>('maintain');
  const [bioTargetWeightKg, setBioTargetWeightKg] = useState('');

  // Cinematic Authentication Handshake (2.2 seconds transition before entering workspace)
  const [isProcessing, setIsProcessing] = useState(false);
  const [processStep, setProcessStep] = useState(1);
  const [processPercent, setProcessPercent] = useState(25);
  const [processStatus, setProcessStatus] = useState('');
  const [showCustomGoogleId, setShowCustomGoogleId] = useState(false);
  const [customClientIdInput, setCustomClientIdInput] = useState(() =>
    typeof localStorage !== 'undefined' ? localStorage.getItem('gcal_custom_client_id') || '' : ''
  );
  const [showWebRelaySettings, setShowWebRelaySettings] = useState(false);
  const [webRelayOriginInput, setWebRelayOriginInput] = useState(() => getWebAuthOrigin());

  const isNativeIosApp =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() ||
        window.location.protocol === 'capacitor:'
    );

  const timersRef = useRef<number[]>([]);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);

  const clearHandshakeTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    if (errorMessage && errorBannerRef.current) {
      errorBannerRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [errorMessage]);

  useEffect(() => {
    setMode(initialMode);
    setErrorMessage(null);
    setIsSubmittingForm(false);
    setIsSubmittingGoogle(false);
    setIsSubmittingConsent(false);
    setPendingUser(null);
    setIsAskingBiometrics(false);
    setIsProcessing(false);
    setForgotStep('email');
    setForgotNotice(null);
    setForgotVerificationValue('');
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    setIssuedRecoveryCode(null);
    setRecoveredUser(null);
    clearHandshakeTimers();

    let cancelled = false;
    const hasPendingRedirect =
      !isNativeIosApp &&
      typeof sessionStorage !== 'undefined' &&
      sessionStorage.getItem('zenox_google_redirect_pending') === '1';

    if (isOpen && hasPendingRedirect) {
      setIsSubmittingGoogle(true);
      completeGoogleRedirectLogin()
        .then((res) => {
          if (cancelled) return;
          if (res.success && res.user) {
            void proceedWithAuthenticatedUser(res.user);
          } else if (res.error) {
            setErrorMessage(res.error);
          }
        })
        .finally(() => {
          if (!cancelled) setIsSubmittingGoogle(false);
        });
    }

    return () => {
      cancelled = true;
      clearHandshakeTimers();
    };
  }, [isOpen, initialMode, isNativeIosApp]);

  if (!isOpen) return null;

  const isAnySubmitting = isSubmittingForm || isSubmittingGoogle || isSubmittingConsent;

  const getPasswordStrength = (pass: string) => {
    if (!pass) return { score: 0, label: '', color: '' };
    let score = 0;
    if (pass.length >= 6) score++;
    if (pass.length >= 8) score++;
    if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score++;
    if (/\d/.test(pass) || /[^A-Za-z0-9]/.test(pass)) score++;

    if (score <= 1) return { score: 1, label: lang === 'vi' ? 'Yếu' : 'Weak', color: 'bg-rose-500 text-rose-400' };
    if (score === 2 || score === 3) return { score: 2, label: lang === 'vi' ? 'Khá' : 'Moderate', color: 'bg-amber-500 text-amber-400' };
    return { score: 3, label: lang === 'vi' ? 'Mạnh' : 'Strong', color: 'bg-emerald-500 text-emerald-400' };
  };

  const strength = getPasswordStrength(regPassword);

  /**
   * Cinematic Auth Handshake before launching Workspace
   */
  const startCinematicAuthHandshake = (user: ZenoxUser, syncAgreed: boolean = false) => {
    clearHandshakeTimers();
    setIsProcessing(true);
    setIsSubmittingForm(false);
    setIsSubmittingGoogle(false);
    setIsSubmittingConsent(false);
    setIsAskingBiometrics(false);
    setProcessStep(1);
    setProcessPercent(28);
    setProcessStatus(
      lang === 'vi'
        ? 'Xác thực tài khoản & khóa bảo mật...'
        : 'Verifying credentials & security keys...'
    );

    const t1 = window.setTimeout(() => {
      setProcessStep(2);
      setProcessPercent(68);
      setProcessStatus(
        lang === 'vi'
          ? 'Đang khởi tạo không gian cá nhân sạch hoàn toàn...'
          : 'Initializing clean personal workspace...'
      );
    }, 750);

    const t2 = window.setTimeout(() => {
      setProcessStep(3);
      setProcessPercent(100);
      setProcessStatus(
        lang === 'vi'
          ? `Khởi động ZENOX Workspace cho ${user.displayName}...`
          : `Launching ZENOX Workspace for ${user.displayName}...`
      );
    }, 1500);

    const t3 = window.setTimeout(() => {
      setIsProcessing(false);
      onLoginSuccess(user, syncAgreed);
    }, 2200);

    timersRef.current = [t1, t2, t3];
  };

  const hasAccountBiometrics = (uid: string): boolean => {
    try {
      const rawProfile = accountStorage.getItem('gcal_ctg_profile', uid);
      if (rawProfile) {
        const parsed = JSON.parse(rawProfile);
        if (parsed?.biometricsCompleted === true && Number(parsed?.heightCm) > 0) return true;
      }
      const rawBody = accountStorage.getItem('gcal_ctg_body_points', uid);
      if (rawBody) {
        const list = JSON.parse(rawBody);
        if (Array.isArray(list) && list.length > 0) return true;
      }
    } catch {}
    return false;
  };

  const ensureCleanEmptyCalendar = (uid: string, email?: string | null) => {
    setAccountSyncConsent(uid, email, 'declined');
    if (accountStorage.getItem('gcal_events', uid) === null) {
      accountStorage.setItem('gcal_events', JSON.stringify([]), uid);
    }
  };

  const proceedWithAuthenticatedUser = async (user: ZenoxUser) => {
    ensureCleanEmptyCalendar(user.uid, user.email);

    // Pre-hydrate cloud data from Firestore before checking biometrics gate (bounded by 3.5s
    // timeout so mobile networks never freeze LoginModal in a loading state).
    const fbUid = user.firebaseUid || (user.uid && !user.uid.startsWith('zenox-usr-') ? user.uid.replace(/^google-/, '') : undefined);
    if (fbUid) {
      try {
        const { auth } = await import('../../services/auth');
        if (auth.currentUser?.uid === fbUid) {
          const { hydrateLocalAccountFromFirestore } = await import('../../services/firestoreSync');
          await Promise.race([
            hydrateLocalAccountFromFirestore(fbUid, user.uid),
            new Promise<void>((resolve) => window.setTimeout(resolve, 3500)),
          ]);
        }
      } catch {
        // Offline / Firestore unavailable: continue with local vault cleanly
      }
    }

    if (hasAccountBiometrics(user.uid)) {
      startCinematicAuthHandshake(user, false);
      return;
    }

    setPendingUser(user);
    setErrorMessage(null);
    setIsAskingBiometrics(true);
  };

  const handleSaveInitialBiometrics = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingUser || isSubmittingConsent) return;
    setErrorMessage(null);

    const age = Number(bioAge);
    const heightCm = Number(bioHeightCm);
    const weightKg = Number(bioWeightKg);
    const targetWeight = bioTargetWeightKg ? Number(bioTargetWeightKg) : weightKg;

    if (!Number.isFinite(age) || age < 10 || age > 100) {
      setErrorMessage(lang === 'vi' ? 'Vui lòng nhập tuổi hợp lệ (10 – 100).' : 'Please enter a valid age (10 – 100).');
      return;
    }
    if (!Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250) {
      setErrorMessage(lang === 'vi' ? 'Vui lòng nhập chiều cao hợp lệ (100 – 250 cm).' : 'Please enter a valid height (100 – 250 cm).');
      return;
    }
    if (!Number.isFinite(weightKg) || weightKg < 25 || weightKg > 300) {
      setErrorMessage(lang === 'vi' ? 'Vui lòng nhập cân nặng hợp lệ (25 – 300 kg).' : 'Please enter a valid weight (25 – 300 kg).');
      return;
    }

    setIsSubmittingConsent(true);
    try {
      const todayStr = formatDateString(new Date());
      const ctgProfilePayload = {
        name: pendingUser.displayName,
        email: pendingUser.email,
        sex: bioSex,
        age: Math.round(age),
        heightCm: Math.round(heightCm * 10) / 10,
        goal: bioGoal,
        activity: 'moderate',
        targetWeightKg: Math.round(targetWeight * 10) / 10,
        targetBodyFatPct: bioSex === 'male' ? 15 : 22,
        stepGoal: 8000,
        biometricsCompleted: true,
      };
      accountStorage.setItem('gcal_ctg_profile', JSON.stringify(ctgProfilePayload), pendingUser.uid);
      accountStorage.setItem(
        'gcal_prod_health_profile',
        JSON.stringify({
          heightCm: ctgProfilePayload.heightCm,
          targetWeightKg: ctgProfilePayload.targetWeightKg,
          dailyWaterMl: 2500,
          dailySteps: 8000,
          dailySleepHours: 8,
        }),
        pendingUser.uid
      );
      accountStorage.setItem(
        'gcal_ctg_body_points',
        JSON.stringify([
          {
            id: `bp-init-${Date.now()}`,
            date: todayStr,
            weightKg: Math.round(weightKg * 10) / 10,
            bodyFatPct: 0,
            note: lang === 'vi' ? 'Chỉ số khởi tạo ban đầu' : 'Initial baseline metrics',
            createdAt: Date.now(),
          },
        ]),
        pendingUser.uid
      );
      startCinematicAuthHandshake(pendingUser, false);
    } catch (err: any) {
      setErrorMessage(err?.message || (lang === 'vi' ? 'Không thể lưu chỉ số.' : 'Could not save biometrics.'));
      setIsSubmittingConsent(false);
    }
  };

  const handleSkipBiometrics = () => {
    if (!pendingUser || isSubmittingConsent) return;
    setIsSubmittingConsent(true);
    ensureCleanEmptyCalendar(pendingUser.uid, pendingUser.email);
    startCinematicAuthHandshake(pendingUser, false);
  };

  const googleAttemptRef = useRef(0);

  const handleCancelGoogleSignIn = () => {
    googleAttemptRef.current += 1;
    setIsSubmittingGoogle(false);
    setErrorMessage(
      lang === 'vi'
        ? 'Đã hủy thao tác đăng nhập Google. Bạn có thể thử lại hoặc đăng nhập bằng Email & Mật khẩu bên dưới.'
        : 'Google sign-in cancelled. You can retry or sign in with Email & Password below.'
    );
  };

  const handleGoogleSignInClick = async (explicitClientId?: string) => {
    if (isAnySubmitting) return;
    setErrorMessage(null);
    setIsSubmittingGoogle(true);
    const attemptId = ++googleAttemptRef.current;

    const failsafeTimer = window.setTimeout(() => {
      if (googleAttemptRef.current !== attemptId) return;
      googleAttemptRef.current += 1;
      setIsSubmittingGoogle(false);
      setErrorMessage(
        lang === 'vi'
          ? 'Cửa sổ Google không phản hồi trên thiết bị này. Hãy bấm thử lại, mở trên Safari thường, hoặc dùng Email & Mật khẩu bên dưới.'
          : 'Google sign-in did not respond on this device. Please retry, use Safari, or sign in with Email & Password below.'
      );
    }, isNativeIosApp ? 120000 : 30000);

    try {
      const normalizedOrigin = isNativeIosApp ? setWebAuthOrigin(webRelayOriginInput) || undefined : undefined;
      const res = await loginWithGoogleAccount(explicitClientId, normalizedOrigin);
      if (googleAttemptRef.current !== attemptId) return;
      if (res.redirecting) {
        return;
      }
      if (res.success && res.user) {
        await proceedWithAuthenticatedUser(res.user);
      } else {
        setErrorMessage(res.error || (lang === 'vi' ? 'Đăng nhập Google thất bại.' : 'Google login failed.'));
      }
    } catch (err: any) {
      if (googleAttemptRef.current !== attemptId) return;
      setErrorMessage(err?.message || (lang === 'vi' ? 'Lỗi kết nối xác thực Google.' : 'Google authentication error.'));
    } finally {
      window.clearTimeout(failsafeTimer);
      if (googleAttemptRef.current === attemptId) {
        setIsSubmittingGoogle(false);
      }
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAnySubmitting) return;
    setErrorMessage(null);
    setIsSubmittingForm(true);

    try {
      const res = await loginZenoxAccount(loginEmail, loginPassword, rememberMe);
      if (res.success && res.user) {
        await proceedWithAuthenticatedUser(res.user);
      } else {
        setErrorMessage(res.error || (lang === 'vi' ? 'Đăng nhập thất bại.' : 'Login failed.'));
      }
    } catch (err: any) {
      setErrorMessage(err?.message || (lang === 'vi' ? 'Lỗi hệ thống xác thực.' : 'Authentication error.'));
    } finally {
      setIsSubmittingForm(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAnySubmitting) return;
    setErrorMessage(null);

    if (regPassword !== regConfirmPassword) {
      setErrorMessage(lang === 'vi' ? 'Mật khẩu xác nhận không khớp.' : 'Passwords do not match.');
      return;
    }

    setIsSubmittingForm(true);

    try {
      const res = await registerZenoxAccount(regName, regEmail, regPassword);
      if (res.success && res.user) {
        if (res.recoveryCode) {
          setIssuedRecoveryCode(res.recoveryCode);
        }
        await proceedWithAuthenticatedUser(res.user);
      } else {
        setErrorMessage(res.error || (lang === 'vi' ? 'Đăng ký thất bại.' : 'Registration failed.'));
      }
    } catch (err: any) {
      setErrorMessage(err?.message || (lang === 'vi' ? 'Lỗi hệ thống đăng ký.' : 'Registration error.'));
    } finally {
      setIsSubmittingForm(false);
    }
  };

  const copyRecoveryCodeToClipboard = (code: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => undefined);
      notifySuccess(
        lang === 'vi' ? 'Đã sao chép mã khôi phục' : 'Recovery code copied',
        code
      );
    }
  };

  const handleOpenForgotMode = () => {
    setErrorMessage(null);
    setForgotNotice(null);
    setForgotEmail((prev) => prev || loginEmail);
    setForgotStep('email');
    setForgotVerificationValue('');
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    setRecoveredUser(null);
    setMode('forgot');
  };

  const handleForgotEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAnySubmitting) return;
    setErrorMessage(null);
    setForgotNotice(null);
    setIsSubmittingForm(true);

    try {
      const res = await requestPasswordReset(forgotEmail);
      if (!res.success) {
        setErrorMessage(res.error || (lang === 'vi' ? 'Không thể khôi phục tài khoản.' : 'Recovery failed.'));
        return;
      }
      setForgotNotice(res.message || null);
      if (res.method === 'firebase_email') {
        setForgotStep('firebase_sent');
      } else {
        setForgotMethod(res.method === 'local_legacy_identity' ? 'local_legacy_identity' : 'local_recovery_code');
        setForgotStep('local_verify');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || (lang === 'vi' ? 'Lỗi khôi phục mật khẩu.' : 'Password recovery error.'));
    } finally {
      setIsSubmittingForm(false);
    }
  };

  const handleLocalResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAnySubmitting) return;
    setErrorMessage(null);

    if (forgotNewPassword !== forgotConfirmPassword) {
      setErrorMessage(lang === 'vi' ? 'Mật khẩu xác nhận không khớp.' : 'Passwords do not match.');
      return;
    }

    setIsSubmittingForm(true);
    try {
      const res = await resetLocalAccountPassword({
        email: forgotEmail,
        verificationValue: forgotVerificationValue,
        newPassword: forgotNewPassword,
      });
      if (!res.success || !res.user) {
        setErrorMessage(res.error || (lang === 'vi' ? 'Đặt lại mật khẩu thất bại.' : 'Reset failed.'));
        return;
      }
      setIssuedRecoveryCode(res.recoveryCode || null);
      setRecoveredUser(res.user);
      setLoginEmail(res.user.email);
      setForgotStep('recovered');
    } catch (err: any) {
      setErrorMessage(err?.message || (lang === 'vi' ? 'Không thể đặt lại mật khẩu.' : 'Could not reset password.'));
    } finally {
      setIsSubmittingForm(false);
    }
  };

  return (
    <div
      className={
        standalone
          ? 'min-h-dvh w-full flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] bg-[#060103] relative overflow-y-auto'
          : 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-3xl animate-in fade-in duration-200'
      }
    >
      {/* Background subtle radial glow */}
      <div className="fixed inset-0 pointer-events-none bg-[radial-gradient(ellipse_700px_500px_at_center,rgba(225,29,72,0.16),transparent_80%)]" />

      <div className="relative w-full max-w-md rounded-3xl bg-[#090306] border border-white/15 p-5 sm:p-8 shadow-[0_25px_90px_rgba(0,0,0,0.98),0_0_80px_rgba(225,29,72,0.22)] flex flex-col items-center select-none text-zinc-100 max-h-[92dvh] overflow-y-auto">
        {/* Close Button (Hidden in standalone app login or during processing) */}
        {!standalone && !isProcessing && !isAskingBiometrics && (
          <button
            type="button"
            onClick={onClose}
            disabled={isAnySubmitting}
            className="absolute top-5 right-5 p-2 rounded-full bg-white/[0.05] hover:bg-white/[0.12] text-zinc-400 hover:text-white transition-all cursor-pointer border border-white/10 disabled:opacity-50"
            title={lang === 'vi' ? 'Đóng' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* ========================================================= */}
        {/* VIEW 0: CINEMATIC CYBERNETIC AUTHENTICATION HUD OVERLAY   */}
        {/* ========================================================= */}
        {isProcessing ? (
          <div className="w-full py-6 flex flex-col items-center text-center animate-in fade-in zoom-in-95 duration-200">
            {/* Concentric Biometric Pulse Rings */}
            <div className="relative w-24 h-24 mb-5 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-2 border-sky-500/30 border-t-sky-400 animate-spin [animation-duration:2.5s]" />
              <div className="absolute inset-2 rounded-full border-2 border-rose-500/30 border-b-rose-400 animate-spin [animation-duration:1.8s] [animation-direction:reverse]" />
              <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-rose-500/25 to-sky-500/25 border border-white/25 flex items-center justify-center shadow-[0_0_25px_rgba(225,29,72,0.5)] backdrop-blur-md">
                <ShieldCheck className="w-7 h-7 text-rose-400 animate-pulse" />
              </div>
            </div>

            {/* ZENOX Brand Logo */}
            <img
              src="/zenox-logo.png"
              alt="ZENOX"
              className="h-8 w-auto object-contain filter drop-shadow-[0_0_16px_rgba(56,189,248,0.5)] mb-3"
            />

            {/* Stage Indicator & Progress */}
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-mono text-zinc-300 mb-3 shadow-sm">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>BƯỚC {processStep}/3</span>
              <span className="text-zinc-600">·</span>
              <span className="font-bold text-white tabular-nums">{processPercent}%</span>
            </div>

            {/* Dynamic Status Text */}
            <p className="text-xs sm:text-sm font-medium text-zinc-200 mb-5 min-h-[22px] font-mono animate-pulse">
              {processStatus}
            </p>

            {/* High-Tech Animated Progress Bar */}
            <div className="w-full max-w-xs h-2 rounded-full bg-white/10 border border-white/10 overflow-hidden p-0.5 shadow-inner">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-500 via-sky-400 to-emerald-400 transition-all duration-500 shadow-[0_0_12px_rgba(56,189,248,0.8)]"
                style={{ width: `${processPercent}%` }}
              />
            </div>

            <div className="mt-6 text-[10px] text-zinc-300 font-mono flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
              <span>Xác thực bảo mật SHA-256 · Thiết lập Workspace riêng</span>
            </div>
          </div>
        ) : isAskingBiometrics && pendingUser ? (
          /* ========================================================= */
          /* VIEW 1: STEP 2 - REAL USER BIOMETRICS ONBOARDING           */
          /* ========================================================= */
          <div className="w-full py-2 flex flex-col items-center text-center animate-in fade-in zoom-in-95 duration-200">
            <div className="w-14 h-14 mb-3 rounded-2xl bg-gradient-to-tr from-rose-500/20 via-pink-600/20 to-amber-500/20 border border-rose-500/40 flex items-center justify-center shadow-[0_0_25px_rgba(225,29,72,0.3)]">
              <HeartPulse className="w-7 h-7 text-rose-400" />
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/25 text-rose-300 text-[10px] font-mono tracking-widest uppercase mb-2">
              <Sparkles className="w-3 h-3 text-rose-400" />
              <span>{lang === 'vi' ? 'CHỈ SỐ CƠ THỂ CỦA BẠN' : 'YOUR BODY BIOMETRICS'}</span>
            </div>

            <h3 className="text-base sm:text-lg font-bold text-white mb-1.5">
              {lang === 'vi' ? `Thiết lập hồ sơ sinh trắc cho ${pendingUser.displayName}` : `Set up biometrics for ${pendingUser.displayName}`}
            </h3>

            <p className="text-xs text-zinc-300 leading-relaxed max-w-sm mb-4 px-1">
              {lang === 'vi'
                ? 'ZENOX không dùng dữ liệu giả. Nhập chỉ số thực tế để tính chuẩn BMR/TDEE và mở khóa phân hệ Sức khỏe (hoặc bỏ qua nếu chỉ dùng Lịch & Công việc trước).'
                : 'ZENOX never fills fake biometrics. Enter your real measurements to unlock Health & TDEE, or skip for now.'}
            </p>

            {issuedRecoveryCode && (
              <div className="w-full mb-4 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/35 text-left space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    {lang === 'vi' ? 'Mã khôi phục tài khoản của bạn' : 'Your account recovery key'}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyRecoveryCodeToClipboard(issuedRecoveryCode)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-[11px] font-medium text-amber-200 cursor-pointer transition-colors"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{lang === 'vi' ? 'Sao chép' : 'Copy'}</span>
                  </button>
                </div>
                <div className="font-mono text-sm font-bold tracking-widest text-white bg-black/40 border border-white/10 rounded-xl py-2 px-3 text-center select-all">
                  {issuedRecoveryCode}
                </div>
                <p className="text-[10px] text-zinc-300 leading-relaxed">
                  {lang === 'vi'
                    ? 'Hãy lưu lại mã này để tự đặt lại mật khẩu và khôi phục tài khoản khi cần.'
                    : 'Save this key safely to reset your password and recover your account anytime.'}
                </p>
              </div>
            )}

            {errorMessage && (
              <div className="w-full mb-3 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2 text-left">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSaveInitialBiometrics} className="w-full space-y-3 text-left">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {lang === 'vi' ? 'Giới tính' : 'Sex'}
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/10">
                    {(['male', 'female'] as const).map((sexVal) => (
                      <button
                        key={sexVal}
                        type="button"
                        onClick={() => setBioSex(sexVal)}
                        className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          bioSex === sexVal
                            ? 'bg-rose-600 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {sexVal === 'male' ? (lang === 'vi' ? 'Nam' : 'Male') : (lang === 'vi' ? 'Nữ' : 'Female')}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {lang === 'vi' ? 'Tuổi' : 'Age'} *
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    required
                    value={bioAge}
                    onChange={(e) => setBioAge(e.target.value)}
                    placeholder="22"
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-xs font-mono focus:outline-none focus:border-rose-500/60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {lang === 'vi' ? 'Chiều cao (cm)' : 'Height (cm)'} *
                  </label>
                  <input
                    type="number"
                    min={100}
                    max={250}
                    step="0.5"
                    required
                    value={bioHeightCm}
                    onChange={(e) => setBioHeightCm(e.target.value)}
                    placeholder="170"
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-xs font-mono focus:outline-none focus:border-rose-500/60"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {lang === 'vi' ? 'Cân nặng (kg)' : 'Weight (kg)'} *
                  </label>
                  <input
                    type="number"
                    min={25}
                    max={300}
                    step="0.1"
                    required
                    value={bioWeightKg}
                    onChange={(e) => setBioWeightKg(e.target.value)}
                    placeholder="65"
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-xs font-mono focus:outline-none focus:border-rose-500/60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {lang === 'vi' ? 'Mục tiêu' : 'Goal'}
                  </label>
                  <select
                    value={bioGoal}
                    onChange={(e) => setBioGoal(e.target.value as 'cut' | 'maintain' | 'bulk')}
                    className="w-full px-2.5 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white text-base sm:text-xs focus:outline-none focus:border-rose-500/60"
                  >
                    <option value="cut">{lang === 'vi' ? 'Giảm mỡ' : 'Fat Loss'}</option>
                    <option value="maintain">{lang === 'vi' ? 'Duy trì' : 'Maintain'}</option>
                    <option value="bulk">{lang === 'vi' ? 'Tăng cơ' : 'Muscle Gain'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {lang === 'vi' ? 'Mục tiêu (kg)' : 'Target (kg)'}
                  </label>
                  <input
                    type="number"
                    min={25}
                    max={300}
                    step="0.1"
                    value={bioTargetWeightKg}
                    onChange={(e) => setBioTargetWeightKg(e.target.value)}
                    placeholder={bioWeightKg || '65'}
                    className="w-full px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-xs font-mono focus:outline-none focus:border-rose-500/60"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-2">
                <button
                  type="submit"
                  disabled={isSubmittingConsent}
                  className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-rose-600 via-rose-500 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-[0_4px_25px_rgba(225,29,72,0.4)] transition-all cursor-pointer active:scale-[0.99] disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4 text-white" />
                  <span>
                    {isSubmittingConsent
                      ? lang === 'vi'
                        ? 'Đang lưu...'
                        : 'Saving...'
                      : lang === 'vi'
                        ? 'Lưu chỉ số & Vào ZENOX'
                        : 'Save Biometrics & Enter ZENOX'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isSubmittingConsent}
                  onClick={handleSkipBiometrics}
                  className="w-full py-2.5 px-4 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-zinc-400 hover:text-white font-medium text-xs transition-all cursor-pointer disabled:opacity-60"
                >
                  {lang === 'vi' ? 'Bỏ qua lúc này (Nhập sau khi mở tab Sức khỏe)' : 'Skip for now (Required when opening Health tab)'}
                </button>
              </div>
            </form>
          </div>
        ) : (
          /* ========================================================= */
          /* VIEW 2: STANDARD LOGIN & REGISTER FORMS                   */
          /* ========================================================= */
          <>
            <div className="flex flex-col items-center text-center mb-4 w-full">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/25 text-rose-300 text-[10px] font-mono tracking-widest uppercase mb-2 shadow-[0_0_15px_rgba(225,29,72,0.15)]">
                <ShieldCheck className="w-3.5 h-3.5 text-rose-400" />
                <span>ZENOX SECURE VAULT</span>
              </div>

              <div className="my-1.5 flex justify-center items-center">
                <img
                  src="/zenox-logo.png"
                  alt="ZENOX"
                  className="h-9 sm:h-10 w-auto object-contain filter drop-shadow-[0_0_20px_rgba(225,29,72,0.4)]"
                />
              </div>

              <p className="text-xs text-zinc-400 mt-1">
                {mode === 'login'
                  ? lang === 'vi'
                    ? 'Đăng nhập để vào không gian cá nhân của bạn'
                    : 'Sign in to access your personal workspace'
                  : mode === 'register'
                    ? lang === 'vi'
                      ? 'Tạo tài khoản cá nhân mới trên ZENOX'
                      : 'Create your personal ZENOX account'
                    : lang === 'vi'
                      ? 'Khôi phục mật khẩu để lấy lại tài khoản và dữ liệu của bạn'
                      : 'Recover your password and get back into your account'}
              </p>
            </div>

            {errorMessage && (
              <div
                ref={errorBannerRef}
                role="alert"
                className="w-full mb-4 p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex flex-col gap-2.5 animate-in fade-in duration-200 shadow-lg shadow-rose-950/30"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                  <span className="leading-relaxed flex-1">{errorMessage}</span>
                </div>
                {(errorMessage.includes('Authorized Domains') || errorMessage.includes('Client ID') || errorMessage.includes('Safari') || errorMessage.includes('Relay')) && (
                  <div className="pt-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {!isNativeIosApp && (
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof navigator !== 'undefined' && navigator.clipboard) {
                              navigator.clipboard.writeText(window.location.hostname || window.location.origin);
                              notifySuccess(
                                lang === 'vi' ? 'Đã sao chép tên miền' : 'Domain copied',
                                window.location.hostname || window.location.origin
                              );
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-mono text-white transition-colors cursor-pointer border border-white/15"
                        >
                          Sao chép domain ({typeof window !== 'undefined' ? (window.location.hostname || window.location.protocol) : ''})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setMode('register');
                          setErrorMessage(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-[11px] text-white font-medium transition-colors cursor-pointer"
                      >
                        Tạo tài khoản Email ngay
                      </button>
                      {isNativeIosApp ? (
                        <button
                          type="button"
                          onClick={() => setShowWebRelaySettings((v) => !v)}
                          className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-[11px] text-sky-200 font-medium transition-colors cursor-pointer border border-sky-400/30"
                        >
                          {lang === 'vi' ? 'Đổi URL Web Relay' : 'Change Web Relay URL'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowCustomGoogleId((v) => !v)}
                          className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-[11px] text-sky-200 font-medium transition-colors cursor-pointer border border-sky-400/30"
                        >
                          Dùng Client ID riêng
                        </button>
                      )}
                    </div>
                    {isNativeIosApp && showWebRelaySettings && (
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          type="url"
                          value={webRelayOriginInput}
                          onChange={(e) => setWebRelayOriginInput(e.target.value)}
                          placeholder="https://zenoxyz.vercel.app"
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/15 text-white text-base sm:text-[11px] font-mono outline-none focus:border-sky-400"
                        />
                        <button
                          type="button"
                          onClick={() => handleGoogleSignInClick()}
                          disabled={!webRelayOriginInput.trim() || isAnySubmitting}
                          className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer shrink-0"
                        >
                          Thử lại
                        </button>
                      </div>
                    )}
                    {!isNativeIosApp && showCustomGoogleId && (
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          type="text"
                          value={customClientIdInput}
                          onChange={(e) => setCustomClientIdInput(e.target.value)}
                          placeholder="xxxx.apps.googleusercontent.com"
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/15 text-white text-base sm:text-[11px] font-mono outline-none focus:border-sky-400"
                        />
                        <button
                          type="button"
                          onClick={() => handleGoogleSignInClick(customClientIdInput)}
                          disabled={!customClientIdInput.trim() || isAnySubmitting}
                          className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer shrink-0"
                        >
                          Thử lại
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="w-full space-y-4">
              {mode !== 'forgot' && (
                <>
                  {/* DIRECT GOOGLE SIGN-IN BUTTON */}
                  <div>
                    <button
                      type="button"
                      onClick={() => handleGoogleSignInClick()}
                      disabled={isAnySubmitting}
                      className="w-full py-3 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 hover:border-sky-500/40 text-white text-xs font-semibold flex items-center justify-center gap-2.5 transition-all duration-200 shadow-[0_4px_20px_rgba(0,0,0,0.5)] cursor-pointer group active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed"
                      title="Đăng nhập trực tiếp bằng tài khoản Google của bạn"
                    >
                      <svg className="w-4 h-4 shrink-0 transition-transform group-hover:scale-110" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                      </svg>
                      <span>
                        {isSubmittingGoogle
                          ? lang === 'vi'
                            ? 'Đang mở cửa sổ Google...'
                            : 'Opening Google Auth...'
                          : lang === 'vi'
                            ? 'Đăng nhập bằng tài khoản Google'
                            : 'Sign In with Google Account'}
                      </span>
                    </button>
                    {isSubmittingGoogle && (
                      <div className="mt-2 flex items-center justify-center">
                        <button
                          type="button"
                          onClick={handleCancelGoogleSignIn}
                          className="text-[11px] font-medium text-rose-400 hover:text-rose-300 underline underline-offset-2 cursor-pointer"
                        >
                          {lang === 'vi' ? 'Hủy / Đặt lại nút Google' : 'Cancel Google sign-in'}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="relative py-1">
                    <div className="flex items-center gap-3">
                      <div className="h-px bg-white/10 flex-1" />
                      <span className="text-[10px] text-zinc-400 font-mono tracking-widest uppercase">
                        {lang === 'vi' ? 'HOẶC TÀI KHOẢN TẠO TRÊN WEB' : 'OR WEB ACCOUNT'}
                      </span>
                      <div className="h-px bg-white/10 flex-1" />
                    </div>
                  </div>

                  <div className="flex rounded-2xl bg-white/[0.04] p-1 border border-white/10 w-full">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setErrorMessage(null);
                      }}
                      className={`flex-1 py-2 text-xs font-medium rounded-xl transition-all cursor-pointer ${
                        mode === 'login'
                          ? 'bg-white/10 text-white shadow-sm font-semibold'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {lang === 'vi' ? 'Đăng Nhập' : 'Sign In'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setErrorMessage(null);
                      }}
                      className={`flex-1 py-2 text-xs font-medium rounded-xl transition-all cursor-pointer ${
                        mode === 'register'
                          ? 'bg-white/10 text-white shadow-sm font-semibold'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {lang === 'vi' ? 'Đăng Ký' : 'Register'}
                    </button>
                  </div>
                </>
              )}

              {mode === 'login' && (
                <form onSubmit={handleLoginSubmit} className="w-full space-y-3.5">
                  <div className="relative">
                    <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-zinc-400">
                      <Mail className="w-4 h-4" />
                    </span>
                    <input
                      type="email"
                      required
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoComplete="email"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder={lang === 'vi' ? 'Email tài khoản của bạn' : 'Your account email'}
                      className="w-full pl-10 pr-4 py-3 sm:py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-xs placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/60 focus:ring-1 focus:ring-rose-500/40 transition-all font-mono"
                    />
                  </div>

                  <div className="relative">
                    <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-zinc-400">
                      <Lock className="w-4 h-4" />
                    </span>
                    <input
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder={lang === 'vi' ? 'Mật khẩu bảo mật' : 'Security password'}
                      className="w-full pl-10 pr-10 py-3 sm:py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-xs placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/60 focus:ring-1 focus:ring-rose-500/40 transition-all font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword(!showLoginPassword)}
                      className="absolute inset-y-0 right-3.5 flex items-center text-zinc-400 hover:text-white cursor-pointer"
                      title={showLoginPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    >
                      {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <label className="flex items-center gap-2 cursor-pointer text-zinc-300 hover:text-zinc-100 text-[11px]">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="rounded bg-white/10 border-white/20 text-rose-600 focus:ring-0 focus:ring-offset-0 cursor-pointer w-3.5 h-3.5"
                      />
                      <span>{lang === 'vi' ? 'Ghi nhớ đăng nhập' : 'Remember session'}</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleOpenForgotMode}
                      className="text-[11px] text-rose-400 hover:text-rose-300 font-medium cursor-pointer transition-colors"
                    >
                      {lang === 'vi' ? 'Quên mật khẩu?' : 'Forgot password?'}
                    </button>
                  </div>

                  <div className="pt-1">
                    <button
                      type="submit"
                      disabled={isAnySubmitting}
                      className="login-glass-submit-btn disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <span className="login-glass-submit-btn__title">
                        <span>
                          {isSubmittingForm
                            ? lang === 'vi'
                              ? 'Đang xác thực...'
                              : 'Authenticating...'
                            : lang === 'vi'
                              ? 'Đăng Nhập ZENOX Workspace'
                              : 'Sign In to ZENOX Workspace'}
                        </span>
                        <ArrowRight className="w-4 h-4 ml-1" />
                      </span>
                      <span className="login-glass-submit-btn__circle" aria-hidden="true" />
                    </button>
                  </div>
                </form>
              )}

              {mode === 'register' && (
                <form onSubmit={handleRegisterSubmit} className="w-full space-y-3">
                  <div className="relative">
                    <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-zinc-400">
                      <User className="w-4 h-4" />
                    </span>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder={lang === 'vi' ? 'Họ và tên của bạn' : 'Your full name'}
                      className="w-full pl-10 pr-4 py-3 sm:py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-xs placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/60 focus:ring-1 focus:ring-rose-500/40 transition-all"
                    />
                  </div>

                  <div className="relative">
                    <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-zinc-400">
                      <Mail className="w-4 h-4" />
                    </span>
                    <input
                      type="email"
                      required
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoComplete="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder={lang === 'vi' ? 'Email tài khoản mới' : 'New account email'}
                      className="w-full pl-10 pr-4 py-3 sm:py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-xs placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/60 focus:ring-1 focus:ring-rose-500/40 transition-all font-mono"
                    />
                  </div>

                  <div className="relative">
                    <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-zinc-400">
                      <Lock className="w-4 h-4" />
                    </span>
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoComplete="new-password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder={lang === 'vi' ? 'Mật khẩu (tối thiểu 6 ký tự)' : 'Password (min 6 characters)'}
                      className="w-full pl-10 pr-10 py-3 sm:py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-xs placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/60 focus:ring-1 focus:ring-rose-500/40 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword(!showRegPassword)}
                      className="absolute inset-y-0 right-3.5 flex items-center text-zinc-400 hover:text-white cursor-pointer"
                      title={showRegPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    >
                      {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {regPassword && (
                    <div className="space-y-1 px-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-zinc-500">Độ mạnh mật khẩu:</span>
                        <span className={`font-bold ${strength.color.split(' ')[1]}`}>{strength.label}</span>
                      </div>
                      <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden flex gap-0.5">
                        <div className={`h-full flex-1 transition-all ${strength.score >= 1 ? strength.color.split(' ')[0] : 'bg-transparent'}`} />
                        <div className={`h-full flex-1 transition-all ${strength.score >= 2 ? strength.color.split(' ')[0] : 'bg-transparent'}`} />
                        <div className={`h-full flex-1 transition-all ${strength.score >= 3 ? strength.color.split(' ')[0] : 'bg-transparent'}`} />
                      </div>
                    </div>
                  )}

                  <div className="relative">
                    <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-zinc-400">
                      <KeyRound className="w-4 h-4" />
                    </span>
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoComplete="new-password"
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder={lang === 'vi' ? 'Xác nhận lại mật khẩu' : 'Confirm password'}
                      className="w-full pl-10 pr-10 py-3 sm:py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-xs placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/60 focus:ring-1 focus:ring-rose-500/40 transition-all"
                    />
                    {regConfirmPassword && regConfirmPassword === regPassword && (
                      <span className="absolute inset-y-0 right-3.5 flex items-center text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" />
                      </span>
                    )}
                  </div>

                  <div className="pt-1">
                    <button
                      type="submit"
                      disabled={isAnySubmitting}
                      className="login-glass-submit-btn disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <span className="login-glass-submit-btn__title">
                        <span>
                          {isSubmittingForm
                            ? lang === 'vi'
                              ? 'Đang khởi tạo...'
                              : 'Creating...'
                            : lang === 'vi'
                              ? 'Khởi Tạo Tài Khoản'
                              : 'Create Account'}
                        </span>
                        <ArrowRight className="w-4 h-4 ml-1" />
                      </span>
                      <span className="login-glass-submit-btn__circle" aria-hidden="true" />
                    </button>
                  </div>
                </form>
              )}

              {mode === 'forgot' && (
                <div className="w-full space-y-3.5 animate-in fade-in duration-200">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setErrorMessage(null);
                      setForgotNotice(null);
                    }}
                    className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{lang === 'vi' ? 'Quay lại Đăng Nhập' : 'Back to Sign In'}</span>
                  </button>

                  {forgotNotice && (
                    <div className="p-3 rounded-2xl bg-sky-500/10 border border-sky-400/30 text-sky-200 text-xs leading-relaxed">
                      {forgotNotice}
                    </div>
                  )}

                  {forgotStep === 'email' && (
                    <form onSubmit={handleForgotEmailSubmit} className="w-full space-y-3.5">
                      <div className="relative">
                        <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-zinc-400">
                          <Mail className="w-4 h-4" />
                        </span>
                        <input
                          type="email"
                          required
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          autoComplete="email"
                          value={forgotEmail}
                          onChange={(e) => setForgotEmail(e.target.value)}
                          placeholder={lang === 'vi' ? 'Nhập email tài khoản cần lấy lại' : 'Account email to recover'}
                          className="w-full pl-10 pr-4 py-3 sm:py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-xs placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/60 focus:ring-1 focus:ring-rose-500/40 transition-all font-mono"
                        />
                      </div>

                      <p className="text-[11px] text-zinc-400 leading-relaxed px-0.5">
                        {lang === 'vi'
                          ? 'Tài khoản Cloud sẽ nhận email đặt lại mật khẩu. Tài khoản lưu cục bộ trên thiết bị sẽ xác minh qua Mã khôi phục (ZNX-...) hoặc Họ tên đã đăng ký.'
                          : 'Cloud accounts receive a reset email. Local accounts verify via recovery key or registered name.'}
                      </p>

                      <button
                        type="submit"
                        disabled={isAnySubmitting}
                        className="login-glass-submit-btn disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <span className="login-glass-submit-btn__title">
                          <span>
                            {isSubmittingForm
                              ? lang === 'vi'
                                ? 'Đang kiểm tra...'
                                : 'Checking...'
                              : lang === 'vi'
                                ? 'Tiếp Tục Khôi Phục Tài Khoản'
                                : 'Continue Account Recovery'}
                          </span>
                          <ArrowRight className="w-4 h-4 ml-1" />
                        </span>
                        <span className="login-glass-submit-btn__circle" aria-hidden="true" />
                      </button>
                    </form>
                  )}

                  {forgotStep === 'firebase_sent' && (
                    <div className="space-y-3 p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/30">
                      <div className="flex items-start gap-2.5 text-emerald-200 text-xs">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                        <div className="space-y-1">
                          <div className="font-semibold text-white">
                            {lang === 'vi' ? 'Đã gửi liên kết đặt lại mật khẩu' : 'Password reset link sent'}
                          </div>
                          <p className="text-[11px] text-zinc-300 leading-relaxed">
                            {lang === 'vi'
                              ? `Kiểm tra hộp thư ${forgotEmail} (kể cả Spam/Thư rác), bấm liên kết đổi mật khẩu mới rồi quay lại Đăng Nhập để khôi phục dữ liệu Cloud.`
                              : `Check ${forgotEmail} (including Spam), follow the reset link, then return to Sign In.`}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setLoginEmail(forgotEmail.trim().toLowerCase());
                            setMode('login');
                            setErrorMessage(null);
                          }}
                          className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer transition-colors"
                        >
                          {lang === 'vi' ? 'Quay lại Đăng Nhập' : 'Return to Sign In'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotMethod('local_recovery_code');
                            setForgotStep('local_verify');
                            setForgotNotice(null);
                            setErrorMessage(null);
                          }}
                          className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-zinc-200 text-[11px] font-medium cursor-pointer transition-colors"
                        >
                          {lang === 'vi' ? 'Dùng mã khôi phục' : 'Use recovery key'}
                        </button>
                      </div>
                    </div>
                  )}

                  {forgotStep === 'local_verify' && (
                    <form onSubmit={handleLocalResetSubmit} className="w-full space-y-3">
                      <div className="relative">
                        <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-zinc-400">
                          {forgotMethod === 'local_recovery_code' ? (
                            <KeyRound className="w-4 h-4" />
                          ) : (
                            <User className="w-4 h-4" />
                          )}
                        </span>
                        <input
                          type="text"
                          required
                          autoCapitalize={forgotMethod === 'local_recovery_code' ? 'characters' : 'words'}
                          autoCorrect="off"
                          spellCheck={false}
                          value={forgotVerificationValue}
                          onChange={(e) => setForgotVerificationValue(e.target.value)}
                          placeholder={
                            forgotMethod === 'local_recovery_code'
                              ? lang === 'vi'
                                ? 'Mã khôi phục (VD: ZNX-A1B2-C3D4)'
                                : 'Recovery code (e.g. ZNX-A1B2-C3D4)'
                              : lang === 'vi'
                                ? 'Họ và tên đã đăng ký tài khoản'
                                : 'Registered full name'
                          }
                          className={`w-full pl-10 pr-4 py-3 sm:py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-xs placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/60 focus:ring-1 focus:ring-rose-500/40 transition-all ${
                            forgotMethod === 'local_recovery_code' ? 'font-mono uppercase' : ''
                          }`}
                        />
                      </div>

                      <div className="relative">
                        <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-zinc-400">
                          <Lock className="w-4 h-4" />
                        </span>
                        <input
                          type={showForgotPassword ? 'text' : 'password'}
                          required
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          autoComplete="new-password"
                          value={forgotNewPassword}
                          onChange={(e) => setForgotNewPassword(e.target.value)}
                          placeholder={lang === 'vi' ? 'Mật khẩu mới (tối thiểu 6 ký tự)' : 'New password (min 6 chars)'}
                          className="w-full pl-10 pr-10 py-3 sm:py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-xs placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/60 focus:ring-1 focus:ring-rose-500/40 transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowForgotPassword(!showForgotPassword)}
                          className="absolute inset-y-0 right-3.5 flex items-center text-zinc-400 hover:text-white cursor-pointer"
                        >
                          {showForgotPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>

                      <div className="relative">
                        <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-zinc-400">
                          <KeyRound className="w-4 h-4" />
                        </span>
                        <input
                          type={showForgotPassword ? 'text' : 'password'}
                          required
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          autoComplete="new-password"
                          value={forgotConfirmPassword}
                          onChange={(e) => setForgotConfirmPassword(e.target.value)}
                          placeholder={lang === 'vi' ? 'Xác nhận mật khẩu mới' : 'Confirm new password'}
                          className="w-full pl-10 pr-10 py-3 sm:py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-white text-base sm:text-xs placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/60 focus:ring-1 focus:ring-rose-500/40 transition-all"
                        />
                        {forgotConfirmPassword && forgotConfirmPassword === forgotNewPassword && (
                          <span className="absolute inset-y-0 right-3.5 flex items-center text-emerald-400">
                            <CheckCircle2 className="w-4 h-4" />
                          </span>
                        )}
                      </div>

                      <div className="pt-1">
                        <button
                          type="submit"
                          disabled={isAnySubmitting}
                          className="login-glass-submit-btn disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          <span className="login-glass-submit-btn__title">
                            <span>
                              {isSubmittingForm
                                ? lang === 'vi'
                                  ? 'Đang đặt lại mật khẩu...'
                                  : 'Resetting...'
                                : lang === 'vi'
                                  ? 'Đặt Lại Mật Khẩu & Mở Khóa'
                                  : 'Reset Password & Unlock'}
                            </span>
                            <ArrowRight className="w-4 h-4 ml-1" />
                          </span>
                          <span className="login-glass-submit-btn__circle" aria-hidden="true" />
                        </button>
                      </div>
                    </form>
                  )}

                  {forgotStep === 'recovered' && recoveredUser && (
                    <div className="space-y-3 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-400/35">
                      <div className="flex items-start gap-2.5 text-emerald-200 text-xs">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                        <div className="space-y-1">
                          <div className="font-semibold text-white">
                            {lang === 'vi'
                              ? 'Khôi phục mật khẩu thành công!'
                              : 'Password recovered successfully!'}
                          </div>
                          <p className="text-[11px] text-zinc-300 leading-relaxed">
                            {lang === 'vi'
                              ? `Tài khoản ${recoveredUser.email} đã sẵn sàng với toàn bộ dữ liệu cũ.`
                              : `${recoveredUser.email} is ready with all existing data intact.`}
                          </p>
                        </div>
                      </div>

                      {issuedRecoveryCode && (
                        <div className="p-3 rounded-xl bg-black/40 border border-amber-400/30 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-semibold text-amber-300 uppercase tracking-wider">
                              {lang === 'vi' ? 'Mã khôi phục mới (lưu lại)' : 'New recovery code'}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyRecoveryCodeToClipboard(issuedRecoveryCode)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/30 text-[10px] text-amber-200 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>{lang === 'vi' ? 'Sao chép' : 'Copy'}</span>
                            </button>
                          </div>
                          <div className="font-mono text-sm font-bold tracking-widest text-white text-center select-all">
                            {issuedRecoveryCode}
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => proceedWithAuthenticatedUser(recoveredUser)}
                        className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-all"
                      >
                        <span>{lang === 'vi' ? 'Vào lại ZENOX Workspace ngay' : 'Enter ZENOX Workspace'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mt-5 pt-3 border-t border-white/[0.08] w-full flex flex-col items-center text-center space-y-1">
              <div className="text-[11px] font-mono text-zinc-400 font-semibold tracking-wider">
                Dev By Zenox Development
              </div>
              <div className="text-[10px] text-zinc-400 flex items-center gap-1.5 font-mono">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>Mã hóa bảo mật SHA-256</span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
