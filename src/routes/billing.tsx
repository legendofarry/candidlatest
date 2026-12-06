import { createFileRoute, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BadgeCheck,
  Check,
  ChevronRight,
  CreditCard,
  Flame,
  ReceiptText,
  RotateCw,
  Sparkles,
  WalletCards,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  cancelMyPaymentRequest,
  getMyBilling,
  requestMyBasicDowngrade,
  saveMyPayerProfile,
} from "@/lib/billing.functions";
import { switchMyMembership } from "@/lib/membership.functions";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/billing")({
  head: () => ({ meta: [{ title: "Billing & packages | Candid" }] }),
  component: BillingPage,
});

function BillingPage() {
  const [membershipCardFlipped, setMembershipCardFlipped] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"mpesa" | "airtel">("mpesa");
  const [payerPhone, setPayerPhone] = useState("");
  const [payerName, setPayerName] = useState("");
  const [payerError, setPayerError] = useState("");
  const [billingSheet, setBillingSheet] = useState<"payment-method" | "payment-history" | null>(
    null,
  );

  const isCheckout = useRouterState({
    select: ({ location }) => location.pathname === "/billing/checkout",
  });
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fetchBilling = useServerFn(getMyBilling);
  const cancelPayment = useServerFn(cancelMyPaymentRequest);
  const downgrade = useServerFn(requestMyBasicDowngrade);
  const switchPackage = useServerFn(switchMyMembership);
  const billing = useQuery({
    queryKey: ["billing", user?.uid ?? null],
    queryFn: () => fetchBilling(),
    enabled: Boolean(user),
    refetchInterval: 60_000,
  });
  const downgradeMutation = useMutation({
    mutationFn: () => downgrade(),
    onSuccess: async ({ periodEndsAt }) => {
      await queryClient.invalidateQueries({ queryKey: ["billing"] });
      window.alert(
        `Your Premium access remains active until ${formatDate(periodEndsAt)}. It will then return to Free.`,
      );
    },
    onError: (error) =>
      window.alert(error instanceof Error ? error.message : "Could not update renewal settings."),
  });
  const switchMutation = useMutation({
    mutationFn: (tier: "basic" | "premium") =>
      switchPackage({
        data: { tier, requestId: crypto.randomUUID(), expectedVersion: membership?.version ?? 0 },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["billing"] });
    },
    onError: (error) =>
      window.alert(error instanceof Error ? error.message : "Could not update your package."),
  });
  const savePayer = useServerFn(saveMyPayerProfile);
  const savePayerMutation = useMutation({
    mutationFn: () =>
      savePayer({ data: { provider: paymentMethod, phone: payerPhone, accountName: payerName } }),
    onSuccess: async () => {
      setPayerError("");
      await queryClient.invalidateQueries({ queryKey: ["billing"] });
      setBillingSheet(null);
    },
    onError: (error) =>
      setPayerError(
        error instanceof Error ? error.message : "Could not save your payment details.",
      ),
  });
  const cancelPaymentMutation = useMutation({
    mutationFn: (paymentId: string) => cancelPayment({ data: { paymentId } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["billing"] });
    },
    onError: (error) =>
      window.alert(
        error instanceof Error ? error.message : "Could not cancel this payment request.",
      ),
  });

  const data = billing.data;
  const paymentRows = data?.payments ?? [];
  const billingHistory = data?.history ?? [];
  const membership = data?.membership;
  const currentTier = membership?.tier ?? "basic";
  const isFreeTier = currentTier === "basic";
  const isOfficial = membership?.accountType === "official";
  const plans = data?.packages;
  const awaiting = data?.payments.find(
    (payment) => payment.status === "pending_verification" || payment.status === "awaiting_payment",
  );
  const canRenewPremium = membership?.source === "paid" && membership.assignedTier === "premium";

  useEffect(() => {
    const saved = data?.payerProfile;
    if (!saved) return;
    setPaymentMethod(saved.provider);
    setPayerPhone(saved.phone);
    setPayerName(saved.accountName);
  }, [data?.payerProfile]);

  if (isCheckout) return <Outlet />;

  return (
    <>
      <main className="split-page-root pb-16 md:pb-0">
        <div className="split-page-grid">
          <aside className="relative hidden overflow-hidden bg-[#132523] text-white md:flex md:h-full md:min-h-0 md:items-center">
            <div className="absolute inset-0 bg-[linear-gradient(145deg,#182c28_0%,#17212c_58%,#1d2228_100%)]" />
            <div className="absolute inset-0 opacity-20" aria-hidden="true">
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_18%_18%,#65c5a1,transparent_42%),radial-gradient(ellipse_at_90%_88%,#b2d35b,transparent_42%)]" />
            </div>
            <div className="relative mx-auto w-full max-w-lg px-8 py-20 lg:px-12">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-200">
                Candid membership
              </p>
              <h2 className="mt-8 max-w-md font-display text-4xl font-semibold leading-[1.08] tracking-tight lg:text-5xl">
                Choose what works for you.
              </h2>
              <p className="mt-5 max-w-md text-sm leading-6 text-white/70">
                Stay connected to honest workplace stories on Free, or get more room to explore with
                Premium.
              </p>
              <div className="mt-12 divide-y divide-white/10 border-y border-white/10">
                <div className="flex items-center justify-between gap-4 py-4 text-sm">
                  <span className="text-white/75">Free community access</span>
                  <Check className="size-4 shrink-0 text-emerald-200" />
                </div>
                <div className="flex items-center justify-between gap-4 py-4 text-sm">
                  <span className="text-white/75">Premium tools when you need them</span>
                  <Sparkles className="size-4 shrink-0 text-primary" />
                </div>
              </div>
              <p className="mt-5 text-xs leading-5 text-white/45">
                Your membership helps keep Candid useful and accessible to everyone.
              </p>
            </div>
          </aside>
          <section className="split-page-content min-h-screen md:px-8 md:pb-8 md:pt-6 lg:px-12">
            <div className="mx-auto w-full max-w-4xl px-2 pt-8 sm:px-6 md:px-0 md:pt-0">
              <header className="max-w-5xl">
                <div className="flex items-center gap-2 text-sm font-medium text-primary xl:text-xs xl:uppercase xl:tracking-[0.14em]">
                  <WalletCards className="size-4" /> Billing &amp; packages
                </div>
                <h1 className="mt-4 font-display text-4xl font-semibold tracking-tight sm:text-5xl md:text-3xl lg:text-4xl xl:mt-2 xl:text-[28px]">
                  {isOfficial ? "Official Candid access" : "Your membership"}
                </h1>
                <p className="mt-2 hidden text-xs text-muted-foreground xl:block">
                  Manage your plan, access, and payment details.
                </p>
              </header>

              {billing.isLoading ? (
                <div className="mt-8 rounded-3xl border bg-card p-8 text-sm text-muted-foreground">
                  Loading billing details…
                </div>
              ) : null}
              {billing.error ? (
                <div className="mt-8 rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm text-destructive">
                  {billing.error instanceof Error
                    ? billing.error.message
                    : "Billing information could not be loaded."}
                </div>
              ) : null}

              {data ? (
                <>
                  <section className="home-surface mt-7 hidden rounded-[0.3rem] border border-border p-5 xl:block xl:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-5">
                      <div className="flex min-w-0 items-center gap-4">
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-[0.3rem] bg-primary/10 text-primary">
                          {isFreeTier ? (
                            <Flame className="size-5" />
                          ) : (
                            <Sparkles className="size-5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-muted-foreground">
                            Current package
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <h2 className="font-display text-xl font-semibold">
                              {capitalize(currentTier)}
                            </h2>
                            <span className="rounded-[0.3rem] border border-border px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                              {statusLabel(membership?.status, membership?.source)}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="outline"
                          className="h-9 rounded-[0.3rem] text-xs"
                          onClick={() => setBillingSheet("payment-method")}
                        >
                          <CreditCard className="size-4 text-primary" /> Payment details
                        </Button>
                        <Button
                          variant="ghost"
                          className="h-9 rounded-[0.3rem] text-xs"
                          onClick={() => setBillingSheet("payment-history")}
                        >
                          <ReceiptText className="size-4 text-primary" /> Payment history
                        </Button>
                      </div>
                    </div>
                    <dl className="mt-6 grid grid-cols-3 divide-x divide-border border-t border-border pt-4 text-xs">
                      <div className="pr-4">
                        <dt className="text-muted-foreground">Account</dt>
                        <dd className="mt-1 font-medium">{isOfficial ? "Official" : "Member"}</dd>
                      </div>
                      <div className="px-4">
                        <dt className="text-muted-foreground">Access</dt>
                        <dd className="mt-1 font-medium">
                          {membership?.periodEndsAt
                            ? formatDate(membership.periodEndsAt)
                            : membership?.source === "paid"
                              ? "No expiry"
                              : "Ongoing"}
                        </dd>
                      </div>
                      <div className="pl-4">
                        <dt className="text-muted-foreground">Payment status</dt>
                        <dd className="mt-1 font-medium">
                          {awaiting
                            ? "Payment under review"
                            : membership?.source === "paid"
                              ? "Paid membership"
                              : "No payment required"}
                        </dd>
                      </div>
                    </dl>
                    {awaiting ? (
                      <p className="mt-4 border-t border-border pt-3 text-xs text-amber-200">
                        Payment reference {awaiting.payment_reference} is awaiting verification.
                      </p>
                    ) : null}
                    {membership?.status === "expired" ? (
                      <p className="mt-4 text-xs text-muted-foreground">
                        Your previous paid period has ended. Renew to restore its benefits.
                      </p>
                    ) : null}
                    {!isOfficial &&
                    membership?.source === "paid" &&
                    membership.assignedTier === "premium" &&
                    !membership.cancelAtPeriodEnd ? (
                      <Button
                        className="mt-4 h-9 rounded-[0.3rem] text-xs"
                        variant="outline"
                        disabled={downgradeMutation.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              "Premium access will continue until the current period ends. Your account and content stay intact. Continue?",
                            )
                          )
                            downgradeMutation.mutate();
                        }}
                      >
                        Move to Free at expiry
                      </Button>
                    ) : null}
                  </section>

                  <section className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(15rem,.9fr)] lg:gap-10 xl:hidden">
                    <article className="rounded-[1.7rem] border bg-card p-4 shadow-sm sm:p-5">
                      <div className="mb-3 flex items-center justify-between px-1">
                        <p className="text-xs font-semibold uppercase tracking-[.18em] text-muted-foreground">
                          Membership card
                        </p>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-9 rounded-full"
                          aria-label={
                            membershipCardFlipped ? "Show card front" : "Show card details"
                          }
                          aria-pressed={membershipCardFlipped}
                          onClick={() => setMembershipCardFlipped((value) => !value)}
                        >
                          <RotateCw className="size-4" />
                        </Button>
                      </div>
                      <div className="[perspective:1200px]">
                        <div
                          className="relative min-h-[220px] transition-transform duration-700 ease-[cubic-bezier(.2,.8,.2,1)] [transform-style:preserve-3d] motion-reduce:transition-none"
                          style={{
                            transform: membershipCardFlipped ? "rotateY(180deg)" : "rotateY(0deg)",
                          }}
                        >
                          <div
                            className={cn(
                              "absolute inset-0 overflow-hidden rounded-[1.35rem] border p-5 text-white shadow-xl [backface-visibility:hidden] sm:p-6",
                              isFreeTier
                                ? "border-slate-400/15 bg-gradient-to-br from-[#252b35] via-[#171c25] to-[#0d1118]"
                                : "border-white/10 bg-gradient-to-br from-[#192326] via-[#101719] to-[#080c0e]",
                            )}
                          >
                            <div
                              aria-hidden="true"
                              className={cn(
                                "pointer-events-none absolute -right-12 -top-20 size-56 rounded-full",
                                isFreeTier
                                  ? "border border-slate-300/[0.08] bg-slate-300/[0.025] shadow-[0_0_0_26px_rgba(203,213,225,0.018),0_0_0_54px_rgba(203,213,225,0.012)]"
                                  : "border border-lime-300/10 bg-lime-300/[0.04] shadow-[0_0_0_26px_rgba(190,242,100,0.025),0_0_0_54px_rgba(190,242,100,0.02)]",
                              )}
                            />
                            <div className="relative flex items-start justify-between gap-3">
                              <div className="flex items-center gap-2">
                                <span
                                  className={cn(
                                    "flex size-8 items-center justify-center rounded-xl",
                                    isFreeTier
                                      ? "bg-slate-300 text-slate-900"
                                      : "bg-lime-300 text-slate-950",
                                  )}
                                >
                                  <Flame className="size-4" />
                                </span>
                                <span className="font-display text-sm font-semibold tracking-wide">
                                  Candid
                                </span>
                              </div>
                              <span
                                className={cn(
                                  "rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[.16em]",
                                  isFreeTier
                                    ? "border-slate-300/15 bg-slate-300/[0.07] text-slate-300"
                                    : "border-lime-200/20 bg-lime-200/10 text-lime-200",
                                )}
                              >
                                {statusLabel(membership?.status, membership?.source)}
                              </span>
                            </div>
                            <div className="relative mt-5 flex items-center gap-3">
                              <div
                                aria-hidden="true"
                                className={cn(
                                  "grid size-10 grid-cols-2 overflow-hidden rounded-lg border p-1",
                                  isFreeTier
                                    ? "border-slate-300/20 bg-gradient-to-br from-slate-300/80 to-slate-500/60"
                                    : "border-amber-100/30 bg-gradient-to-br from-amber-100/90 to-amber-400/70",
                                )}
                              >
                                <span
                                  className={cn(
                                    "rounded-tl border-b border-r",
                                    isFreeTier ? "border-slate-800/20" : "border-amber-900/25",
                                  )}
                                />
                                <span
                                  className={cn(
                                    "rounded-tr border-b",
                                    isFreeTier ? "border-slate-800/20" : "border-amber-900/25",
                                  )}
                                />
                                <span
                                  className={cn(
                                    "rounded-bl border-r",
                                    isFreeTier ? "border-slate-800/20" : "border-amber-900/25",
                                  )}
                                />
                                <span className="rounded-br" />
                              </div>
                              <CreditCard aria-hidden="true" className="size-5 text-white/50" />
                            </div>
                            <div className="relative mt-4 flex items-end justify-between gap-3">
                              <div>
                                <p className="text-[10px] uppercase tracking-[.2em] text-white/50">
                                  Current package
                                </p>
                                <p className="mt-1 font-display text-2xl font-semibold tracking-wide">
                                  {capitalize(currentTier)}
                                </p>
                              </div>
                              <p
                                className={cn(
                                  "text-right text-xs font-medium",
                                  isFreeTier ? "text-slate-300" : "text-lime-200",
                                )}
                              >
                                {membership?.source === "paid"
                                  ? "CANDID MEMBER"
                                  : "CANDID COMMUNITY"}
                              </p>
                            </div>
                            {awaiting ? (
                              <div className="relative mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px]">
                                <span className="text-white/65">
                                  Payment awaiting verification · {awaiting.payment_reference}
                                </span>
                                <span className="shrink-0 font-semibold text-amber-200">
                                  Pending
                                </span>
                              </div>
                            ) : null}
                          </div>
                          <div
                            className={cn(
                              "absolute inset-0 overflow-hidden rounded-[1.35rem] border p-5 text-white shadow-xl [backface-visibility:hidden] [transform:rotateY(180deg)] sm:p-6",
                              isFreeTier
                                ? "border-slate-400/15 bg-gradient-to-br from-[#252b35] via-[#171c25] to-[#0d1118]"
                                : "border-white/10 bg-gradient-to-br from-[#182225] via-[#0e1416] to-[#080b0c]",
                            )}
                          >
                            <div
                              aria-hidden="true"
                              className={cn(
                                "-mx-5 mt-2 h-10 sm:-mx-6",
                                isFreeTier ? "bg-[#090c12]" : "bg-[#050708]",
                              )}
                            />
                            <div className="mt-5 grid grid-cols-2 gap-3">
                              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                                <p className="text-[10px] uppercase tracking-[.15em] text-white/50">
                                  Start
                                </p>
                                <p className="mt-2 text-sm font-semibold">
                                  {formatDate(membership?.startedAt)}
                                </p>
                              </div>
                              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                                <p className="text-[10px] uppercase tracking-[.15em] text-white/50">
                                  {membership?.cancelAtPeriodEnd ? "Access expires" : "Expires"}
                                </p>
                                <p className="mt-2 text-sm font-semibold">
                                  {membership?.periodEndsAt
                                    ? formatDate(membership.periodEndsAt)
                                    : "No expiry"}
                                </p>
                              </div>
                            </div>
                            <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                              <p className="text-[10px] uppercase tracking-[.18em] text-white/45">
                                Candid membership
                              </p>
                              <span
                                className={cn(
                                  "text-xs font-semibold",
                                  isFreeTier ? "text-slate-300" : "text-lime-200",
                                )}
                              >
                                {capitalize(currentTier)} ·{" "}
                                {statusLabel(membership?.status, membership?.source)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                      {membership?.status === "expired" ? (
                        <p className="mt-3 px-1 text-sm text-muted-foreground">
                          Your previous paid period has ended. Renew to restore its benefits.
                        </p>
                      ) : null}
                      {!isOfficial &&
                      membership?.source === "paid" &&
                      membership.assignedTier === "premium" &&
                      !membership.cancelAtPeriodEnd ? (
                        <Button
                          className="mt-3 rounded-xl"
                          variant="outline"
                          disabled={downgradeMutation.isPending}
                          onClick={() => {
                            if (
                              window.confirm(
                                "Premium access will continue until the current period ends. Your account and content stay intact. Continue?",
                              )
                            )
                              downgradeMutation.mutate();
                          }}
                        >
                          Move to Free at expiry
                        </Button>
                      ) : null}
                    </article>
                    <aside className="hidden min-h-[22rem] flex-col justify-between border-l border-border py-3 pl-6 lg:flex">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[.18em] text-muted-foreground">
                          Membership details
                        </p>
                        <div className="mt-5">
                          <p className="text-sm text-muted-foreground">Current package</p>
                          <p className="mt-1 font-display text-2xl font-semibold">
                            {capitalize(currentTier)}
                          </p>
                        </div>
                        <dl className="mt-6 space-y-4 text-sm">
                          <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
                            <dt className="text-muted-foreground">Status</dt>
                            <dd className="font-medium">
                              {statusLabel(membership?.status, membership?.source)}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
                            <dt className="text-muted-foreground">Account</dt>
                            <dd className="font-medium">{isOfficial ? "Official" : "Member"}</dd>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <dt className="text-muted-foreground">
                              {membership?.source === "paid"
                                ? membership.cancelAtPeriodEnd
                                  ? "Access ends"
                                  : "Renews"
                                : "Access"}
                            </dt>
                            <dd className="text-right font-medium">
                              {membership?.periodEndsAt
                                ? formatDate(membership.periodEndsAt)
                                : membership?.source === "paid"
                                  ? "No expiry"
                                  : "Ongoing"}
                            </dd>
                          </div>
                        </dl>
                      </div>
                      <div className="mt-8 space-y-2">
                        <Button
                          variant="outline"
                          className="w-full justify-between rounded-xl"
                          onClick={() => setBillingSheet("payment-method")}
                        >
                          <span className="flex items-center gap-2">
                            <CreditCard className="size-4 text-primary" /> Payment details
                          </span>
                          <ChevronRight className="size-4 text-muted-foreground" />
                        </Button>
                        <Button
                          variant="ghost"
                          className="w-full justify-between rounded-xl"
                          onClick={() => setBillingSheet("payment-history")}
                        >
                          <span className="flex items-center gap-2">
                            <ReceiptText className="size-4 text-primary" /> Payment history
                          </span>
                          <ChevronRight className="size-4 text-muted-foreground" />
                        </Button>
                      </div>
                    </aside>
                    <div className="hidden grid-cols-2 gap-2 md:grid lg:hidden">
                      <Button
                        variant="outline"
                        className="justify-start rounded-xl"
                        onClick={() => setBillingSheet("payment-method")}
                      >
                        <CreditCard className="size-4 text-primary" /> Payment details
                      </Button>
                      <Button
                        variant="outline"
                        className="justify-start rounded-xl"
                        onClick={() => setBillingSheet("payment-history")}
                      >
                        <ReceiptText className="size-4 text-primary" /> Payment history
                      </Button>
                    </div>
                  </section>

                  {!isOfficial ? (
                    <section className="mt-10 xl:mt-8">
                      <div className="mb-5 flex items-end justify-between gap-4 xl:mb-4">
                        <div>
                          <h2 className="font-display text-2xl font-semibold xl:text-lg">
                            Choose your plan
                          </h2>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Compare the features included with each package.
                          </p>
                        </div>
                      </div>
                      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-2">
                        {(["basic", "premium"] as const).map((tier) => {
                          const plan = plans?.[tier];
                          if (!plan) return null;
                          const current = currentTier === tier;
                          const renew =
                            tier === membership?.assignedTier &&
                            canRenewPremium &&
                            membership?.status === "expired";
                          const pending = data.payments.some(
                            (payment) =>
                              payment.package_id === tier &&
                              ["awaiting_payment", "pending_verification"].includes(payment.status),
                          );
                          const paidActive =
                            membership?.source === "paid" &&
                            membership.status === "active" &&
                            Boolean(membership.periodEndsAt);
                          const available = tier === "basic" || plan.enabled;
                          const switching = downgradeMutation.isPending || switchMutation.isPending;
                          const handleChoose = () => {
                            if (tier === "basic") {
                              if (paidActive) {
                                if (
                                  window.confirm(
                                    "Your paid access will continue through its current period, then return to Free. Continue?",
                                  )
                                )
                                  downgradeMutation.mutate();
                              } else {
                                switchMutation.mutate("basic");
                              }
                            } else {
                              void navigate({
                                to: "/billing/checkout",
                                search: {
                                  tier,
                                  renewal:
                                    renew || (tier === membership?.assignedTier && canRenewPremium),
                                },
                              });
                            }
                          };
                          const Icon = tier === "basic" ? Flame : Sparkles;
                          return (
                            <article
                              key={tier}
                              className={cn(
                                "flex min-h-[300px] flex-col rounded-[1.6rem] border bg-card p-6 shadow-sm xl:min-h-0 xl:rounded-[0.3rem] xl:p-5 xl:shadow-none",
                                current && "border-primary/60 ring-1 ring-primary/20",
                                !available && "opacity-60",
                              )}
                            >
                              <div className="flex items-center gap-3">
                                <span className="flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary xl:size-9 xl:rounded-[0.3rem]">
                                  <Icon className="size-5 xl:size-4" />
                                </span>
                                <div>
                                  <h3 className="font-display text-xl font-semibold xl:text-base">
                                    {plan.name}
                                  </h3>
                                  <p className="text-xs text-muted-foreground">
                                    {plan.billing_period}
                                  </p>
                                </div>
                              </div>
                              <p className="mt-6 font-display text-3xl font-semibold xl:mt-5 xl:text-2xl">
                                {plan.price_kes === 0
                                  ? "Free"
                                  : `KSh ${plan.price_kes.toLocaleString("en-KE")}`}
                                <span className="ml-1 text-sm font-normal text-muted-foreground">
                                  {plan.price_kes > 0 ? "/ month" : ""}
                                </span>
                              </p>
                              <ul className="mt-5 flex-1 space-y-2 border-t pt-5 xl:mt-4 xl:pt-4">
                                {plan.benefits.map((benefit) => (
                                  <li
                                    key={benefit}
                                    className="flex gap-2 text-sm text-muted-foreground xl:text-xs xl:leading-5"
                                  >
                                    <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                                    {benefit}
                                  </li>
                                ))}
                              </ul>
                              <Button
                                className="mt-6 w-full rounded-xl xl:mt-5 xl:h-10 xl:rounded-[0.3rem]"
                                variant={current ? "outline" : "default"}
                                disabled={current || !available || pending || switching}
                                onClick={handleChoose}
                              >
                                {current
                                  ? "Current package"
                                  : switching
                                    ? "Updating…"
                                    : pending
                                      ? "Payment in review"
                                      : !available
                                        ? "Unavailable"
                                        : tier === "basic" && paidActive
                                          ? membership?.cancelAtPeriodEnd
                                            ? "Free scheduled"
                                            : "Move to Free at expiry"
                                          : renew ||
                                              (tier === membership?.assignedTier && canRenewPremium)
                                            ? "Renew Premium"
                                            : `Choose ${plan.name}`}
                                <ChevronRight className="ml-auto size-4" />
                              </Button>
                            </article>
                          );
                        })}
                      </div>
                    </section>
                  ) : null}
                </>
              ) : null}
            </div>
          </section>
        </div>
      </main>
      <Dialog
        open={billingSheet !== null}
        onOpenChange={(open) => setBillingSheet(open ? billingSheet : null)}
      >
        <DialogContent className="w-[min(36rem,calc(100vw_-_2rem))] max-h-[85vh] overflow-y-auto rounded-[0.3rem] p-5 sm:p-6">
          {billingSheet === "payment-method" ? (
            <>
              <DialogHeader className="text-left">
                <DialogTitle>Your payment details</DialogTitle>
                <DialogDescription>
                  The mobile money account you will pay{" "}
                  <span className="font-medium text-foreground">from</span>. When you pay, the
                  Candid team sees these details next to your payment so we can match it and
                  activate your plan faster.
                </DialogDescription>
              </DialogHeader>
              <form
                className="mt-2 space-y-4 pb-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  setPayerError("");
                  savePayerMutation.mutate();
                }}
              >
                <div>
                  <p className="mb-2 text-sm font-medium">1. Which service do you pay with?</p>
                  <div className="grid grid-cols-2 gap-2 rounded-full border border-border bg-secondary/50 p-1">
                    {(["mpesa", "airtel"] as const).map((provider) => (
                      <button
                        key={provider}
                        type="button"
                        onClick={() => setPaymentMethod(provider)}
                        aria-pressed={paymentMethod === provider}
                        className={cn(
                          "rounded-full px-3 py-2 text-sm font-medium transition-colors",
                          paymentMethod === provider
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground",
                        )}
                      >
                        {provider === "mpesa" ? "M-Pesa" : "Airtel Money"}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="grid gap-1.5 text-sm font-medium">
                  2. Phone number you will pay with
                  <Input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={payerPhone}
                    onChange={(event) => setPayerPhone(event.target.value)}
                    placeholder={paymentMethod === "mpesa" ? "0712 345 678" : "0733 123 456"}
                  />
                  <span className="text-xs font-normal text-muted-foreground">
                    Your own {paymentMethod === "mpesa" ? "M-Pesa" : "Airtel Money"} number — the
                    one the money leaves from.
                  </span>
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  3. Official name on that account
                  <Input
                    autoComplete="name"
                    value={payerName}
                    onChange={(event) => setPayerName(event.target.value)}
                    placeholder="e.g. Jane Wanjiru Mwangi"
                  />
                  <span className="text-xs font-normal text-muted-foreground">
                    Exactly as it shows on your{" "}
                    {paymentMethod === "mpesa" ? "M-Pesa" : "Airtel Money"} confirmation message.
                  </span>
                </label>
                {payerError ? (
                  <p role="alert" className="text-sm text-destructive">
                    {payerError}
                  </p>
                ) : null}
                <Button
                  type="submit"
                  className="w-full rounded-xl"
                  disabled={savePayerMutation.isPending}
                >
                  {savePayerMutation.isPending ? "Saving…" : "Save my payment details"}
                </Button>
                <p className="text-center text-xs text-muted-foreground">
                  Candid&apos;s own pay-to number is shown at checkout, not here.
                </p>
              </form>
            </>
          ) : (
            <>
              <DialogHeader className="text-left">
                <DialogTitle>Payment history</DialogTitle>
                <DialogDescription>
                  Recent payment requests, approvals, and subscription periods.
                </DialogDescription>
              </DialogHeader>
              <div className="mt-2 space-y-3 pb-2">
                {paymentRows.length === 0 && billingHistory.length === 0 ? (
                  <div className="rounded-2xl border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
                    No billing activity yet.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-2xl border bg-card">
                    {paymentRows.map((payment) => (
                      <div
                        key={payment.id}
                        className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 last:border-0"
                      >
                        <div>
                          <p className="font-medium">
                            {payment.package_name} · KSh{" "}
                            {payment.expected_amount_kes.toLocaleString("en-KE")}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {payment.payment_reference} ·{" "}
                            {formatDate(payment.submitted_at || payment.created_at)}
                          </p>
                          {payment.rejection_reason ? (
                            <p className="mt-1 text-xs text-destructive">
                              {payment.rejection_reason}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm capitalize text-muted-foreground">
                            {payment.status.replaceAll("_", " ")}
                          </span>
                          {["awaiting_payment", "pending_verification"].includes(payment.status) ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={cancelPaymentMutation.isPending}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    "Cancel this payment request? If you already sent money, cancelling the request will not reverse or refund the M-Pesa transfer.",
                                  )
                                )
                                  cancelPaymentMutation.mutate(payment.id);
                              }}
                            >
                              Cancel
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                    {billingHistory.map((period) => (
                      <div
                        key={period.id}
                        className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3"
                      >
                        <div>
                          <p className="font-medium">
                            {String(period["package_name"] ?? "Premium")} subscription
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {formatDate(String(period["starts_at"] ?? ""))} –{" "}
                            {formatDate(String(period["ends_at"] ?? ""))}
                          </p>
                        </div>
                        <span className="text-sm text-muted-foreground">
                          KSh {Number(period["amount_kes"] ?? 0).toLocaleString("en-KE")} · M-Pesa
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Outlet />
    </>
  );
}

function capitalize(value: string) {
  return value ? (value === "basic" ? "Free" : value[0]!.toUpperCase() + value.slice(1)) : "Free";
}
function paymentModeLabel(mode: "paybill" | "till" | "send_money" | null) {
  if (mode === "paybill") return "M-Pesa Paybill";
  if (mode === "till") return "M-Pesa Till";
  if (mode === "send_money") return "M-Pesa Send Money";
  return "Manual M-Pesa";
}
function statusLabel(status?: string, source?: string) {
  if (source === "complimentary") return "Complimentary";
  if (status === "expired") return "Expired";
  if (status === "cancelled") return "Ends at period expiry";
  if (status === "past_due") return "Payment due";
  return "Active";
}
function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-KE", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Africa/Nairobi",
      });
}
