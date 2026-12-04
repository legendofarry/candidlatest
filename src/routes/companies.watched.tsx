import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type CSSProperties } from "react";
import { ArrowUpRight, Bell, Building2, Crosshair, EyeOff, Loader2, MessageSquareText, Radar, Search, Sparkles, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CompanyWatchButton } from "@/components/site/company-watch-button";
import { CompanyLogo } from "@/components/site/company-logo";
import { CompanyVerifiedBadge } from "@/components/site/company-verified-badge";
import { getCompanySignal } from "@/components/site/company-hero";
import { useAuth } from "@/hooks/useAuth";
import { useWatchedCompanies } from "@/hooks/use-watched-companies";
import { listCompanyScores } from "@/lib/public.functions";
import { getCompanyAccent } from "@/lib/company-branding";
import { formatCount } from "@/lib/utils";

export const Route = createFileRoute("/companies/watched")({
  head: () => ({
    meta: [
      { title: "My Radar — tracked companies | Candid" },
      {
        name: "description",
        content: "Track Kenyan employers and get alerts when new workplace stories are published.",
      },
      { property: "og:title", content: "My Radar — tracked companies | Candid" },
      { property: "og:description", content: "Your personal watchlist of Kenyan employers on Candid." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: WatchedCompaniesPage,
});

function WatchedCompaniesPage() {
  const { user } = useAuth();
  const watches = useWatchedCompanies();
  const scores = useQuery({ queryKey: ["company-scores"], queryFn: () => listCompanyScores(), enabled: Boolean(user) });
  const [q, setQ] = useState("");

  const scoreById = useMemo(
    () => new Map((scores.data?.companies ?? []).map((c) => [c.company_id, c])),
    [scores.data],
  );
  const list = (watches.data ?? []).filter((w) => w.company_name.toLowerCase().includes(q.trim().toLowerCase()));
  const rated = (watches.data ?? []).map((w) => Number(scoreById.get(w.company_id)?.overall ?? NaN)).filter((n) => !Number.isNaN(n));
  const avg = rated.length ? (rated.reduce((a, b) => a + b, 0) / rated.length).toFixed(1) : "—";
  const totalStories = (watches.data ?? []).reduce((t, w) => t + Number(scoreById.get(w.company_id)?.story_count ?? 0), 0);
  const watchedRows = watches.data ?? [];
  const suggested = (scores.data?.companies ?? [])
    .filter((company) => company.company_id && company.slug && company.name && !watches.ids.has(company.company_id))
    .sort((a, b) => Number(b.story_count ?? 0) - Number(a.story_count ?? 0))
    .slice(0, 4);
  const recentAlerts = watchedRows
    .filter((watch) => watch.last_notified_at && !Number.isNaN(Date.parse(watch.last_notified_at)))
    .sort((a, b) => Date.parse(b.last_notified_at!) - Date.parse(a.last_notified_at!))
    .slice(0, 4);
  const freshAlertCount = watchedRows.filter((watch) =>
    watch.last_notified_at && !Number.isNaN(Date.parse(watch.last_notified_at)) && Date.now() - Date.parse(watch.last_notified_at) < 7 * 864e5,
  ).length;
  const maxWatchedStories = Math.max(1, ...watchedRows.map((watch) => Number(scoreById.get(watch.company_id)?.story_count ?? 0)));

  return (
    <main className="mx-0 w-full max-w-none xl:pl-0 xl:pb-8 xl:pt-4">
      <div className="hidden xl:grid xl:grid-cols-[minmax(0,1fr)_300px] xl:items-start xl:gap-5">
        <div className="min-w-0 space-y-4">
          <header className="relative isolate overflow-hidden rounded-[0.3rem] border border-border bg-[linear-gradient(115deg,#17221b_0%,#111217_62%,#111218_100%)] px-6 py-6 xl:px-8 xl:py-7">
            <Crosshair aria-hidden="true" className="pointer-events-none absolute -right-6 -top-10 size-48 rotate-12 text-primary opacity-[0.11]" strokeWidth={1.2} />
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
              <span className="relative inline-flex size-2"><span className="sonar-ping absolute inset-0 rounded-full bg-primary" /><span className="relative size-2 rounded-full bg-primary" /></span>
              My radar
            </p>
            <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">Tracked companies</h1>
            <p className="mt-1 max-w-4xl text-sm leading-6 text-muted-foreground">
              Get an alert when a new story about an employer goes live. Companies never see who tracks them.
            </p>
          </header>

          <dl className="grid grid-cols-4 gap-3">
            <DesktopStat icon={Crosshair} label="Tracked" value={String(watchedRows.length)} detail="on your radar" />
            <DesktopStat icon={MessageSquareText} label="Stories" value={formatCount(totalStories)} detail="across tracked companies" />
            <DesktopStat icon={Star} label="Avg score" value={avg} detail={rated.length ? "member ratings" : "needs more ratings"} />
            <DesktopStat icon={Bell} label="Alerts" value={String(freshAlertCount)} detail="new stories this week" />
          </dl>

          <section className="overflow-hidden rounded-[0.3rem] border border-border bg-card/55">
            <header className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
              <div>
                <h2 className="text-base font-semibold">Your companies</h2>
                <p className="mt-0.5 text-[11px] text-muted-foreground">Private to you · {watchedRows.length} tracked</p>
              </div>
              <label className="flex h-10 w-72 items-center gap-2 rounded-[0.3rem] border border-border bg-background/70 px-3 text-sm text-muted-foreground focus-within:border-primary/60">
                <Search className="size-4 shrink-0" />
                <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search your radar" className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground" />
              </label>
            </header>
            {!user ? (
              <div className="flex items-center justify-between gap-4 px-4 py-6">
                <div><p className="text-sm font-semibold">Sign in to build your radar</p><p className="mt-1 text-xs text-muted-foreground">Track employers and get alerts when new stories are published.</p></div>
                <Button asChild size="sm" className="h-8 rounded-[0.3rem] text-xs"><Link to="/auth">Sign in <ArrowUpRight className="size-3.5" /></Link></Button>
              </div>
            ) : watches.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground"><Loader2 className="size-4 animate-spin" />Scanning your radar…</div>
            ) : watches.isError ? (
              <div role="alert" className="flex items-center justify-between gap-4 px-4 py-6"><p className="text-xs text-danger">Your radar could not be loaded.</p><Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => void watches.refetch()}>Try again</Button></div>
            ) : list.length ? (
              <ul className="divide-y divide-border">
                {list.map((watch) => {
                  const score = scoreById.get(watch.company_id) ?? null;
                  const signal = getCompanySignal(score);
                  const overall = score?.overall !== null && score?.overall !== undefined ? Number(score.overall) : null;
                  const storyCount = Number(score?.story_count ?? 0);
                  const activity = Math.min(100, (storyCount / maxWatchedStories) * 100);
                  return (
                    <li key={watch.company_id} className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-secondary/25">
                      <Link to="/companies/$slug" params={{ slug: watch.company_slug }} className="flex min-w-0 flex-1 items-center gap-3 rounded-[0.3rem] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <CompanyLogo name={watch.company_name} sizeClassName="size-10 rounded-[0.3rem]" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1 truncate text-xs font-semibold">{watch.company_name}{score?.verified ? <CompanyVerifiedBadge className="size-3.5" /> : null}<ArrowUpRight className="size-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" /></span>
                          <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">{score?.industry ?? "Company"} · {score?.county ?? "Kenya"}</span>
                          <span className={`mt-1 block truncate text-[10px] ${signal.tone === "good" ? "text-verified" : signal.tone === "danger" ? "text-danger" : "text-muted-foreground"}`}>{signal.label}</span>
                        </span>
                      </Link>
                      <div className="hidden w-32 shrink-0 sm:block">
                        <div className="h-1 overflow-hidden rounded-full bg-secondary"><span className="block h-full rounded-full bg-primary" style={{ width: `${activity}%` }} /></div>
                        <p className="mt-1 text-[10px] text-muted-foreground">{formatCount(storyCount)} stories · since {new Date(watch.watched_at).toLocaleDateString(undefined, { month: "short", year: "numeric" })}</p>
                      </div>
                      <span className={`w-10 text-right font-display text-sm font-semibold tabular-nums ${overall === null ? "text-muted-foreground" : overall >= 3.5 ? "text-verified" : overall >= 2.5 ? "text-primary" : "text-danger"}`}>{overall === null ? "—" : overall.toFixed(1)}</span>
                      <CompanyWatchButton companyId={watch.company_id} companySlug={watch.company_slug} companyName={watch.company_name} variant="radar" />
                    </li>
                  );
                })}
              </ul>
            ) : watchedRows.length ? (
              <p className="px-4 py-8 text-center text-xs text-muted-foreground">No tracked company matches “{q}”.</p>
            ) : (
              <div className="flex items-center justify-between gap-4 px-4 py-6">
                <div><p className="text-sm font-semibold">Your radar is empty</p><p className="mt-1 text-xs text-muted-foreground">Track an employer to get alerts when new stories are published.</p></div>
                <Button asChild size="sm" className="h-8 rounded-[0.3rem] text-xs"><Link to="/companies">Browse companies <ArrowUpRight className="size-3.5" /></Link></Button>
              </div>
            )}
          </section>
          {suggested.length ? (
            <section>
              <h2 className="mb-2 text-xs font-semibold">Popular employers</h2>
              <div className="grid grid-cols-2 gap-3">
                {suggested.slice(0, 2).map((company) => (
                  <Link key={company.company_id} to="/companies/$slug" params={{ slug: company.slug! }} className="flex min-w-0 items-center gap-2.5 rounded-[0.3rem] border border-border bg-card/55 px-3 py-2.5 transition-colors hover:bg-secondary/35">
                    <Building2 className="size-5 shrink-0 text-primary" />
                    <span className="min-w-0"><span className="block truncate text-xs font-semibold">{company.name}</span><span className="block truncate text-[10px] text-muted-foreground">{company.industry ?? "Employer"} · {formatCount(company.story_count ?? 0)} stories{company.overall !== null ? ` · ★ ${Number(company.overall).toFixed(1)}` : ""}</span></span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <aside className="space-y-4">
          <section className="rounded-[0.3rem] border border-border bg-card/60 p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-primary" />Suggested to track</h2>
            {!user ? <p className="mt-3 text-xs text-muted-foreground">Sign in to get employer suggestions for your radar.</p> : scores.isLoading ? <p className="mt-4 text-xs text-muted-foreground">Finding employers to follow…</p> : scores.isError || scores.data?.error ? <p className="mt-3 text-xs text-muted-foreground">Employer suggestions are temporarily unavailable.</p> : suggested.length ? (
              <ul className="mt-3 space-y-2.5">
                {suggested.map((company) => (
                  <li key={company.company_id} className="flex items-center gap-2">
                    <Link to="/companies/$slug" params={{ slug: company.slug! }} className="flex min-w-0 flex-1 items-center gap-2 rounded-[0.3rem]">
                      <CompanyLogo name={company.name!} sizeClassName="size-9 rounded-[0.3rem]" />
                      <span className="min-w-0"><span className="block truncate text-xs font-medium">{company.name}</span><span className="block truncate text-[10px] text-muted-foreground">{company.industry ?? "Employer"} · {formatCount(company.story_count ?? 0)} stories</span></span>
                    </Link>
                    <CompanyWatchButton companyId={company.company_id!} companySlug={company.slug!} companyName={company.name!} variant="radar" />
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-xs text-muted-foreground">You’re tracking every employer in the directory.</p>}
          </section>

          <section className="rounded-[0.3rem] border border-border bg-card/60 p-4">
            <h2 className="text-sm font-semibold">Recent alerts</h2>
            {recentAlerts.length ? (
              <ul className="mt-3 space-y-3">
                {recentAlerts.map((watch) => (
                  <li key={`${watch.company_id}:${watch.last_notified_event_id ?? watch.last_notified_at}`} className="flex items-center gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-[0.3rem] bg-primary/10 text-primary"><MessageSquareText className="size-4" /></span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium">New story about {watch.company_name}</span><time className="block text-[10px] text-muted-foreground">{relativeTime(watch.last_notified_at!)}</time></span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-xs text-muted-foreground">New story alerts for your tracked companies will appear here.</p>}
          </section>

          <section className="rounded-[0.3rem] border border-border bg-[linear-gradient(135deg,#151d17,#101116_78%)] p-4">
            <EyeOff className="size-4 text-primary" />
            <h2 className="mt-2 text-sm font-semibold">Your radar is private</h2>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">Employers can’t see who tracks them. Alerts arrive only in your notifications.</p>
          </section>

          <Link to="/companies" className="flex items-center justify-between rounded-[0.3rem] border border-border px-3 py-2.5 text-xs text-muted-foreground transition-colors hover:bg-secondary/40 hover:text-foreground"><span className="flex items-center gap-2"><Building2 className="size-4" />Explore the company directory</span><ArrowUpRight className="size-3.5" /></Link>
        </aside>
      </div>

      <div className="xl:hidden">
      <header className="relative isolate overflow-hidden border-b border-border/60 pb-6 pt-2">
        <div aria-hidden className="signal-grid pointer-events-none absolute inset-0 -z-10 opacity-30 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
          <span className="relative inline-flex size-2">
            <span className="sonar-ping absolute inset-0 rounded-full bg-primary" />
            <span className="relative size-2 rounded-full bg-primary" />
          </span>
          My Radar
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight md:text-4xl">Tracked companies</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Get an alert the moment a new story about one of these employers goes live. Companies never see who tracks them.
        </p>

        {user && watches.data?.length ? (
          <>
            <dl className="mt-6 grid grid-cols-3 divide-x divide-border/60 border-y border-border/60">
              <Stat label="Tracked" value={String(watches.data.length)} />
              <Stat label="Stories" value={formatCount(totalStories)} />
              <Stat label="Avg score" value={avg} />
            </dl>
            <label className="mt-4 flex h-11 items-center gap-2 rounded-full border border-border/70 bg-background/60 px-4 focus-within:border-primary/60">
              <Search className="size-4 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search your radar"
                className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </label>
          </>
        ) : null}
      </header>

      {!user ? (
        <Empty title="Sign in to build your radar" body="Track employers and hear about new stories first." cta={<Link to="/auth">Sign in</Link>} />
      ) : watches.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Scanning your radar…
        </div>
      ) : watches.isError ? (
        <section role="alert" className="py-12 text-center">
          <p className="text-sm text-danger">
            {watches.error instanceof Error ? watches.error.message : "Your radar could not be loaded."}
          </p>
          <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => void watches.refetch()}>
            Try again
          </Button>
        </section>
      ) : watches.data?.length ? (
        <ul className="divide-y divide-border/60">
          {list.map((watch, index) => {
            const score = scoreById.get(watch.company_id) ?? null;
            const accent = getCompanyAccent(watch.company_name);
            const overall = score?.overall !== null && score?.overall !== undefined ? Number(score.overall) : null;
            const signal = getCompanySignal(score);
            const fresh = Boolean(
              watch.last_notified_event_id &&
                watch.last_notified_at &&
                Date.now() - Date.parse(watch.last_notified_at) < 7 * 864e5,
            );
            return (
              <li
                key={watch.company_id}
                className="hero-resolve group relative flex items-center gap-4 py-5"
                style={{ animationDelay: `${Math.min(index, 10) * 70}ms`, "--accent-brand": accent } as CSSProperties}
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 -left-4 w-1 rounded-full opacity-0 transition-opacity group-hover:opacity-100"
                  style={{ background: accent }}
                />
                <Link
                  to="/companies/$slug"
                  params={{ slug: watch.company_slug }}
                  className="flex min-w-0 flex-1 items-center gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="relative shrink-0">
                    <CompanyLogo name={watch.company_name} sizeClassName="size-12 rounded-2xl" />
                    <span className="absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-background">
                      <span className="relative inline-flex size-2">
                        {fresh ? <span className="sonar-ping absolute inset-0 rounded-full bg-primary" /> : null}
                        <span className={`relative size-2 rounded-full ${fresh ? "bg-primary" : "bg-muted-foreground/50"}`} />
                      </span>
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 truncate font-semibold">
                      {watch.company_name}
                      {scoreById.get(watch.company_id)?.verified ? <CompanyVerifiedBadge /> : null}
                      <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    </span>
                    <span
                      className={`mt-0.5 block truncate text-xs ${signal.tone === "good" ? "text-verified" : signal.tone === "danger" ? "text-danger" : "text-muted-foreground"}`}
                    >
                      {signal.label}
                    </span>
                    <span className="mt-1 block text-[11px] text-muted-foreground">
                      {formatCount(score?.story_count ?? 0)} stories · tracking since{" "}
                      {new Date(watch.watched_at).toLocaleDateString(undefined, { month: "short", year: "numeric" })}
                    </span>
                  </span>
                  <span className={`hidden font-display text-xl font-bold tabular-nums sm:block ${overall === null ? "text-muted-foreground" : overall >= 3.5 ? "text-verified" : overall >= 2.5 ? "text-primary" : "text-danger"}`}>
                    {overall === null ? "—" : overall.toFixed(1)}
                  </span>
                </Link>
                <CompanyWatchButton
                  companyId={watch.company_id}
                  companySlug={watch.company_slug}
                  companyName={watch.company_name}
                  variant="compact"
                />
              </li>
            );
          })}
          {list.length === 0 ? <li className="py-10 text-center text-sm text-muted-foreground">No tracked company matches “{q}”.</li> : null}
        </ul>
      ) : (
        <Empty
          title="Your radar is empty"
          body="Open any employer and tap “Track company” to hear about new stories."
          cta={<Link to="/companies">Browse companies</Link>}
        />
      )}
      </div>
    </main>
  );
}

function DesktopStat({ icon: Icon, label, value, detail }: { icon: typeof Crosshair; label: string; value: string; detail: string }) {
  return (
    <div className="rounded-[0.3rem] border border-border bg-card/55 p-3.5">
      <div className="flex items-center justify-between gap-2"><dt className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{label}</dt><span className="grid size-7 place-items-center rounded-[0.3rem] bg-primary/10 text-primary"><Icon className="size-3.5" /></span></div>
      <dd className="mt-2 font-display text-2xl font-semibold tabular-nums">{value}</dd>
      <p className="mt-0.5 text-[10px] text-muted-foreground">{detail}</p>
    </div>
  );
}

function relativeTime(value: string) {
  const elapsed = Math.max(0, Date.now() - Date.parse(value));
  const hours = Math.floor(elapsed / 3_600_000);
  if (hours < 1) return "Just now";
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-3 py-3 first:pl-0">
      <dt className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-display text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function Empty({ title, body, cta }: { title: string; body: string; cta: React.ReactNode }) {
  return (
    <section className="flex flex-col items-center py-16 text-center">
      <div className="relative grid size-20 place-items-center">
        <span className="sonar-ping absolute inset-2 rounded-full border border-primary/50" />
        <span className="absolute inset-0 rounded-full border border-border" />
        <span className="absolute inset-4 rounded-full border border-border/60" />
        <Radar className="size-7 text-primary" />
      </div>
      <h2 className="mt-5 font-semibold">{title}</h2>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>
      <Button asChild className="mt-5 rounded-full">
        {cta}
      </Button>
      <Crosshair className="hidden" />
    </section>
  );
}
