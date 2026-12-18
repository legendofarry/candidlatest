import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowRight,
  Check,
  Flame,
  Loader2,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { reload, sendEmailVerification, signOut } from "firebase/auth";
import { Button } from "@/components/ui/button";
import { firebaseAuth } from "@/integrations/firebase/client";
import { useAuth } from "@/hooks/useAuth";
import { getOnboardingState } from "@/lib/onboarding.functions";
import {
  firebaseAuthErrorCode,
  requiresEmailVerification,
  verificationActionSettings,
  verificationEmailErrorMessage,
} from "@/lib/email-verification";
import { notify as toast } from "@/lib/notifications-store";

export const Route = createFileRoute("/verify-email")({
  head: () => ({
    meta: [
      { title: "Verify your email | Candid" },
      { name: "description", content: "Confirm your email address to finish setting up Candid." },
    ],
  }),
  component: VerifyEmailPage,
});

type NoticeTone = "success" | "error" | "info";

const EMAIL_INBOX_URLS: Record<string, string> = {
  "gmail.com": "https://mail.google.com/mail/u/0/#inbox",
  "googlemail.com": "https://mail.google.com/mail/u/0/#inbox",
  "outlook.com": "https://outlook.live.com/mail/0/inbox",
  "hotmail.com": "https://outlook.live.com/mail/0/inbox",
  "live.com": "https://outlook.live.com/mail/0/inbox",
  "msn.com": "https://outlook.live.com/mail/0/inbox",
  "yahoo.com": "https://mail.yahoo.com/d/folders/1",
  "ymail.com": "https://mail.yahoo.com/d/folders/1",
  "rocketmail.com": "https://mail.yahoo.com/d/folders/1",
  "icloud.com": "https://www.icloud.com/mail",
  "me.com": "https://www.icloud.com/mail",
  "mac.com": "https://www.icloud.com/mail",
  "proton.me": "https://mail.proton.me/u/0/inbox",
  "protonmail.com": "https://mail.proton.me/u/0/inbox",
  "zoho.com": "https://mail.zoho.com",
};

function getEmailInboxUrl(email: string | null) {
  if (!email) return null;
  const domain = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
  return EMAIL_INBOX_URLS[domain] ?? null;
}

function VerifyEmailPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const readOnboarding = useServerFn(getOnboardingState);
  const finishing = useRef(false);
  const [checking, setChecking] = useState(true);
  const [sending, setSending] = useState(false);
  const [verified, setVerified] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<NoticeTone>("info");
  const [cooldown, setCooldown] = useState(0);

  const continueIntoApp = useCallback(async () => {
    if (finishing.current) return;
    finishing.current = true;
    setVerified(true);
    try {
      const current = firebaseAuth.currentUser;
      await current?.getIdToken(true);
      const state = await readOnboarding({ data: undefined });
      const signupType = window.sessionStorage.getItem("candid:signup-account-type");
      await navigate({ to: (signupType === "company" || state.accountType === "company") && !state.companyOnboardingComplete ? "/company/setup" : state.needsOnboarding && state.accountType !== "company" ? "/onboarding" : "/" });
    } catch {
      finishing.current = false;
      setVerified(false);
      setNoticeTone("error");
      setNotice("Your email is confirmed. We couldn’t open your account yet; try again in a moment.");
    }
  }, [navigate, readOnboarding]);

  const checkVerification = useCallback(
    async (manual = false) => {
      if (manual) setNotice("");
      const current = firebaseAuth.currentUser;
      if (!current) {
        void navigate({ to: "/auth" });
        return;
      }
      try {
        await reload(current);
        if (!requiresEmailVerification(current)) {
          await continueIntoApp();
          return;
        }
        setChecking(false);
        if (manual) {
          setNoticeTone("info");
          setNotice("Still waiting for confirmation. Open the link in your email, then check again.");
          toast.info("Email not confirmed yet.", {
            description: "Open the link in your inbox, then return here.",
            duration: 4500,
          });
        }
      } catch {
        setChecking(false);
        setNoticeTone("error");
        setNotice("We couldn’t check your email status. Check your connection and try again.");
      }
    },
    [continueIntoApp, navigate],
  );

  useEffect(() => {
    if (loading) return;
    if (!user) {
      void navigate({ to: "/auth" });
      return;
    }
    if (!requiresEmailVerification(user)) {
      void continueIntoApp();
      return;
    }

    void checkVerification();
    const timer = window.setInterval(() => void checkVerification(), 4000);
    const onFocus = () => void checkVerification();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [loading, user, navigate, continueIntoApp, checkVerification]);

  useEffect(() => {
    const sendStatus = window.sessionStorage.getItem("candid:verification-email");
    if (sendStatus === "sent") {
      setNoticeTone("success");
      setNotice("");
    } else if (sendStatus?.startsWith("failed")) {
      const code = sendStatus.slice("failed:".length);
      setNoticeTone("error");
      setNotice(verificationEmailErrorMessage(code ? { code } : undefined));
    }
    window.sessionStorage.removeItem("candid:verification-email");
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function resendEmail() {
    const current = firebaseAuth.currentUser;
    if (!current || sending || cooldown > 0) return;
    if (!current.email) {
      setNoticeTone("error");
      setNotice("This account has no email address. Sign out and use an email account to continue.");
      return;
    }
    setSending(true);
    setNotice("");
    try {
      await sendEmailVerification(current, verificationActionSettings());
      setCooldown(30);
      setNoticeTone("success");
      setNotice("Link sent. Check your inbox, Spam, or Junk folders.");
      toast.success("Verification email requested.");
    } catch (error) {
      const code = firebaseAuthErrorCode(error);
      setNoticeTone("error");
      setNotice(verificationEmailErrorMessage(error));
      console.error("Could not resend email verification", code || error);
    } finally {
      setSending(false);
    }
  }

  async function switchAccount() {
    await signOut(firebaseAuth);
    await navigate({ to: "/auth" });
  }

  if (loading || !user || verified) {
    return (
      <main className="flex min-h-dvh w-full items-center justify-center bg-[#050505] px-6 text-[#f5f5f0]">
        <Loader2 className="mr-3 size-5 animate-spin text-[#c7ff00]" />
        <span className="text-sm text-white/55">
          {verified ? "Email confirmed. Opening Candid…" : "Checking your account…"}
        </span>
      </main>
    );
  }

  const hasSendError = noticeTone === "error" && notice.length > 0;
  const inboxUrl = getEmailInboxUrl(user.email);

  return (
    <main className="relative isolate min-h-dvh overflow-hidden bg-[#050505] text-[#f5f5f0] lg:h-dvh lg:min-h-0">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_85%_8%,_rgba(199,255,0,0.10),_transparent_36%),radial-gradient(ellipse_at_0%_100%,_rgba(0,197,180,0.08),_transparent_42%)]"
      />
      <div className="relative grid min-h-dvh lg:h-full lg:min-h-0 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
        <aside className="relative hidden min-h-dvh flex-col justify-center overflow-hidden border-r border-white/10 bg-[#090b09] px-10 py-9 lg:flex lg:h-full lg:min-h-0 lg:py-7 xl:px-16 xl:py-8">
          <Link
            to="/"
            className="relative z-10 inline-flex w-fit items-center gap-3 font-display text-2xl font-bold tracking-tight"
          >
            <Flame className="size-8 stroke-[2.2] text-[#c7ff00]" />
            <span>Candid<span className="text-[#c7ff00]">.</span></span>
          </Link>

          <div className="relative z-10 mx-auto flex w-full max-w-lg flex-col items-center pb-4 text-center lg:flex-1 lg:justify-center">
            <div className="relative mb-[clamp(1rem,4vh,3rem)] flex size-[clamp(12rem,32vh,17rem)] items-center justify-center">
              <motion.div
                aria-hidden="true"
                animate={{ rotate: 360 }}
                transition={{ duration: 38, repeat: Infinity, ease: "linear" }}
                className="absolute inset-0 rounded-full border border-dashed border-[#c7ff00]/20"
              >
                <span className="absolute left-7 top-9 size-2 rounded-full bg-[#c7ff00] shadow-[0_0_20px_5px_rgba(199,255,0,.25)]" />
              </motion.div>
              <div className="absolute inset-8 rounded-full border border-white/[0.08] bg-[radial-gradient(circle,_rgba(199,255,0,.10),_transparent_66%)]" />
              <motion.div
                animate={{ y: [0, -7, 0], scale: [1, 1.025, 1] }}
                transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
                className="relative flex size-[44%] items-center justify-center rounded-[1.7rem] border border-[#c7ff00]/25 bg-[#11150b] shadow-[0_0_90px_-35px_rgba(199,255,0,.55)] xl:rounded-[0.3rem]"
              >
                <Mail className="size-12 stroke-[1.25] text-[#c7ff00]" />
                <span className="absolute -bottom-3 -right-3 flex size-10 items-center justify-center rounded-2xl border border-[#c7ff00]/25 bg-[#171b10] text-[#c7ff00] xl:rounded-[0.3rem]">
                  <Check className="size-5" />
                </span>
              </motion.div>
            </div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.3em] text-[#c7ff00]/70">
              One last step
            </p>
            <h2 className="max-w-md font-display text-5xl font-semibold leading-[1.02] tracking-[-0.05em] xl:text-6xl">
              Verify<span className="text-[#c7ff00]">.</span>
            </h2>
          </div>
          <div aria-hidden="true" className="absolute -bottom-40 -left-24 size-80 rounded-full border border-[#c7ff00]/10" />
        </aside>

        <section className="flex min-h-dvh flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-8 sm:py-8 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:px-12 lg:py-5 xl:px-20 xl:py-6">
          <header className="flex items-center justify-between lg:justify-end">
            <Link
              to="/"
              className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight lg:hidden"
            >
              <Flame className="size-6 stroke-[2.2] text-[#c7ff00]" />
              <span>Candid<span className="text-[#c7ff00]">.</span></span>
            </Link>
          </header>

          <div className="mx-auto flex w-full max-w-[540px] flex-1 flex-col justify-center px-0 py-7 sm:py-10 lg:min-h-0 lg:py-4 xl:py-6">
            <div className="mb-5 flex size-12 items-center justify-center rounded-2xl border border-[#c7ff00]/20 bg-[#c7ff00]/[0.08] text-[#c7ff00] shadow-[0_18px_60px_-30px_rgba(199,255,0,.7)] sm:mb-7 sm:size-14 sm:rounded-[1.15rem] lg:mb-4 xl:rounded-[0.3rem]">
              {checking ? <Loader2 className="size-6 animate-spin" /> : <MailCheck className="size-6" />}
            </div>

            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.26em] text-[#c7ff00]/75 sm:text-xs">
              Verify your email
            </p>
            <h1 className="max-w-lg font-display text-[2.35rem] font-semibold leading-[0.98] tracking-[-0.055em] sm:text-5xl xl:text-6xl">
              {hasSendError ? "Let’s get that link through." : "Check your inbox."}
            </h1>

            <div className="mt-5 flex min-w-0 items-center gap-3 rounded-2xl border border-white/10 bg-black/20 p-3.5 sm:mt-7 sm:gap-4 sm:bg-white/[0.035] sm:p-4 lg:mt-5 xl:rounded-[0.3rem]">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#c7ff00]/[0.09] text-[#c7ff00] xl:rounded-[0.3rem]">
                <Mail className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="mb-0.5 text-[10px] font-medium uppercase tracking-[0.16em] text-white/35">Sent to</p>
                <p className="break-all text-sm font-medium text-white/90 sm:text-base">
                  {user.email || "No email address linked"}
                </p>
              </div>
            </div>

            {user.email ? (
              <Button
                asChild
                variant="outline"
                className="mt-4 h-11 w-full rounded-xl border-white/15 bg-white/[0.035] text-sm text-white hover:bg-white/[0.08] hover:text-white xl:rounded-[0.3rem]"
              >
                <a
                  href={inboxUrl ?? "mailto:"}
                  target={inboxUrl ? "_blank" : undefined}
                  rel={inboxUrl ? "noreferrer" : undefined}
                  aria-label={inboxUrl ? "Open your email inbox" : "Open your default email app"}
                >
                  <Mail className="size-4" />
                  Open email
                </a>
              </Button>
            ) : null}

            <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3 text-xs leading-5 text-white/45 sm:mt-4 sm:px-4 lg:mt-3 xl:rounded-[0.3rem]">
              <span className="mt-0.5 size-1.5 shrink-0 rounded-full bg-[#c7ff00]/80" />
              <p>
                No email yet? Check Spam or Junk. If it’s there, mark it <span className="text-white/75">Not spam</span>, then open the link.
              </p>
            </div>

            <div
              aria-live="polite"
              role={noticeTone === "error" ? "alert" : "status"}
              className={`mt-4 min-h-5 text-xs leading-5 sm:mt-5 sm:text-sm lg:mt-3 ${
                noticeTone === "error"
                  ? "text-rose-300"
                  : noticeTone === "success"
                    ? "text-[#c7ff00]"
                    : "text-white/45"
              }`}
            >
              {notice || (checking ? "Checking automatically…" : "We’ll keep checking while you look.")}
            </div>

            <div className="mt-2 grid grid-cols-2 gap-2.5 sm:mt-3 sm:gap-3 lg:mt-2">
              <Button
                onClick={() => void checkVerification(true)}
                disabled={checking}
                className="h-12 min-w-0 rounded-xl bg-[#c7ff00] px-2 text-sm font-semibold text-black hover:bg-[#d7ff49] sm:h-14 sm:px-4 sm:text-base lg:h-12 xl:rounded-[0.3rem]"
              >
                {checking ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4 shrink-0" />}
                <span className="truncate">I’ve verified</span>
              </Button>
              <Button
                onClick={() => void resendEmail()}
                disabled={sending || cooldown > 0 || !user.email}
                variant="outline"
                className="h-12 min-w-0 rounded-xl border-white/15 bg-white/[0.035] px-2 text-sm text-white hover:bg-white/[0.08] hover:text-white sm:h-14 sm:px-4 sm:text-base lg:h-12 xl:rounded-[0.3rem]"
              >
                {sending ? <Loader2 className="size-4 shrink-0 animate-spin" /> : <RefreshCw className="size-4 shrink-0" />}
                <span className="truncate">{cooldown > 0 ? `Resend ${cooldown}s` : "Resend link"}</span>
              </Button>
            </div>

            <button
              type="button"
              onClick={() => void switchAccount()}
              className="mt-5 inline-flex w-fit items-center gap-2 text-xs text-white/45 transition-colors hover:text-white sm:mt-6 sm:text-sm lg:mt-3"
            >
              <span>Sign out and use another account</span>
              <ArrowRight className="size-3.5" />
            </button>
          </div>

          <footer className="mx-auto flex w-full max-w-[540px] items-center gap-2 border-t border-white/[0.08] pt-3 text-[10px] leading-4 text-white/30 sm:pt-4 sm:text-xs lg:pt-2">
            <ShieldCheck className="size-3.5 shrink-0 text-[#c7ff00]/60" />
            Your email is private. Your Candid handle is what appears publicly.
          </footer>
        </section>
      </div>
    </main>
  );
}

