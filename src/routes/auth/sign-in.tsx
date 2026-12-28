import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { GuestDataTransferModal } from "@/components/auth/GuestDataTransferModal";
import { useApp } from "@/lib/store";
import { useLang } from "@/lib/i18n";
import {
  signInWithEmail,
  signInWithGoogle,
  signInWithApple,
  checkPendingOAuthRedirect,
  validateEmail,
  isSafeRedirectUrl,
  isGoogleAuthConfigured,
  isAppleAuthConfigured,
} from "@/lib/authEngine";
import {
  inspectGuestData,
  type GuestDataInspectionResult,
  type GuestMigrationStrategy,
} from "@/lib/guestMigrationEngine";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  LogIn,
} from "lucide-react";

interface SignInSearchParams {
  redirect?: string;
}

export const Route = createFileRoute("/auth/sign-in")({
  validateSearch: (search: Record<string, unknown>): SignInSearchParams => ({
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Sign In — AYXA Planner" },
      {
        name: "description",
        content: "Sign in to your AYXA Planner account to access your routines, habits, and goals.",
      },
    ],
  }),
  component: SignInPage,
});

function SignInPage() {
  const { redirect } = useSearch({ from: "/auth/sign-in" });
  const { ready, state, signIn, applyGuestMigration } = useApp();
  const { t, lang } = useLang();
  const navigate = useNavigate();
  const isAr = lang === "ar";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Guest migration states
  const [guestInspection, setGuestInspection] = useState<GuestDataInspectionResult | null>(null);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [pendingUserData, setPendingUserData] = useState<{
    uid: string;
    email: string;
    name: string;
  } | null>(null);

  // If already authenticated and setupDone, redirect to destination; also handle pending OAuth redirect
  useEffect(() => {
    if (!ready) return;
    if (state.session && !state.user?.isGuest && state.setupDone) {
      const target = redirect && isSafeRedirectUrl(redirect) ? redirect : "/";
      navigate({ to: target, replace: true });
      return;
    }
    let cancelled = false;
    checkPendingOAuthRedirect().then((res) => {
      if (cancelled || !res.success || !res.user) return;
      const socialEmail = res.user.email || `oauth_${Date.now()}@ayxa.app`;
      signIn(socialEmail, `oauth_${res.provider || "google"}`);
      const target = redirect && isSafeRedirectUrl(redirect) ? redirect : "/";
      navigate({ to: target, replace: true });
    });
    return () => {
      cancelled = true;
    };
  }, [ready, state.session, state.user, state.setupDone, redirect, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    if (!validateEmail(cleanEmail)) {
      setError(t("invalidEmail"));
      return;
    }

    if (!password) {
      setError(isAr ? "يرجى كتابة كلمة المرور." : "Please enter your password.");
      return;
    }

    setLoading(true);

    try {
      const res = await signInWithEmail(cleanEmail, password);

      if (!res.success) {
        setLoading(false);
        setError(res.error ? (isAr ? res.error : res.errorEn || res.error) : t("errorOccurred"));
        return;
      }

      // Check if device holds prior guest data to offer migration
      const inspection = inspectGuestData(state);
      if (inspection.hasData) {
        setPendingUserData({
          uid: res.user?.uid || "usr_" + Date.now(),
          email: cleanEmail,
          name: res.user?.displayName || cleanEmail.split("@")[0],
        });
        setGuestInspection(inspection);
        setTransferModalOpen(true);
        setLoading(false);
        return;
      }

      // Sync state and navigate
      signIn(cleanEmail, password);
      setLoading(false);

      const target = redirect && isSafeRedirectUrl(redirect) ? redirect : "/";
      navigate({ to: target, replace: true });
    } catch (err: any) {
      setLoading(false);
      setError(err?.message || t("errorOccurred"));
    }
  };

  const handleSocialSignIn = async (provider: "google" | "apple") => {
    setError(null);
    setLoading(true);
    try {
      const res = provider === "google" ? await signInWithGoogle() : await signInWithApple();
      if (!res.success) {
        setLoading(false);
        if (res.error || res.errorEn) {
          setError(isAr ? (res.error || res.errorEn || null) : (res.errorEn || res.error || null));
        }
        return;
      }

      const socialEmail = res.user?.email || `${provider}_${Date.now()}@ayxa.app`;
      const socialName =
        res.user?.displayName ||
        socialEmail.split("@")[0] ||
        (isAr ? "جميلتي" : "Beautiful Soul");

      const inspection = inspectGuestData(state);
      if (inspection.hasData) {
        setPendingUserData({
          uid: res.user?.uid || "usr_" + Date.now(),
          email: socialEmail,
          name: socialName,
        });
        setGuestInspection(inspection);
        setTransferModalOpen(true);
        setLoading(false);
        return;
      }

      signIn(socialEmail, "oauth_" + provider);
      setLoading(false);
      const target = redirect && isSafeRedirectUrl(redirect) ? redirect : "/";
      navigate({ to: target, replace: true });
    } catch (err: any) {
      setLoading(false);
      setError(err?.message || t("errorOccurred"));
    }
  };

  const handleMigrationStrategy = (strategy: GuestMigrationStrategy) => {
    if (strategy === "cancel") {
      setTransferModalOpen(false);
      return;
    }

    if (pendingUserData) {
      applyGuestMigration(
        pendingUserData.uid,
        pendingUserData.email,
        pendingUserData.name,
        strategy
      );
    }

    setTransferModalOpen(false);
    const target = redirect && isSafeRedirectUrl(redirect) ? redirect : "/";
    navigate({ to: target, replace: true });
  };

  return (
    <AuthShell
      title={t("signInTitle")}
      subtitle={t("signInSubtitle")}
      showBack
      onBack={() => navigate({ to: "/welcome" })}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {/* Error Notification */}
        {error && (
          <div className="p-3 rounded-2xl bg-destructive/10 border border-destructive/25 flex items-start gap-2.5 text-xs text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span className="leading-snug">{error}</span>
          </div>
        )}

        {/* Email Field */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-foreground/90 block">
            {t("emailAddress")}
          </label>
          <div className="relative flex items-center">
            <Mail className="absolute ltr:left-3.5 rtl:right-3.5 h-4 w-4 text-muted-foreground pointer-events-none" />
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("emailPlaceholder")}
              className="w-full h-11 ltr:pl-10 rtl:pr-10 ltr:pr-4 rtl:pl-4 rounded-2xl bg-muted/40 border border-border/80 text-foreground text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all"
            />
          </div>
        </div>

        {/* Password Field */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-foreground/90">
              {t("password")}
            </label>
            <button
              type="button"
              onClick={() => navigate({ to: "/auth/forgot-password" })}
              className="text-[11px] text-primary font-medium hover:underline"
            >
              {t("forgotPasswordLink")}
            </button>
          </div>
          <div className="relative flex items-center">
            <Lock className="absolute ltr:left-3.5 rtl:right-3.5 h-4 w-4 text-muted-foreground pointer-events-none" />
            <input
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("passwordPlaceholder")}
              className="w-full h-11 ltr:pl-10 rtl:pr-10 ltr:pr-10 rtl:pl-10 rounded-2xl bg-muted/40 border border-border/80 text-foreground text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute ltr:right-3 rtl:left-3 text-muted-foreground hover:text-foreground transition-colors p-1"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={loading}
          className="w-full h-11 mt-2 rounded-2xl grad-theme text-white text-xs font-bold shadow-rose-sm hover:brightness-105 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
        >
          {loading ? (
            <span className="inline-block h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
          ) : (
            <>
              <LogIn className="h-4 w-4" />
              <span>{t("signInButton")}</span>
            </>
          )}
        </button>

        {/* Google & Apple Sign-In Buttons */}
        {(isGoogleAuthConfigured() || isAppleAuthConfigured()) && (
          <div className="pt-2 space-y-2.5">
            <div className="relative flex items-center justify-center my-1">
              <div className="w-full border-t border-border/60" />
              <span className="absolute bg-card px-2.5 text-[10px] font-semibold text-muted-foreground">
                {isAr ? "أو تسجيل الدخول عبر" : "or continue with"}
              </span>
            </div>

            {isGoogleAuthConfigured() && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleSocialSignIn("google")}
                className="w-full h-11 rounded-2xl bg-card border border-border/80 text-xs font-bold text-foreground flex items-center justify-center gap-2.5 hover:bg-muted/60 active:scale-[0.99] transition-all cursor-pointer shadow-2xs disabled:opacity-60"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                  <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z" />
                  <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z" />
                  <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
                </svg>
                <span>{t("continueWithGoogle")}</span>
              </button>
            )}

            {isAppleAuthConfigured() && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleSocialSignIn("apple")}
                className="w-full h-11 rounded-2xl bg-foreground text-background text-xs font-bold flex items-center justify-center gap-2.5 hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer shadow-2xs disabled:opacity-60"
              >
                <svg className="h-4 w-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
                </svg>
                <span>{t("continueWithApple")}</span>
              </button>
            )}
          </div>
        )}

        {/* Switch to Sign Up */}
        <div className="text-center pt-2">
          <p className="text-xs text-muted-foreground">
            {t("dontHaveAccount")}{" "}
            <button
              type="button"
              onClick={() => navigate({ to: "/auth/sign-up" })}
              className="text-primary font-bold hover:underline"
            >
              {t("signUpLink")}
            </button>
          </p>
        </div>
      </form>

      {/* Guest Data Transfer Modal */}
      <GuestDataTransferModal
        open={transferModalOpen}
        inspection={guestInspection}
        onSelectStrategy={handleMigrationStrategy}
        loading={loading}
      />
    </AuthShell>
  );
}
