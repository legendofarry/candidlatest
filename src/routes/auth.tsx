import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Lottie } from "lottie-react";
import authMobileAnimationUrl from "@/assets/auth-mobile-animation.json?url";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendEmailVerification,
} from "firebase/auth";
import { notify as toast } from "@/lib/notifications-store";
import { ArrowLeft, ArrowRight, Building2, Check, Eye, EyeOff, Flame, Loader2, UserRound } from "lucide-react";
import { firebaseAuth } from "@/integrations/firebase/client";
import { AUTH_EMAIL_SESSION_KEY } from "@/lib/auth-email";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useServerFn } from "@tanstack/react-start";
import { declareAccountType, getOnboardingState } from "@/lib/onboarding.functions";
import { isOfficialCandidEmail } from "@/lib/official-account";
import { changeMyAccountLifecycle, getMyAccountLifecycle } from "@/lib/account-lifecycle.functions";
import { useAuth } from "@/hooks/useAuth";
import {
  firebaseAuthErrorCode,
  requiresEmailVerification,
  verificationActionSettings,
  verificationEmailErrorMessage,
} from "@/lib/email-verification";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in | Candid" },
      {
        name: "description",
        content:
          "Create a Candid account to share workplace stories, vote and comment. Your Candid handle appears publicly; your email and legal name do not.",
      },
      { property: "og:title", content: "Sign in | Candid" },
      {
        property: "og:description",
        content: "Accounts help keep the platform reliable. Your email and legal name stay private.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function MobileAuthVisual() {
  const reduceMotion = useReducedMotion();

  return (
    <div aria-hidden="true" className="auth-mobile-signal xl:hidden">
      <Lottie
        src={authMobileAnimationUrl}
        autoplay={!reduceMotion}
        loop={!reduceMotion}
        className="auth-mobile-signal__animation"
      />
    </div>
  );
}

function authErrorCode(error: unknown) {
  return error && typeof error === "object" && "code" in error
    ? String((error as { code?: unknown }).code ?? "")
    : "";
}

function authErrorMessage(error: unknown) {
  const code = authErrorCode(error);
  if (code === "auth/email-already-in-use") {
    return "An account already uses this email. Sign in with its password or contact Candid support to recover access.";
  }
  if (code === "auth/account-exists-with-different-credential") {
    return "This email is already linked to another sign-in method. Contact Candid support to recover access.";
  }
  if (code === "auth/credential-already-in-use") {
    return "That sign-in method is connected to another Candid account. Sign in to the account you want to keep; accounts are not merged automatically.";
  }
  if (
    code === "auth/invalid-credential" ||
    code === "auth/wrong-password" ||
    code === "auth/user-not-found"
  ) {
    return "Email or password wasn’t recognized. Check your details and try again.";
  }
  if (code === "auth/weak-password") return "Choose a password with at least 8 characters.";
  if (code === "auth/too-many-requests") {
    return "Too many attempts. Wait a little and try again.";
  }
  if (code === "auth/user-disabled") {
    return "This account is disabled. Contact Candid support for help.";
  }
  if (code === "auth/invalid-login-credentials") {
    return "Email or password wasn’t recognized. Check your details and try again.";
  }
  if (code === "auth/invalid-email") return "Enter a valid email address.";
  if (code === "auth/network-request-failed") {
    return "Could not reach the sign-in service. Check your connection and try again.";
  }
  if (code === "auth/unauthorized-domain") {
    return "This site is not enabled for Firebase sign-in. Add its domain to Firebase Authentication’s authorized domains.";
  }
  if (code === "auth/operation-not-allowed") {
    return "Email and password sign-in is disabled for this Firebase project. Enable it in Firebase Authentication sign-in providers.";
  }
  if (code === "auth/invalid-api-key" || code === "auth/app-not-authorized") {
    return "This app’s Firebase sign-in configuration is invalid. Check the Firebase web app and API key settings.";
  }
  if (code === "auth/web-storage-unsupported") {
    return "This browser is blocking the storage needed for sign-in. Enable site storage or try another browser.";
  }
  return error instanceof Error ? error.message : "Sign-in failed. Please try again.";
}

