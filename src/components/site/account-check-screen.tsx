import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";

type AccountCheckState = "checking" | "opening" | "error";

export function AccountCheckScreen({
  state = "checking",
  onRetry,
  title,
  description,
}: {
  state?: AccountCheckState;
  onRetry?: () => void;
  title?: string;
  description?: string;
}) {
  const isError = state === "error";
  const isOpening = state === "opening";
  const heading =
    title ??
    (isError
      ? "Let’s get your account back on track."
      : isOpening
        ? "Your workspace is almost ready."
        : "Your account is taking shape.");
  const detail =
    description ??
    (isError
      ? "We couldn’t confirm your account setup just now. Retry the secure check to continue."
      : isOpening
        ? "Your account is confirmed. We’re preparing the right Candid workspace for you."
        : "We’re checking your account setup and getting everything ready for you.");
  const status = isError
    ? "Check interrupted"
    : isOpening
      ? "Preparing your workspace"
      : "Checking your account setup";

  return (
    <main className="relative isolate min-h-dvh overflow-hidden bg-background text-foreground">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -right-40 top-10 size-[42rem] rounded-full bg-primary/[0.07] blur-[100px]" />
        <div className="absolute -bottom-72 -left-48 size-[40rem] rounded-full bg-verified/[0.06] blur-[110px]" />
      </div>

      <header className="relative mx-auto flex min-h-16 w-full max-w-[1600px] items-center justify-between border-b border-border/70 px-5 sm:px-8 lg:px-12">
        <div className="flex items-center gap-3">
          <span className="relative flex size-8 items-center justify-center rounded-[0.3rem] bg-primary text-primary-foreground">
            <span className="absolute inset-[-5px] animate-ping rounded-full border border-primary/35 motion-reduce:animate-none" />
            <ShieldCheck className="size-4" />
          </span>
          <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-foreground">
            Account setup
          </span>
        </div>
        <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground sm:text-xs">
          <span
            className={`size-2 rounded-full ${isError ? "bg-destructive" : "bg-verified animate-pulse motion-reduce:animate-none"}`}
          />
          {isError ? "Action needed" : "Secure check in progress"}
        </div>
      </header>

      <div className="relative mx-auto grid min-h-[calc(100dvh-4rem)] w-full max-w-[1600px] items-center gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(26rem,1.1fr)] lg:gap-12 lg:px-12 lg:py-12">
        <section className="mx-auto w-full max-w-2xl lg:mx-0">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            <span className={`size-2 rounded-full ${isError ? "bg-destructive" : "bg-verified"}`} />
            {isError ? "A quick pause" : "One moment, please"}
          </p>
          <h1 className="mt-7 max-w-[10ch] font-display text-5xl font-semibold leading-[0.98] tracking-[-0.055em] sm:text-6xl lg:text-[clamp(4rem,6.2vw,6.8rem)]">
            {heading}
            {!isError ? <span className="text-primary">.</span> : null}
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
            {detail}
          </p>

          <section
            role={isError ? "alert" : "status"}
            aria-live="polite"
            className="mt-10 max-w-xl rounded-[0.3rem] border border-border/80 bg-card/75 p-4 shadow-[0_20px_70px_-48px_hsl(var(--foreground)/0.3)] backdrop-blur sm:p-5"
          >
            <div className="flex items-center gap-4">
              <span
                className={`flex size-12 shrink-0 items-center justify-center rounded-[0.3rem] ${isError ? "bg-destructive/10 text-destructive" : "bg-verified/10 text-verified"}`}
              >
                {isError ? (
                  <AlertTriangle className="size-5" />
                ) : isOpening ? (
                  <Sparkles className="size-5" />
                ) : (
                  <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Current status
                </p>
                <p className="mt-1 font-display text-base font-semibold sm:text-lg">{status}</p>
              </div>
              {!isError ? (
                <span className="flex size-8 items-center justify-center rounded-full bg-verified/10 text-verified">
                  <Check className="size-4" />
                </span>
              ) : null}
            </div>
            {!isError ? (
              <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-secondary">
                <span className="block h-full w-1/3 animate-[account-progress_2.4s_ease-in-out_infinite] rounded-full bg-primary motion-reduce:animate-none" />
              </div>
            ) : null}
            {isError && onRetry ? (
              <div className="mt-5 flex flex-wrap gap-2">
                <Button onClick={onRetry} className="h-10 rounded-[0.3rem] px-4">
                  <RefreshCw className="size-4" /> Try again
                </Button>
                <Button asChild variant="outline" className="h-10 rounded-[0.3rem] px-4">
                  <Link to="/">
                    Go home <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </div>
            ) : null}
            {!isError ? (
              <p className="mt-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Working on it{" "}
                <span className="ml-1 inline-block animate-pulse text-primary motion-reduce:animate-none">
                  •••
                </span>
              </p>
            ) : null}
          </section>
        </section>

        <div
          aria-hidden="true"
          className="relative mx-auto flex aspect-square w-full max-w-[38rem] items-center justify-center"
        >
          <div className="absolute inset-[4%] rounded-full border border-verified/15" />
          <div className="absolute inset-[12%] animate-[orbit-spin_24s_linear_infinite] rounded-full border border-dashed border-primary/25 motion-reduce:animate-none">
            <span className="absolute left-[18%] top-[10%] size-3 rounded-full border-2 border-background bg-verified shadow-[0_0_0_5px_color-mix(in_srgb,var(--verified)_12%,transparent)]" />
          </div>
          <div className="absolute inset-[20%] animate-[orbit-spin_32s_linear_infinite_reverse] rounded-full border border-verified/20 motion-reduce:animate-none">
            <span className="absolute bottom-[9%] right-[18%] size-2.5 rounded-full border-2 border-background bg-sky-400" />
          </div>
          <div className="absolute inset-[27%] rounded-full border border-primary/35 bg-primary/[0.035] shadow-[0_0_100px_color-mix(in_srgb,var(--primary)_12%,transparent)]" />
          <div className="relative z-10 flex size-[34%] items-center justify-center rounded-full border border-verified/30 bg-card/75 shadow-[0_18px_100px_color-mix(in_srgb,var(--verified)_16%,transparent)] backdrop-blur">
            <div
              className={`flex size-[62%] items-center justify-center rounded-full ${isError ? "bg-destructive/10 text-destructive" : "bg-verified/10 text-verified"}`}
            >
              {isError ? (
                <AlertTriangle className="size-10 sm:size-14" strokeWidth={1.5} />
              ) : isOpening ? (
                <Sparkles className="size-10 sm:size-14" strokeWidth={1.5} />
              ) : (
                <Check
                  className="size-12 animate-[check-pop_700ms_ease-out_both] sm:size-16"
                  strokeWidth={1.8}
                />
              )}
            </div>
          </div>
          <div className="absolute right-[2%] top-[30%] flex items-center gap-3 rounded-[0.3rem] border border-border/70 bg-card/85 px-4 py-3 shadow-xl backdrop-blur animate-[float-y_5s_ease-in-out_infinite] motion-reduce:animate-none sm:right-0 sm:px-5">
            <span className="flex size-8 items-center justify-center rounded-[0.3rem] bg-verified/10 text-verified">
              <ShieldCheck className="size-4" />
            </span>
            <span className="text-xs font-semibold sm:text-sm">Account details</span>
            <span className={`size-2 rounded-full ${isError ? "bg-destructive" : "bg-verified"}`} />
          </div>
          <div className="absolute bottom-[21%] left-[1%] flex items-center gap-3 rounded-[0.3rem] border border-border/70 bg-card/85 px-4 py-3 shadow-xl backdrop-blur animate-[float-y_6s_ease-in-out_infinite_reverse] motion-reduce:animate-none sm:left-0 sm:px-5">
            <span className="size-7 rounded-[0.3rem] border border-primary/40 bg-primary/10" />
            <span className="text-xs font-semibold sm:text-sm">
              {isError ? "Ready to retry" : "Getting things ready"}
            </span>
            <span className="size-2 rounded-full bg-primary" />
          </div>
          <p className="absolute bottom-[5%] flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground sm:text-xs">
            <span className={`size-2 rounded-full ${isError ? "bg-destructive" : "bg-verified"}`} />
            {isError ? "Your progress is safe" : "Preparing your space"}
          </p>
        </div>
      </div>
      <style>{`@keyframes account-progress { 0% { transform: translateX(-110%); } 50% { transform: translateX(100%); } 100% { transform: translateX(310%); } } @keyframes orbit-spin { to { transform: rotate(360deg); } } @keyframes float-y { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-8px); } } @keyframes check-pop { 0% { transform: scale(.55); opacity: 0; } 75% { transform: scale(1.12); opacity: 1; } 100% { transform: scale(1); } }`}</style>
    </main>
  );
}
