import React, { useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Dumbbell,
  ShieldCheck,
  Smartphone,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { triggerHaptic } from '../utils/nativeBridge';

interface MobileAppIntroProps {
  onContinue: (authMode: 'login' | 'register') => void;
  lang?: 'vi' | 'en';
}

const APP_UTILITY_SLIDES = [
  {
    id: 'dock',
    badgeVi: 'TIỆN ÍCH TRÊN TAY',
    badgeEn: 'ONE-HANDED UTILITIES',
    titleVi: 'Thanh Liquid Glass nổi, thao tác 1 chạm',
    titleEn: 'Floating Liquid Glass bar built for one thumb',
    descVi:
      'Chuyển tức thì giữa Tổng quan, Lịch thông minh, Thể hình, Nhiệm vụ và Tài chính ngay dưới ngón tay cái kèm rung phản hồi Haptic.',
    descEn:
      'Switch between Overview, Calendar, Fitness, Tasks, and Finance effortlessly with crisp haptic feedback.',
    highlightsVi: ['Điều hướng nhanh Liquid Glass', 'Nhắc việc & Trợ lý AI ⌘K', 'Tối ưu màn hình iPhone & Tai thỏ'],
    highlightsEn: ['Floating Liquid Glass dock', 'Smart alerts & AI Copilot', 'iPhone safe-area optimized'],
    icon: Sparkles,
    accentClass: 'from-rose-500/25 via-fuchsia-500/15 to-transparent border-rose-400/35 text-rose-300',
  },
  {
    id: 'gym',
    badgeVi: 'PHÒNG GYM & DINH DƯỠNG',
    badgeEn: 'GYM & NUTRITION OFFLINE',
    titleVi: 'Đếm giờ nghỉ nền & Log bữa ăn siêu nhanh',
    titleEn: 'Background rest alerts & instant macro logging',
    descVi:
      'Hẹn giờ nghỉ giữa hiệp tự reo + rung ngay cả khi khóa màn hình, ghi set tập, InBody và Macro ngay cả khi phòng gym mất mạng.',
    descEn:
      'Rest timer alerts fire even when locked. Log sets, InBody, and macros 100% offline.',
    highlightsVi: ['Thông báo hết giờ nghỉ khi tắt màn hình', 'TDEE · Macro · Lộ trình CTG', 'Hoạt động mượt không cần mạng'],
    highlightsEn: ['Lock-screen rest notifications', 'TDEE · Macro · CTG Roadmap', 'Full offline vault support'],
    icon: Dumbbell,
    accentClass: 'from-sky-500/25 via-cyan-500/15 to-transparent border-sky-400/35 text-sky-300',
  },
  {
    id: 'sync',
    badgeVi: 'ĐỒNG BỘ & BẢO MẬT',
    badgeEn: 'SYNC & ACCOUNT RECOVERY',
    titleVi: 'Liên thông Web ↔ iPhone, không lo mất Acc',
    titleEn: 'Seamless Web ↔ iPhone sync & safe recovery',
    descVi:
      'Dùng chung 1 tài khoản Email để đồng bộ lịch và chỉ số giữa Web với App iPhone, kèm Mã khôi phục ZNX lấy lại tài khoản bất cứ lúc nào.',
    descEn:
      'Use one Email account across Web & iPhone with Cloud Sync and ZNX recovery keys.',
    highlightsVi: ['Đồng bộ đa thiết bị qua Cloud', 'Mã hóa SHA-256 trên máy', 'Quên mật khẩu khôi phục tức thì'],
    highlightsEn: ['Cross-device Cloud sync', 'Local SHA-256 protection', 'Instant password recovery'],
    icon: ShieldCheck,
    accentClass: 'from-emerald-500/25 via-teal-500/15 to-transparent border-emerald-400/35 text-emerald-300',
  },
] as const;

/**
 * Compact utility-first onboarding experience tailored strictly for the ZENOX Mobile App (.ipa / PWA).
 * Kept completely separate from the full desktop Web Landing Page.
 */
export const MobileAppIntro: React.FC<MobileAppIntroProps> = ({ onContinue, lang = 'vi' }) => {
  const [step, setStep] = useState(0);
  const current = APP_UTILITY_SLIDES[step];
  const Icon = current.icon;

  return (
    <div className="min-h-dvh w-full bg-[#060103] text-white flex flex-col justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] relative overflow-hidden">
      {/* Subtle ambient glow */}
      <div className="fixed inset-0 pointer-events-none bg-[radial-gradient(ellipse_600px_420px_at_50%_15%,rgba(225,29,72,0.18),transparent_75%)]" />

      {/* Top App Bar */}
      <div className="relative z-10 max-w-md w-full mx-auto flex items-center justify-between py-2">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/15 backdrop-blur-xl">
          <Smartphone className="w-3.5 h-3.5 text-rose-400" />
          <span className="text-[11px] font-mono font-semibold tracking-wider text-zinc-200">
            ZENOX APP · iOS
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onContinue('login');
          }}
          className="px-3 py-1.5 rounded-full text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 cursor-pointer transition-colors"
        >
          {lang === 'vi' ? 'Bỏ qua' : 'Skip'}
        </button>
      </div>

      {/* Main Compact Utility Showcase */}
      <div className="relative z-10 max-w-md w-full mx-auto my-auto py-4 space-y-5">
        <div className="flex flex-col items-center text-center space-y-2">
          <img
            src="/zenox-logo.png"
            alt="ZENOX"
            className="h-9 w-auto object-contain drop-shadow-[0_0_20px_rgba(225,29,72,0.45)]"
          />
          <p className="text-xs text-zinc-400 font-medium">
            {lang === 'vi'
              ? 'Không gian tiện ích cá nhân gọn nhẹ trên iPhone'
              : 'Your compact personal productivity & gym companion'}
          </p>
        </div>

        {/* Liquid Glass Utility Card */}
        <div className="liquid-glass-bar rounded-[28px] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] font-mono tracking-widest uppercase text-rose-200">
              <CalendarDays className="w-3 h-3 text-rose-400" />
              <span>{lang === 'vi' ? current.badgeVi : current.badgeEn}</span>
            </span>
            <span className="text-[11px] font-mono text-zinc-400">
              {step + 1} / {APP_UTILITY_SLIDES.length}
            </span>
          </div>

          <div
            className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${current.accentClass} border flex items-center justify-center shadow-lg`}
          >
            <Icon className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h2 className="text-xl font-bold tracking-tight text-white leading-snug">
              {lang === 'vi' ? current.titleVi : current.titleEn}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
              {lang === 'vi' ? current.descVi : current.descEn}
            </p>
          </div>

          <div className="space-y-2 pt-1">
            {(lang === 'vi' ? current.highlightsVi : current.highlightsEn).map((feat) => (
              <div
                key={feat}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/[0.05] border border-white/[0.08] text-xs text-zinc-200"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{feat}</span>
              </div>
            ))}
          </div>

          {/* Slide Dots + Quick Next */}
          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2">
              {APP_UTILITY_SLIDES.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  aria-label={`Slide ${idx + 1}`}
                  onClick={() => {
                    triggerHaptic('light');
                    setStep(idx);
                  }}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    idx === step ? 'w-7 bg-rose-500' : 'w-2 bg-white/25 hover:bg-white/40'
                  }`}
                />
              ))}
            </div>

            {step < APP_UTILITY_SLIDES.length - 1 ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setStep((s) => Math.min(APP_UTILITY_SLIDES.length - 1, s + 1));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer transition-colors"
              >
                <span>{lang === 'vi' ? 'Tiếp theo' : 'Next'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <span className="text-[11px] font-mono text-emerald-300">
                {lang === 'vi' ? 'Sẵn sàng trải nghiệm' : 'Ready to launch'}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="relative z-10 max-w-md w-full mx-auto space-y-2.5">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('medium');
            onContinue('login');
          }}
          className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-rose-600 via-rose-500 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_8px_28px_rgba(225,29,72,0.45)] active:scale-[0.99] transition-all cursor-pointer"
        >
          <span>{lang === 'vi' ? 'Đăng Nhập / Vào App Ngay' : 'Sign In & Open App'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onContinue('register');
          }}
          className="w-full py-3 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-zinc-200 hover:text-white font-semibold text-xs transition-all cursor-pointer"
        >
          {lang === 'vi' ? 'Chưa có tài khoản? Đăng Ký Mới' : 'New to ZENOX? Create Account'}
        </button>
      </div>
    </div>
  );
};