function AuthPage() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [signupStep, setSignupStep] = useState<"account" | "details">("account");
  const [signupAccountType, setSignupAccountType] = useState<"individual" | "company">("individual");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const fetchOnboardingState = useServerFn(getOnboardingState);
  const saveAccountType = useServerFn(declareAccountType);
  const fetchLifecycle = useServerFn(getMyAccountLifecycle);
  const changeLifecycle = useServerFn(changeMyAccountLifecycle);

  useEffect(() => {
    try {
      setEmail(window.sessionStorage.getItem(AUTH_EMAIL_SESSION_KEY) ?? "");
    } catch {
      // Session storage can be unavailable in restricted browser contexts.
    }
  }, []);

  useEffect(() => {
    if (authLoading || !user || busy || accountError) return;
    if (!user.email) {
      void signOut(firebaseAuth).then(() => {
        toast.error("This account has no email address attached. Contact Candid support for help signing in.");
      });
      return;
    }
    // Let the signup handler finish requesting the verification email before
    // auth-state redirects replace this screen.
    if (mode === "signup" && busy) return;
    let active = true;
    void (async () => {
      const state = await fetchOnboardingState();
      if (!active) return;
      let pendingCompanySignup = false;
      try {
        pendingCompanySignup = window.sessionStorage.getItem("candid:signup-account-type") === "company";
      } catch {
        // Account type remains available from the saved profile when storage is unavailable.
      }
      if (state.accountType === "official" || (user.emailVerified && isOfficialCandidEmail(user.email))) {
        pendingCompanySignup = false;
        try {
          window.sessionStorage.removeItem("candid:signup-account-type");
        } catch {
          // The server-side account type remains authoritative when storage is unavailable.
        }
      }
      if (pendingCompanySignup && state.accountType !== "company") {
        await saveAccountType({ data: { accountType: "company" } });
      }
      if (requiresEmailVerification(user)) {
        void navigate({ to: "/verify-email", replace: true });
        return;
      }
      if (
        (state.accountType === "company" || pendingCompanySignup) &&
        (state.accountType !== "company" || !state.companyOnboardingComplete || state.companyReviewStatus !== "approved")
      ) {
        void navigate({ to: "/company/setup", replace: true });
        return;
      }

      // A paused account resumes the moment its owner logs back in.
      const lifecycle = await fetchLifecycle();
      if (lifecycle.status === "deactivated") {
        await changeLifecycle({ data: { action: "reactivate" } });
        toast.success("Welcome back. Your account is active again.");
      }
      if (active) {
        void navigate({ to: state.accountType === "company" ? "/" : state.needsOnboarding ? "/onboarding" : "/" });
      }
    })().catch((error: unknown) => {
      console.error("Signed in, but Candid could not load the account profile", error);
      if (active) {
        setAccountError(
          "You’re signed in, but Candid couldn’t load your account. Check your connection and try again.",
        );
      }
    });
    return () => {
      active = false;
    };
  }, [authLoading, user, fetchOnboardingState, fetchLifecycle, changeLifecycle, saveAccountType, navigate, mode, busy, accountError]);

  if (authLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-6 text-sm text-muted-foreground">
        <Loader2 className="mr-2 size-4 animate-spin" />
        Checking your session…
      </div>
    );
  }

  if (user) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background px-5 text-foreground">
        <section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm sm:p-8">
          {accountError ? (
            <>
              <h1 className="text-xl font-semibold">You’re signed in</h1>
              <p role="alert" className="mt-3 text-sm leading-6 text-muted-foreground">{accountError}</p>
              <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
                <Button onClick={() => setAccountError(null)}>Try again</Button>
                <Button variant="outline" onClick={() => void signOut(firebaseAuth)}>Sign out</Button>
              </div>
            </>
          ) : (
            <p className="flex items-center justify-center text-sm text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin" /> Opening your account…
            </p>
          )}
        </section>
      </main>
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setAuthError(null);
    setBusy(true);
    try {
      if (mode === "signup") {
        window.sessionStorage.setItem("candid:signup-account-type", signupAccountType);
        const credential = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
        await saveAccountType({ data: { accountType: signupAccountType } });
        try {
          await sendEmailVerification(credential.user, verificationActionSettings());
          window.sessionStorage.setItem("candid:verification-email", "sent");
        } catch (error) {
          const code = firebaseAuthErrorCode(error);
          window.sessionStorage.setItem(
            "candid:verification-email",
            code ? `failed:${code}` : "failed",
          );
          console.error("Could not send email verification", code || error);
          toast.error("Your account is ready, but the verification email could not be requested.", {
            description: verificationEmailErrorMessage(error),
          });
        }
        navigate({ to: "/verify-email" });
        return;
      }
      await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
    } catch (error) {
      setAuthError(authErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function switchMode(nextMode: "signin" | "signup") {
    if (nextMode === mode) return;
    setMode(nextMode);
    setSignupStep("account");
    setPassword("");
    setShowPassword(false);
    setAuthError(null);
  }

  const choosingAccount = mode === "signup" && signupStep === "account";

  return (
    <div className="auth-screen auth-account-screen dark h-dvh w-full overflow-hidden bg-[#050505] text-[#f5f5f0]">
      <div className="relative h-dvh w-full overflow-hidden bg-[#050505]">
        <div className="grid h-dvh min-h-0 w-full xl:grid-cols-2">
          <section className="relative hidden h-dvh min-h-0 overflow-hidden border-r border-white/10 bg-[#0b0d0b] xl:flex xl:flex-col xl:justify-between xl:p-14 2xl:p-20">
            <div className="relative z-10 flex items-center gap-3 font-display text-[1.65rem] font-bold tracking-tight">
              <Flame className="size-9 stroke-[2.2] text-[#c7ff00]" />
              <span>Candid<span className="text-[#c7ff00]">.</span></span>
            </div>
            <div className="relative z-10 max-w-xl pb-10">
              <p className="mb-6 text-xs font-semibold uppercase tracking-[0.3em] text-white/40">A clearer view of work</p>
              <h2 className="font-display text-6xl font-semibold leading-[0.96] tracking-[-0.06em] text-[#f5f5f0] xl:text-7xl">
                Know what you&apos;re walking into<span className="text-[#c7ff00]">.</span>
              </h2>
              <p className="mt-7 max-w-md text-lg leading-8 text-white/50">
                Real workplace stories, shared safely by the people who lived them.
              </p>
            </div>
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              <motion.div
                animate={{ y: [0, -18, 0], rotate: [0, 4, 0] }}
                transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
                className="absolute left-[18%] top-[27%] size-56 rounded-[3rem] border border-[#c7ff00]/20 bg-[#c7ff00]/[0.04] shadow-[0_0_100px_-30px_#c7ff00]"
              />
              <motion.div
                animate={{ y: [0, 24, 0], x: [0, 10, 0] }}
                transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
                className="absolute -bottom-24 -right-20 size-80 rounded-full border border-[#c7ff00]/15 bg-[#c7ff00]/[0.03]"
              />
              <div className="absolute right-[17%] top-[34%] size-3 rounded-full bg-[#c7ff00] shadow-[0_0_24px_8px_rgba(199,255,0,0.22)]" />
              <div className="absolute bottom-[24%] left-[12%] h-px w-28 bg-[#c7ff00]/40" />
            </div>
          </section>

          <main className={`flex h-dvh min-h-0 flex-col overflow-y-auto overscroll-contain ${choosingAccount ? "xl:justify-start" : "xl:justify-center"}`}>
            {mode === "signin" ? (
              <Link
                to="/"
                className="absolute right-6 top-6 z-20 hidden min-h-10 items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 text-sm font-medium text-white/70 transition-colors hover:border-white/20 hover:bg-white/[0.08] hover:text-white xl:inline-flex"
              >
                <ArrowLeft className="size-4" />
                <span>Back to home</span>
              </Link>
            ) : null}
            <div className={`mx-auto flex min-h-[calc(100dvh-2.5rem)] w-full flex-col animate-rise sm:min-h-[calc(100dvh-4rem)] md:flex-1 md:max-w-5xl xl:flex-none ${choosingAccount ? "xl:max-w-none xl:min-h-[calc(100dvh-6rem)]" : "max-w-[620px] xl:my-auto xl:min-h-0 xl:max-w-[620px]"}`}>
              <div className="w-full">
              <header className={`auth-mobile-heading mb-7 sm:mb-10 xl:hidden ${choosingAccount ? "hidden" : ""}`}>
                <div className="auth-mobile-heading__top flex items-center justify-between px-6">
                <Link
                  to="/"
                    className="inline-flex items-center gap-2.5 font-display text-[1.65rem] font-bold tracking-tight text-foreground"
                >
                    <span className="auth-mobile-heading__mark"><Flame className="size-5 stroke-[2.2] text-primary" /></span>
                    <span>Candid<span className="text-primary">.</span></span>
                </Link>
                {mode === "signin" ? (
                  <Link
                    to="/"
                    className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 text-sm font-medium text-white/70 transition-colors hover:border-white/20 hover:bg-white/[0.08] hover:text-white"
                  >
                    <ArrowLeft className="size-4" />
                    <span>Back to home</span>
                  </Link>
                ) : null}
                </div>
                <div className="auth-mobile-heading__copy mt-7 px-6">
                  <p className="auth-mobile-heading__eyebrow">
                    <span />WORKPLACE INTELLIGENCE
                  </p>
                  <h1 className="auth-mobile-heading__title mt-2 max-w-[18ch] font-display text-[2.35rem] font-semibold leading-[1.02] tracking-normal text-foreground">
                    Work, seen from the inside<span className="text-primary">.</span>
                  </h1>
                  <p className="mt-2 max-w-[34ch] text-sm leading-5 text-muted-foreground">
                    {mode === "signin"
                      ? "Good to have you back. Find the stories behind the workplace."
                      : "Join people sharing honest workplace stories and useful signals."}
                  </p>
                </div>
              </header>
              <div className={`w-full md:max-w-none ${choosingAccount ? "max-w-none" : "max-w-[700px]"}`}>
                <div
                  role="tablist"
                  aria-label="Choose sign in or account creation"
                  className={`auth-mobile-mode mb-6 grid max-w-[680px] grid-cols-2 border-b border-white/15 sm:mb-8 ${choosingAccount ? "hidden" : ""}`}
                >
                  {([
                    ["signin", "Sign in"],
                    ["signup", "Create account"],
                  ] as const).map(([tabMode, label]) => (
                    <button
                      key={tabMode}
                      id={`auth-tab-${tabMode}`}
                      type="button"
                      role="tab"
                      aria-selected={mode === tabMode}
                      aria-controls="auth-panel"
                      onClick={() => switchMode(tabMode)}
                      className={`auth-mobile-mode__tab relative min-h-14 px-3 text-base font-medium transition-colors duration-200 ${mode === tabMode ? "text-[#c7ff00]" : "text-white/45 hover:text-white/80"}`}
                    >
                      {mode === tabMode ? (
                        <motion.span
                          layoutId="auth-mode-pill"
                          transition={{ type: "spring", stiffness: 420, damping: 34 }}
                          className="absolute inset-x-0 bottom-[-1px] -z-10 h-[3px] bg-[#c7ff00]"
                        />
                      ) : null}
                      {label}
                    </button>
                  ))}
                </div>

                <div id="auth-panel" role="tabpanel" aria-labelledby={`auth-tab-${mode}`}>
                  {choosingAccount ? (
                    <section className="relative isolate flex min-h-[calc(100dvh-2.5rem)] flex-col overflow-hidden bg-[#070807] text-[#f5f5f0] sm:min-h-[calc(100dvh-4rem)] xl:min-h-[calc(100dvh-6rem)]">
                      <div aria-hidden="true" className="pointer-events-none absolute -right-48 -top-52 -z-10 size-[34rem] rounded-full bg-[#c7ff00]/[.045] blur-3xl" />
                      <div aria-hidden="true" className="pointer-events-none absolute -bottom-64 -left-48 -z-10 size-[32rem] rounded-full bg-emerald-400/[.035] blur-3xl" />
                      <header className="flex items-center justify-between border-b border-white/[.08] pb-5 px-4 pt-6">
                        <Link to="/" className="flex items-center gap-2.5 font-display text-xl font-bold tracking-tight xl:hidden">
                          <Flame className="size-7 text-[#c7ff00]" />
                          Candid<span className="text-[#c7ff00]">.</span>
                        </Link>
                        <p className="hidden text-xs font-semibold uppercase tracking-[.2em] text-white/40 xl:block">Create your account</p>
                        <button type="button" onClick={() => switchMode("signin")} className="inline-flex min-h-10 items-center gap-2 text-sm text-white/50 transition-colors hover:text-white">
                          Already a member?
                          <span className="font-semibold text-[#c7ff00]">Sign in</span>
                        </button>
                      </header>

                      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center py-8 px-6 sm:py-10 md:max-w-5xl">
                        <div className="mb-8 flex items-center gap-3 text-xs font-medium sm:mb-10">
                          <span className="inline-flex items-center gap-2 text-[#c7ff00]">
                            <span className="grid size-7 place-items-center rounded-full bg-[#c7ff00] text-[11px] font-bold text-black">01</span>
                            Account type
                          </span>
                          <span className="h-px flex-1 bg-white/10"><span className="block h-px w-1/2 bg-[#c7ff00]/50" /></span>
                          <span className="inline-flex items-center gap-2 text-white/35">
                            <span className="grid size-7 place-items-center rounded-full border border-white/15 text-[11px]">02</span>
                            Login details
                          </span>
                        </div>

                        <div className="mb-7 max-w-2xl sm:mb-9">
                          <p className="mb-3 text-xs font-semibold uppercase tracking-[.24em] text-[#c7ff00]">Choose your workspace</p>
                          <p className="mt-4 max-w-xl text-sm leading-6 text-white/55 sm:text-base sm:leading-7">Choose the account that fits you. Public workplace stories are open to everyone.</p>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                          {([ ["individual", "Individual", "Share your experience, find your people, and make more informed career moves.", UserRound, "For people navigating work"], ["company", "Company", "Represent an employer and build a trusted presence with your team.", Building2, "For organizations"] ] as const).map(([value, title, description, Icon, eyebrow]) => {
                            const selected = signupAccountType === value;
                            return (
                              <button
                                key={value}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => setSignupAccountType(value)}
                                className={`group relative flex min-h-[210px] flex-col rounded-2xl border p-5 text-left transition-all duration-200 sm:min-h-[230px] sm:p-6 md:min-h-[17rem] md:p-7 ${selected ? "border-[#c7ff00]/60 bg-[#c7ff00]/[.055] shadow-[0_24px_70px_-48px_rgba(199,255,0,.55)]" : "border-white/10 bg-white/[.025] hover:border-white/25 hover:bg-white/[.045]"}`}
                              >
                                <span className={`mb-8 flex size-11 items-center justify-center rounded-xl border transition-colors ${selected ? "border-[#c7ff00]/25 bg-[#c7ff00]/10 text-[#c7ff00]" : "border-white/10 bg-white/[.035] text-white/65 group-hover:text-white"}`}>
                                  <Icon className="size-5" />
                                </span>
                                <span className={`text-[10px] font-semibold uppercase tracking-[.18em] ${selected ? "text-[#c7ff00]" : "text-white/40"}`}>{eyebrow}</span>
                                <span className="mt-2 block font-display text-2xl font-semibold tracking-tight">{title}</span>
                                <span className="mt-2 block max-w-sm text-sm leading-6 text-white/50">{description}</span>
                                <span className={`absolute right-5 top-5 flex size-6 items-center justify-center rounded-full border transition-colors ${selected ? "border-[#c7ff00] bg-[#c7ff00] text-black" : "border-white/15 text-transparent group-hover:border-white/30"}`}>
                                  {selected ? <Check className="size-3.5" /> : null}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="mt-6 flex flex-col gap-4 border-t border-white/[.08] pt-5 sm:mt-7 sm:flex-row sm:items-center sm:justify-between">
                          <p className="max-w-lg text-xs leading-5 text-white/45">
                            {signupAccountType === "company" ? "Company accounts can explore public stories. Claiming a company page is reviewed separately." : "Your Candid handle is public. Your email and legal name stay private."}
                          </p>
                          <Button type="button" onClick={() => { setSignupStep("details"); setAuthError(null); }} className="h-12 w-full justify-between rounded-xl bg-[#c7ff00] px-5 text-sm font-semibold text-black shadow-[0_12px_36px_-24px_#c7ff00] transition-all hover:bg-[#d4ff4a] sm:w-48">
                            Continue
                            <ArrowRight className="size-4" />
                          </Button>
                        </div>
                      </div>

                      <footer className="flex items-center justify-between border-t border-white/[.08] pt-4 px-4 text-[11px] text-white/35">
                        <span>© 2026 Candid</span>
                        <Link to="/privacy" className="transition-colors hover:text-white">Privacy</Link>
                      </footer>
                    </section>
                  ) : null}
                  {mode === "signup" && signupStep === "details" ? (
                    <nav aria-label="Account setup progress" className="mb-6 flex items-center gap-3 border-b border-white/10 px-4 pb-4 sm:gap-4">
                      <button
                        type="button"
                        onClick={() => { setSignupStep("account"); setAuthError(null); }}
                        aria-label="Back to account type selection"
                        className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full px-2 text-sm font-medium text-[#c7ff00] transition-colors hover:bg-[#c7ff00]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c7ff00]"
                      >
                        <span className="grid size-7 place-items-center rounded-full bg-[#c7ff00] text-[11px] font-bold text-black">01</span>
                        <span>Account type</span>
                      </button>
                      <span aria-hidden="true" className="h-px min-w-4 flex-1 bg-white/10" />
                      <span aria-current="step" className="inline-flex shrink-0 items-center gap-2 text-sm font-medium text-white">
                        <span className="grid size-7 place-items-center rounded-full border border-[#c7ff00]/50 bg-[#c7ff00]/10 text-[11px] text-[#c7ff00]">02</span>
                        <span>Login details</span>
                      </span>
                    </nav>
                  ) : null}
                  {authError ? (
                    <div role="alert" className="mb-6 border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm leading-5 text-red-200">
                      {authError}
                    </div>
                  ) : null}
                  <form onSubmit={submit} className={`max-w-[680px] space-y-6 px-6 sm:space-y-8 md:max-w-none md:px-0 ${mode === "signup" && signupStep === "account" ? "hidden" : ""}`}>
                    <div className="space-y-3">
                      <Label htmlFor="email" className="text-base font-medium text-[#f5f5f0] sm:text-lg">
                        Email address
                      </Label>
                      <Input
                        id="email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(event) => {
                          const nextEmail = event.target.value;
                          setEmail(nextEmail);
                          try {
                            if (nextEmail) window.sessionStorage.setItem(AUTH_EMAIL_SESSION_KEY, nextEmail);
                            else window.sessionStorage.removeItem(AUTH_EMAIL_SESSION_KEY);
                          } catch {
                            // Keep the sign-in form usable if session storage is unavailable.
                          }
                        }}
                        placeholder="you@example.com"
                        className="h-12 rounded-none border-0 border-b border-white/15 bg-transparent px-0 text-base text-[#f5f5f0] placeholder:text-white/30 shadow-none focus-visible:border-[#c7ff00] focus-visible:ring-0 sm:h-14 sm:text-lg"
                      />
                    </div>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="password" className="text-base font-medium text-[#f5f5f0] sm:text-lg">
                          Password
                        </Label>
                        {mode === "signin" ? (
                          <Link
                            to="/forgot-password"
                            className="text-sm font-medium text-[#c7ff00] transition-colors hover:text-[#d8ff70]"
                          >
                            Forgot password?
                          </Link>
                        ) : null}
                      </div>
                      <div className="relative">
                        <Input
                          id="password"
                          type={showPassword ? "text" : "password"}
                          required
                          minLength={8}
                          autoComplete={mode === "signup" ? "new-password" : "current-password"}
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
                          className="h-12 rounded-none border-0 border-b border-white/15 bg-transparent px-0 pr-12 text-base text-[#f5f5f0] placeholder:text-white/30 shadow-none focus-visible:border-[#c7ff00] focus-visible:ring-0 sm:h-14 sm:text-lg"
                        />
                      <button
                        type="button"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        aria-pressed={showPassword}
                        onClick={() => setShowPassword((visible) => !visible)}
                        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-white/50 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c7ff00]"
                      >
                        {showPassword ? (
                          <EyeOff className="size-[18px]" />
                        ) : (
                          <Eye className="size-[18px]" />
                        )}
                      </button>
                      </div>
                    </div>
                    <Button
                      type="submit"
                      disabled={busy}
                      className="mt-1 h-14 w-full justify-between rounded-lg border-0 bg-[#c7ff00] px-6 text-left text-base font-medium text-black shadow-[0_12px_40px_-22px_#c7ff00] transition-all hover:bg-[#d4ff4a] active:scale-[0.99] sm:h-16 sm:px-7 sm:text-lg"
                    >
                      {busy ? <Loader2 className="size-4 animate-spin" /> : null}
                      <span>{mode === "signin" ? "Sign in" : "Create account"}</span>
                      {!busy ? <span aria-hidden className="text-3xl leading-none">→</span> : null}
                    </Button>
                  </form>
                </div>

              </div>
              </div>
              {!choosingAccount ? <MobileAuthVisual /> : null}
              <footer className={`mt-auto flex max-w-[680px] flex-col gap-3 pt-8 text-xs text-white/40 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:pt-14 sm:text-sm md:max-w-none xl:mt-8 xl:pt-0 2xl:mt-14 ${choosingAccount ? "hidden" : ""}`}>
                <div className="hidden sm:flex items-center gap-5"><span>© 2026 Candid</span><Link to="/privacy" className="hover:text-white">Privacy</Link><Link to="/guidelines" className="hover:text-white">Terms</Link></div>
              </footer>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
