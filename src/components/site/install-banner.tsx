import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { motion } from "motion/react";
import {
  ArrowDownToLine,
  Check,
  CheckCircle2,
  Flame,
  Loader2,
  Share,
  Smartphone,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { registerFirebaseServiceWorker } from "@/integrations/firebase/client";
import {
  clearPwaInstalled,
  isPwaInstalled,
  markPwaInstalled,
  rememberInstallPrompt,
  requestPwaInstall,
  type InstallProgress,
} from "@/lib/pwa-install";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const DISMISS_KEY = "candid-install-banner-dismissed-at";
const LOGIN_SESSION_KEY = "candid-install-prompt-login-session";
const COOLDOWN_MS = 15 * 1000;

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

function isPreviewOrLocal() {
  const host = window.location.hostname;
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.startsWith("id-preview--") ||
    host.startsWith("preview--") ||
    host === "lovableproject.com" ||
    host.endsWith(".lovableproject.com") ||
    host.endsWith(".lovableproject-dev.com")
  );
}

function isIosBrowser() {
  return isIosDevice() && !isPwaInstalled();
}

function isIosDevice() {
  return typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
}

/** A recurring install invitation, backed by the browser's real PWA prompt. */
export function InstallBanner() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { user, loading: authLoading } = useAuth();
  const [open, setOpen] = useState(false);
  const [iosInstructions, setIosInstructions] = useState(false);
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [installError, setInstallError] = useState(false);
  const [installProgress, setInstallProgress] = useState<InstallProgress | null>(null);
  const [loginAt, setLoginAt] = useState(0);
  const [dismissCycle, setDismissCycle] = useState(0);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      try {
        sessionStorage.removeItem(LOGIN_SESSION_KEY);
      } catch {
        // The two-minute local cooldown still applies if session storage is unavailable.
      }
      return;
    }

    try {
      if (sessionStorage.getItem(LOGIN_SESSION_KEY) === user.uid) return;
      sessionStorage.setItem(LOGIN_SESSION_KEY, user.uid);
      localStorage.removeItem(DISMISS_KEY);
    } catch {
      // Login state below still makes the prompt eligible again.
    }
    setLoginAt(Date.now());
  }, [authLoading, user?.uid]);

  useEffect(() => {
    const capturePrompt = (event: Event) => {
      event.preventDefault();
      clearPwaInstalled();
      rememberInstallPrompt(event);
      setPromptEvent(event as InstallPromptEvent);
    };
    const installed = () => {
      markPwaInstalled();
      setOpen(false);
      setPromptEvent(null);
      setInstallProgress("installed");
    };
    const promptConsumed = () => setPromptEvent(null);
    window.addEventListener("beforeinstallprompt", capturePrompt);
    window.addEventListener("appinstalled", installed);
    window.addEventListener("candid:pwa-prompt-consumed", promptConsumed);
    const onProgress = (event: Event) =>
      setInstallProgress((event as CustomEvent<InstallProgress>).detail);
    window.addEventListener("candid:pwa-install-progress", onProgress);
    return () => {
      window.removeEventListener("beforeinstallprompt", capturePrompt);
      window.removeEventListener("appinstalled", installed);
      window.removeEventListener("candid:pwa-prompt-consumed", promptConsumed);
      window.removeEventListener("candid:pwa-install-progress", onProgress);
    };
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void registerFirebaseServiceWorker().catch((error: unknown) => {
      console.warn("[PWA] Service worker registration failed", error);
    });
  }, []);

  useEffect(() => {
    if (pathname !== "/") {
      setOpen(false);
      return;
    }
    if (isPreviewOrLocal() || isPwaInstalled()) return;
    try {
      const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
      const elapsed = Date.now() - dismissedAt;
      if (dismissedAt > loginAt && elapsed >= 0 && elapsed < COOLDOWN_MS) {
        const cooldownTimer = window.setTimeout(
          () => setDismissCycle((cycle) => cycle + 1),
          COOLDOWN_MS - elapsed,
        );
        return () => window.clearTimeout(cooldownTimer);
      }
    } catch {
      // Browser storage can be disabled; the invite may still be shown.
    }

    const timer = window.setTimeout(() => {
      if (promptEvent || isIosBrowser()) {
        setIosInstructions(!promptEvent && isIosBrowser());
        setOpen(true);
      }
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [pathname, promptEvent, loginAt, dismissCycle]);

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
    setOpen(false);
    setDismissCycle((cycle) => cycle + 1);
  }

  async function install() {
    if (!promptEvent) return;
    setInstallError(false);
    try {
      const outcome = await requestPwaInstall();
      if (outcome === "accepted" || outcome === "installed") {
        setOpen(false);
      } else if (outcome === "dismissed") {
        dismiss();
      }
    } catch (error) {
      console.warn("[PWA] Install prompt failed", error);
      setInstallError(true);
    } finally {
      setPromptEvent(null);
    }
  }

  return (
    <>
      <Dialog
        open={installProgress !== null}
        onOpenChange={(next) => {
          if (!next) setInstallProgress(null);
        }}
      >
        <DialogContent className="fixed inset-x-0 bottom-0 top-auto left-0 z-[150] w-full max-w-none translate-x-0 translate-y-0 rounded-t-3xl border-border bg-background p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            {installProgress === "installed" ? (
              <CheckCircle2 className="size-7" />
            ) : installProgress === "opening" || installProgress === "accepted" ? (
              <Loader2 className="size-7 animate-spin" />
            ) : (
              <Smartphone className="size-7" />
            )}
          </div>
          <DialogTitle className="mt-4 text-center font-display text-xl font-bold">
            {installProgress === "installed"
              ? "Candid is installed"
              : installProgress === "opening"
                ? "Starting installation"
                : installProgress === "accepted"
                  ? "Finish installing Candid"
                  : installProgress === "dismissed"
                    ? "Installation cancelled"
                    : isPwaInstalled()
                      ? "Candid is already installed"
                      : "Install from your browser"}
          </DialogTitle>
          <DialogDescription className="mt-2 text-center leading-relaxed">
            {installProgress === "installed" || isPwaInstalled()
              ? "Open Candid from your home screen or apps list."
              : installProgress === "opening"
                ? "Confirm the install request in the browser prompt."
                : installProgress === "accepted"
                  ? "Your browser accepted the request. Complete any final confirmation it shows."
                  : isIosDevice()
                    ? "In Safari, tap Share, then choose Add to Home Screen. The browser controls this step."
                    : "This browser did not offer an automatic install prompt. Open its menu and choose Install app or Add to Home screen."}
          </DialogDescription>
          {installProgress === "opening" || installProgress === "accepted" ? (
            <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-muted">
              <motion.div
                className="h-full w-1/3 rounded-full bg-primary"
                animate={{ x: ["-100%", "300%"] }}
                transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
              />
            </div>
          ) : null}
          {installProgress !== "opening" && installProgress !== "accepted" ? (
            <Button className="mt-5 w-full" onClick={() => setInstallProgress(null)}>
              Done
            </Button>
          ) : null}
          {installProgress === "accepted" ? (
            <Button
              variant="ghost"
              className="mt-3 w-full"
              onClick={() => setInstallProgress(null)}
            >
              Close
            </Button>
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : dismiss())}>
        <DialogContent
          aria-describedby="install-candid-description"
          className="fixed inset-x-0 bottom-0 top-auto left-0 z-[100] grid max-h-[calc(100dvh-0.5rem)] w-full max-w-none translate-x-0 translate-y-0 gap-0 overflow-x-hidden overflow-y-auto rounded-t-[1.25rem] border-border/70 bg-background p-0 shadow-[0_-24px_80px_-24px_rgba(0,0,0,0.45)] duration-300 data-[state=closed]:slide-out-to-bottom-5 data-[state=open]:slide-in-from-bottom-5 sm:inset-auto sm:left-1/2 sm:top-1/2 sm:bottom-auto sm:max-h-[min(40rem,90vh)] sm:w-[min(54rem,calc(100vw-2rem))] sm:max-w-none sm:-translate-x-1/2 sm:-translate-y-1/2 sm:grid-cols-[0.9fr_1.1fr] sm:overflow-hidden sm:rounded-[0.3rem] sm:data-[state=closed]:zoom-out-95 sm:data-[state=open]:zoom-in-95"
          hideCloseButton
        >
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="grid min-w-0 sm:grid-cols-[0.9fr_1.1fr]"
          >
            <section className="relative hidden min-h-[34rem] flex-col justify-between overflow-hidden border-r border-white/10 bg-[radial-gradient(ellipse_at_70%_20%,rgba(190,255,0,0.14),transparent_40%),linear-gradient(145deg,#14251e_0%,#10151b_52%,#08090d_100%)] p-8 sm:flex">
              <div className="pointer-events-none absolute -right-20 -top-20 size-80 rounded-full border border-primary/10" />
              <div className="pointer-events-none absolute -right-10 -top-10 size-60 rounded-full border border-primary/10" />
              <div className="relative z-10 flex items-center gap-3">
                <img
                  src="/icons/icon-192.png"
                  alt=""
                  className="size-14 rounded-[0.3rem] shadow-[0_12px_40px_rgba(190,255,0,0.13)] ring-1 ring-white/15"
                />
                <div className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                  Candid · desktop
                </div>
              </div>
              <div className="relative z-10 pb-2">
                <div aria-hidden="true" className="mb-7 flex h-32 items-end gap-2">
                  {[36, 58, 44, 84, 64, 100, 72, 90].map((height, index) => (
                    <motion.span
                      key={index}
                      className="w-3 origin-bottom rounded-t-full bg-gradient-to-t from-primary/20 to-primary"
                      style={{ height: `${height}%` }}
                      animate={{ opacity: [0.35, 0.9, 0.5], scaleY: [0.88, 1, 0.92] }}
                      transition={{
                        duration: 2.4,
                        delay: index * 0.12,
                        repeat: Infinity,
                        ease: "easeInOut",
                      }}
                    />
                  ))}
                  <span className="ml-3 self-center text-sm font-medium text-primary/80">
                    Real stories. Better work.
                  </span>
                </div>
                <h2 className="max-w-sm font-display text-3xl font-semibold leading-tight tracking-tight text-white">
                  Make better work choices, one story at a time.
                </h2>
                <p className="mt-4 max-w-sm text-sm leading-6 text-white/65">
                  Keep Candid close with a focused app window and quick access from your desktop.
                </p>
              </div>
              <div className="relative z-10 text-xs text-white/40">
                Your community, ready when you are.
              </div>
            </section>

            <div className="relative min-w-0 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 sm:flex sm:flex-col sm:justify-center sm:px-9 sm:py-10">
              <div className="mx-auto mb-5 h-1.5 w-11 rounded-full bg-muted-foreground/25 sm:hidden" />
              <button
                type="button"
                onClick={dismiss}
                aria-label="Close install prompt"
                className="absolute right-4 top-4 inline-flex size-9 items-center justify-center rounded-[0.3rem] text-muted-foreground transition hover:bg-muted hover:text-foreground sm:right-5 sm:top-5"
              >
                <X className="size-5" />
              </button>
              <div className="mb-5 flex items-center gap-3 sm:hidden">
                <img
                  src="/icons/icon-192.png"
                  alt=""
                  className="size-11 rounded-[0.3rem] ring-1 ring-border/60"
                />
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                  <Flame className="size-3.5" /> Candid, one tap away
                </div>
              </div>
              <p className="mb-3 hidden text-xs font-semibold uppercase tracking-[0.18em] text-primary sm:block">
                A calmer way to stay connected
              </p>
              <DialogTitle className="max-w-sm pr-10 font-display text-2xl font-semibold tracking-tight sm:pr-0 sm:text-3xl">
                Keep Candid close.
              </DialogTitle>
              <DialogDescription
                id="install-candid-description"
                className="mt-3 max-w-md text-sm leading-6 text-muted-foreground"
              >
                Install the Candid app for quick access to workplace stories and your community.
              </DialogDescription>
              <div className="my-6 grid gap-3 border-y border-border/70 py-5 text-sm">
                <p className="flex items-center gap-3">
                  <Check className="size-4 shrink-0 text-primary" /> Opens in its own focused window
                </p>
                <p className="flex items-center gap-3">
                  <Check className="size-4 shrink-0 text-primary" /> Easy to return to your Candid
                  community
                </p>
              </div>
              {iosInstructions ? (
                <div className="mb-5 rounded-[0.3rem] border border-border/70 bg-muted/40 p-4">
                  <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                    <Smartphone className="size-4 text-primary" /> Add Candid to your device
                  </div>
                  <p className="text-sm leading-6 text-muted-foreground">
                    Tap <Share className="mx-1 inline size-4 align-[-3px]" aria-label="Share" />{" "}
                    Share in your browser, then choose{" "}
                    <strong className="text-foreground">Add to Home Screen</strong>.
                  </p>
                </div>
              ) : null}
              {installError ? (
                <p role="status" className="mb-4 text-sm text-destructive">
                  Your browser couldn’t open the install prompt. You can try again later from the
                  browser menu.
                </p>
              ) : null}
              <div className="flex flex-col-reverse gap-2 sm:flex-col">
                {promptEvent ? (
                  <Button
                    onClick={() => void install()}
                    className="h-11 rounded-[0.3rem] text-sm glow-primary"
                  >
                    <ArrowDownToLine className="size-4" /> Install Candid
                  </Button>
                ) : iosInstructions ? (
                  <Button onClick={dismiss} className="h-11 rounded-[0.3rem] text-sm glow-primary">
                    Got it
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  onClick={dismiss}
                  className="h-10 rounded-[0.3rem] text-sm text-muted-foreground"
                >
                  Not now
                </Button>
              </div>
            </div>
          </motion.div>
        </DialogContent>
      </Dialog>
    </>
  );
}
