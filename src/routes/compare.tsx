import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowUpRight,
  BookOpen,
  Building2,
  Info,
  MessageSquare,
  Plus,
  Scale,
  Star,
  ThumbsUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { listCompanyScores, getSalaryCompanies } from "@/lib/public.functions";
import {
  describeRatingSample,
  describeSalaryEvidence,
  formatRatingScore,
} from "@/lib/company-comparison";
import { Button } from "@/components/ui/button";
import { CompanyLogo } from "@/components/site/company-logo";
import { CompanyVerifiedBadge } from "@/components/site/company-verified-badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn, formatCount } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { getOnboardingState } from "@/lib/onboarding.functions";

const mobileCompareColors = [
  { badge: "bg-[#a7dd18]", bar: "bg-[#a7dd18]" },
  { badge: "bg-[#00b8c0]", bar: "bg-[#00b8c0]" },
  { badge: "bg-orange-400", bar: "bg-orange-400" },
];

const compareQuery = queryOptions({
  queryKey: ["company-compare"],
  queryFn: async () => {
    const [scores, salaries] = await Promise.all([listCompanyScores(), getSalaryCompanies()]);
    return {
      companies: scores.companies,
      salaries: salaries.companies,
      employerError: scores.error,
      salaryError: salaries.error,
    };
  },
});

export const Route = createFileRoute("/compare")({
  loader: ({ context }) => context.queryClient.ensureQueryData(compareQuery),
  validateSearch: (search: Record<string, unknown>) => ({
    companyId: typeof search["companyId"] === "string" ? search["companyId"] : undefined,
    compareWith: typeof search["compareWith"] === "string" ? search["compareWith"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Compare employers | Candid" },
      {
        name: "description",
        content: "Compare worker-reported employer information side by side.",
      },
    ],
  }),
  component: ComparePage,
});

function ComparePage() {
  const { companyId: requestedCompanyId, compareWith: requestedCompareWith } = Route.useSearch();
  const { user } = useAuth();
  const getMembership = useServerFn(getOnboardingState);
  const membershipQuery = useQuery({
    queryKey: ["onboarding-state", user?.uid ?? null],
    queryFn: () => getMembership(),
    enabled: Boolean(user),
    staleTime: 60_000,
  });
  const maxComparedCompanies = membershipQuery.data?.membership.tier === "premium" ? 5 : 2;
  const { data } = useSuspenseQuery(compareQuery);
  const queryClient = useQueryClient();
  const companies = useMemo(
    () =>
      data.companies
        .filter(
          (
            company,
          ): company is typeof company & { company_id: string; name: string; slug: string } =>
            Boolean(company.company_id && company.name && company.slug),
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data.companies],
  );
  const [selected, setSelected] = useState<string[]>(() =>
    [...companies]
      .sort(
        (a, b) =>
          Number(b.story_count ?? 0) - Number(a.story_count ?? 0) ||
          Number(b.rating_count ?? 0) - Number(a.rating_count ?? 0),
      )
      .slice(0, 2)
      .map((company) => company.company_id),
  );

  useEffect(() => {
    const requestedIds = [requestedCompareWith, requestedCompanyId].filter((id): id is string =>
      Boolean(id && companies.some((company) => company.company_id === id)),
    );
    if (requestedIds.length === 0) {
      return;
    }
    setSelected((current) => {
      const requestedSet = new Set(requestedIds);
      const others = current.filter((id) => !requestedSet.has(id));
      return [...requestedIds, ...others].slice(0, maxComparedCompanies);
    });
  }, [companies, maxComparedCompanies, requestedCompanyId, requestedCompareWith]);

  function changeCompany(index: number, id: string) {
    setSelected((current) => current.map((item, itemIndex) => (itemIndex === index ? id : item)));
  }

  function addCompany() {
    if (selected.length >= maxComparedCompanies) return;
    const next = companies.find((company) => !selected.includes(company.company_id));
    if (next) setSelected((current) => [...current, next.company_id]);
  }

  function removeCompany(id: string) {
    setSelected((current) => current.filter((item) => item !== id));
  }

  const compareRows = selected.flatMap((id, index) => {
    const company = companies.find((row) => row.company_id === id);
    if (!company) return [];
    const salary = data.salaries.find((row) => row.company_id === id);
    return [
      {
        company,
        index,
        salary,
        salaryEvidence: describeSalaryEvidence(salary, Boolean(data.salaryError)),
      },
    ];
  });
  const maxStories = Math.max(
    1,
    ...compareRows.map(({ company }) => Number(company.story_count ?? 0)),
  );
  const maxSalaryReports = Math.max(
    1,
    ...compareRows.map(({ salary }) => Number(salary?.contributions ?? 0)),
  );
  const comparisonGridColumns = `minmax(180px, 0.78fr) repeat(${Math.max(compareRows.length, 1)}, minmax(0, 1fr))`;

  return (
    <main className="mx-auto max-w-7xl space-y-5 px-2 pb-28 md:space-y-7 md:px-0 md:pb-12 xl:mx-0 xl:max-w-none xl:space-y-4 xl:pr-8">
      <header className="relative overflow-hidden rounded-[1.8rem] bg-[#09170e] p-5 text-white md:hidden">
        <div className="relative z-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-lime-400 px-3 py-1.5 text-xs font-semibold text-slate-950">
            A clearer way to choose
          </div>
          <h1 className="mt-4 max-w-[15rem] font-display text-3xl font-semibold leading-tight tracking-tight">
            Compare employers.
          </h1>
          <p className="mt-2 max-w-[19rem] text-sm leading-5 text-slate-300">
            Worker stories, ratings and pay — side by side.
          </p>
        </div>
        <Scale
          aria-hidden="true"
          className="absolute -right-4 -top-1 size-28 rotate-12 text-white/[0.08]"
        />
      </header>

      <header className="relative hidden overflow-hidden rounded-[2rem] border border-border bg-gradient-to-br from-primary/10 via-card to-cyan-500/10 p-6 sm:p-9 md:block xl:rounded-none xl:border-0 xl:bg-transparent xl:p-0 xl:shadow-none xl:[background-image:none]">
        <div className="relative z-10 max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-background/75 px-3 py-1.5 text-xs font-semibold text-primary xl:rounded-[0.3rem] xl:px-2 xl:py-1 xl:text-[10px]">
            <Scale className="size-4" /> A clearer way to choose
          </div>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-5xl xl:mt-2 xl:text-[28px]">
            Compare employers.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base xl:mt-1 xl:text-sm xl:leading-5">
            Put worker-reported stories, ratings and salary information side by side before you make
            a career move.
          </p>
        </div>
        <Scale
          aria-hidden="true"
          className="absolute -right-5 -top-7 size-44 rotate-12 text-primary/10 sm:size-64 xl:hidden"
        />
      </header>

      {data.employerError ? (
        <section
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 xl:rounded-[0.3rem] xl:p-3"
        >
          <p className="text-sm text-foreground">
            {data.employerError} The comparison hasn’t loaded, so this isn’t an empty company
            directory.
          </p>
          <Button
            variant="outline"
            className="xl:rounded-[0.3rem] xl:text-xs"
            onClick={() => queryClient.invalidateQueries({ queryKey: compareQuery.queryKey })}
          >
            Try again
          </Button>
        </section>
      ) : null}
      {data.salaryError ? (
        <p
          role="status"
          className="rounded-2xl border border-border bg-secondary/30 p-4 text-sm text-muted-foreground xl:rounded-[0.3rem] xl:p-3 xl:text-xs"
        >
          Salary information is temporarily unavailable. The story and rating comparisons can still
          be viewed.
        </p>
      ) : null}

      {data.employerError ? null : companies.length < 2 ? (
        <section className="rounded-3xl border border-border bg-card p-8 text-center xl:rounded-[0.3rem] xl:p-5">
          <Building2 className="mx-auto size-8 text-primary" />
          <h2 className="mt-4 text-xl font-semibold xl:mt-3 xl:text-base">More employers are needed to compare</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground xl:text-xs">
            As workers share stories about more employers, you’ll be able to compare their reported
            experiences here.
          </p>
          <Button asChild className="mt-5 xl:rounded-[0.3rem] xl:text-xs">
            <Link to="/companies">Browse companies</Link>
          </Button>
        </section>
      ) : (
        <>
          <section className="space-y-4 md:hidden">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Your lineup</h2>
              <span className="text-xs text-muted-foreground">
                {selected.length}/{maxComparedCompanies} selected
              </span>
            </div>
            {maxComparedCompanies === 2 ? (
              <Link to="/billing" className="text-xs font-medium text-primary">
                Premium compares up to five employers
              </Link>
            ) : null}
            <div className="-mx-2 flex gap-3 overflow-x-auto px-2 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {compareRows.map(({ company, index }) => (
                <article
                  key={`${company.company_id}-${index}`}
                  className="relative w-40 shrink-0 rounded-[1.6rem] bg-card p-4 shadow-[0_6px_18px_rgba(0,0,0,.045)]"
                >
                  <span
                    className={cn(
                      "flex size-11 items-center justify-center rounded-full text-base font-bold text-slate-950",
                      mobileCompareColors[index % mobileCompareColors.length]!.badge,
                    )}
                  >
                    {company.name.slice(0, 1).toUpperCase()}
                  </span>
                  {selected.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => removeCompany(company.company_id)}
                      aria-label={`Remove ${company.name}`}
                      className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary"
                    >
                      <X className="size-4" />
                    </button>
                  ) : null}
                  <label className="sr-only" htmlFor={`mobile-company-${index}`}>
                    Employer {index + 1}
                  </label>
                  <Select value={company.company_id} onValueChange={(value) => changeCompany(index, value)}>
                    <SelectTrigger id={`mobile-company-${index}`} className="mt-3 h-auto min-h-9 w-full border-0 bg-transparent px-0 py-1 text-base font-semibold shadow-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                    {companies
                      .filter(
                        (row) =>
                          row.company_id === company.company_id ||
                          !selected.includes(row.company_id),
                      )
                      .map((row) => (
                        <SelectItem key={row.company_id} value={row.company_id}>
                          <span className="flex items-center gap-1"><span className="truncate">{row.name}</span>{row.verified ? <CompanyVerifiedBadge /> : null}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-4 text-muted-foreground">
                    {company.industry || "Industry not listed"}
                    {company.verified ? <CompanyVerifiedBadge /> : null}
                    {company.county ? (
                      <>
                        <br />
                        {company.county}
                      </>
                    ) : null}
                  </p>
                </article>
              ))}
              {selected.length < maxComparedCompanies && selected.length < companies.length ? (
                <button
                  type="button"
                  onClick={addCompany}
                  className="flex w-40 shrink-0 flex-col items-center justify-center gap-2 rounded-[1.6rem] border-2 border-dashed border-border px-4 py-4 text-sm font-medium text-muted-foreground"
                >
                  <span className="flex size-10 items-center justify-center rounded-full bg-lime-400 text-slate-950">
                    <Plus className="size-5" />
                  </span>
                  Add employer
                </button>
              ) : null}
            </div>
          </section>

          <section className="space-y-3 md:hidden">
            <MobileCompareMetric
              icon={BookOpen}
              title="Published stories"
              note="Experiences shared — not a score."
              rows={compareRows.map(({ company, index }) => {
                const count = Number(company.story_count ?? 0);
                return {
                  name: company.name,
                  verified: company.verified,
                  value: formatCount(count),
                  percent: (count / maxStories) * 100,
                  color: mobileCompareColors[index % mobileCompareColors.length]!.bar,
                };
              })}
            />
            <MobileCompareMetric
              icon={Star}
              title="Employer rating"
              note="Small samples are early signals."
              rows={compareRows.map(({ company, index }) => {
                const count = Number(company.rating_count ?? 0);
                const score =
                  company.overall !== null && Number.isFinite(company.overall)
                    ? Number(company.overall)
                    : null;
                return {
                  name: company.name,
                  verified: company.verified,
                  value: score === null || count <= 0 ? "—" : score.toFixed(1),
                  caption: `${count} resp.`,
                  percent: score === null ? 0 : (score / 5) * 100,
                  color: mobileCompareColors[index % mobileCompareColors.length]!.bar,
                };
              })}
            />
            <MobileCompareMetric
              icon={Wallet}
              title="Salary reports"
              note={
                data.salaryError
                  ? "Salary information is temporarily unavailable."
                  : "Missing data isn't a pay assessment."
              }
              rows={compareRows.map(({ company, index, salary, salaryEvidence }) => {
                const count = Number(salary?.contributions ?? 0);
                return {
                  name: company.name,
                  verified: company.verified,
                  value: data.salaryError ? "Unavailable" : count > 0 ? formatCount(count) : "None",
                  percent: (count / maxSalaryReports) * 100,
                  color: mobileCompareColors[index % mobileCompareColors.length]!.bar,
                  empty: !data.salaryError && count <= 0,
                  detail: salaryEvidence.detail,
                };
              })}
            />
            <MobileCompareMetric
              icon={ThumbsUp}
              title="Would work here again"
              note="Based on member responses."
              rows={compareRows.map(({ company, index }) => {
                const percent =
                  company.would_work_again_pct === null
                    ? null
                    : Math.round(Number(company.would_work_again_pct));
                return {
                  name: company.name,
                  verified: company.verified,
                  value: percent === null ? "—" : `${percent}%`,
                  percent: percent ?? 0,
                  color: mobileCompareColors[index % mobileCompareColors.length]!.bar,
                };
              })}
            />
          </section>

          <p className="flex gap-2 rounded-[1.4rem] bg-secondary/60 px-4 py-3 text-xs leading-5 text-muted-foreground md:hidden">
            <Info className="mt-0.5 size-4 shrink-0" />
            <span>
              These are individual member reports, not guarantees. Limited data doesn’t mean a
              workplace is good or bad.
            </span>
          </p>

          <div className="fixed inset-x-0 bottom-0 z-30 bg-background/95 px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur md:hidden">
            <div className="mx-auto flex max-w-7xl gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {compareRows.map(({ company }) => (
                <Link
                  key={company.company_id}
                  to="/companies/$slug"
                  params={{ slug: company.slug }}
                  className="flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-[#09170e] px-4 text-sm font-medium text-white"
                >
                  {company.name}
                  {company.verified ? <CompanyVerifiedBadge /> : null}
                  <ArrowUpRight className="size-4 text-lime-300" />
                </Link>
              ))}
            </div>
          </div>

          <div className="hidden flex-wrap items-center justify-between gap-3 md:flex">
            <div>
              <h2 className="text-lg font-semibold xl:text-sm">Your comparison</h2>
              <p className="text-sm text-muted-foreground xl:text-xs">
                Free compares two employers. Premium compares up to five.
              </p>
            </div>
            {selected.length < maxComparedCompanies && selected.length < companies.length ? (
              <Button variant="outline" className="xl:h-8 xl:rounded-[0.3rem] xl:px-2.5 xl:text-xs" onClick={addCompany}>
                <Plus className="size-4" /> Add employer
              </Button>
            ) : null}
          </div>

          <section className="hidden overflow-hidden rounded-[0.3rem] border border-border bg-card md:block" aria-label="Employer comparison matrix">
            <div className="overflow-x-auto">
              <div className="min-w-[880px]">
                <div className="grid bg-secondary/25" style={{ gridTemplateColumns: comparisonGridColumns }}>
                  <div className="sticky left-0 z-20 flex min-w-0 flex-col justify-end border-b border-r border-border bg-card px-4 py-4 xl:px-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">Compare</p>
                    <p className="mt-1 text-sm font-semibold">Your employers</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{compareRows.length} of {maxComparedCompanies} selected</p>
                  </div>
                  {compareRows.map(({ company, index }) => (
                    <div key={`${company.company_id}-${index}`} className="min-w-0 border-b border-r border-border p-3 last:border-r-0 xl:p-3.5">
                      <div className="flex items-start gap-2">
                        <CompanyLogo name={company.name} sizeClassName="size-9 rounded-[0.3rem]" />
                        <div className="min-w-0 flex-1">
                          <label className="sr-only" htmlFor={`company-${index}`}>Employer {index + 1}</label>
                          <Select value={company.company_id} onValueChange={(value) => changeCompany(index, value)}>
                            <SelectTrigger id={`company-${index}`} className="h-8 min-w-0 rounded-[0.3rem] border-border bg-background px-2 text-xs font-semibold">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {companies
                                .filter((row) => row.company_id === company.company_id || !selected.includes(row.company_id))
                                .map((row) => (
                                  <SelectItem key={row.company_id} value={row.company_id}>
                                    <span className="flex items-center gap-1"><span className="truncate">{row.name}</span>{row.verified ? <CompanyVerifiedBadge /> : null}</span>
                                  </SelectItem>
                                ))}
                            </SelectContent>
                          </Select>
                          <p className="mt-1.5 flex min-w-0 items-center gap-1 truncate text-[10px] text-muted-foreground">
                            <span className="truncate">{company.industry || "Industry not listed"} · {company.county || "Location not listed"}</span>
                            {company.verified ? <CompanyVerifiedBadge className="size-3.5 shrink-0" /> : null}
                          </p>
                        </div>
                        {selected.length > 1 ? (
                          <button type="button" onClick={() => removeCompany(company.company_id)} aria-label={`Remove ${company.name}`} title={`Remove ${company.name}`} className="flex size-7 shrink-0 items-center justify-center rounded-[0.3rem] text-muted-foreground transition-colors hover:bg-background hover:text-foreground">
                            <X className="size-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid border-b border-border" style={{ gridTemplateColumns: comparisonGridColumns }}>
                  <CompareRowLabel icon={MessageSquare} title="Published stories" detail="Worker experiences shared, not a workplace score." />
                  {compareRows.map(({ company, index }) => {
                    const count = Number(company.story_count ?? 0);
                    return (
                      <div key={company.company_id} className="min-w-0 border-r border-border px-3 py-3.5 last:border-r-0 xl:px-4">
                        <div className="flex items-baseline gap-2"><span className="font-display text-lg font-semibold tabular-nums">{formatCount(count)}</span><span className="text-[10px] text-muted-foreground">stories</span></div>
                        <div className="mt-2 h-1 overflow-hidden rounded-full bg-secondary"><div className={cn("h-full rounded-full", mobileCompareColors[index % mobileCompareColors.length]!.bar)} style={{ width: `${(count / maxStories) * 100}%` }} /></div>
                      </div>
                    );
                  })}
                </div>

                <div className="grid border-b border-border" style={{ gridTemplateColumns: comparisonGridColumns }}>
                  <CompareRowLabel icon={Users} title="Employer ratings" detail="Small samples are early signals." />
                  {compareRows.map(({ company }) => {
                    const ratingCount = Number(company.rating_count ?? 0);
                    return (
                      <div key={company.company_id} className="min-w-0 border-r border-border px-3 py-3.5 last:border-r-0 xl:px-4">
                        <p className="text-sm font-semibold">{formatRatingScore(ratingCount, company.overall)}</p>
                        <p className="mt-1 text-[10px] leading-4 text-muted-foreground">{describeRatingSample(ratingCount)}</p>
                      </div>
                    );
                  })}
                </div>

                <div className="grid border-b border-border" style={{ gridTemplateColumns: comparisonGridColumns }}>
                  <CompareRowLabel icon={Wallet} title="Reported salary" detail="Missing reports aren’t a pay assessment." />
                  {compareRows.map(({ company, salary, salaryEvidence }) => (
                    <div key={company.company_id} className="min-w-0 border-r border-border px-3 py-3.5 last:border-r-0 xl:px-4">
                      <p className="text-sm font-semibold">{salaryEvidence.value}</p>
                      <p className="mt-1 text-[10px] leading-4 text-muted-foreground">{salaryEvidence.detail}</p>
                      {!data.salaryError && salary ? (
                        <Link to="/salaries/$slug" params={{ slug: company.slug }} className="mt-2 inline-flex items-center gap-1 text-[10px] font-medium text-primary hover:underline">
                          Role-level data <ArrowUpRight className="size-3" />
                        </Link>
                      ) : null}
                    </div>
                  ))}
                </div>

                <div className="grid border-b border-border" style={{ gridTemplateColumns: comparisonGridColumns }}>
                  <CompareRowLabel icon={ThumbsUp} title="Would work here again" detail="Based on member responses." />
                  {compareRows.map(({ company, index }) => {
                    const percentage = company.would_work_again_pct === null ? null : Math.round(Number(company.would_work_again_pct));
                    return (
                      <div key={company.company_id} className="min-w-0 border-r border-border px-3 py-3.5 last:border-r-0 xl:px-4">
                        <p className="text-sm font-semibold">{percentage === null ? "Not enough ratings" : `${percentage}%`}</p>
                        {percentage !== null ? <div className="mt-2 h-1 overflow-hidden rounded-full bg-secondary"><div className={cn("h-full rounded-full", mobileCompareColors[index % mobileCompareColors.length]!.bar)} style={{ width: `${Math.max(0, Math.min(100, percentage))}%` }} /></div> : <p className="mt-1 text-[10px] text-muted-foreground">{describeRatingSample(Number(company.rating_count ?? 0))}</p>}
                      </div>
                    );
                  })}
                </div>

                <div className="grid" style={{ gridTemplateColumns: comparisonGridColumns }}>
                  <div className="sticky left-0 z-10 border-r border-border bg-card px-4 py-3 xl:px-3">
                    <p className="text-[10px] leading-4 text-muted-foreground">Explore employer profiles and the stories behind these figures.</p>
                  </div>
                  {compareRows.map(({ company }) => (
                    <Link key={company.company_id} to="/companies/$slug" params={{ slug: company.slug }} className="flex min-w-0 items-center justify-between gap-2 border-r border-border px-3 py-3 text-xs font-medium text-primary transition-colors last:border-r-0 hover:bg-primary/[0.04] xl:px-4">
                      <span className="truncate">View {company.name}</span><ArrowUpRight className="size-3.5 shrink-0" />
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <p className="hidden rounded-2xl border border-border bg-secondary/30 px-4 py-3 text-xs leading-5 text-muted-foreground md:block xl:rounded-[0.3rem] xl:px-3 xl:py-2 xl:text-[11px]">
            These are individual member reports, not guarantees about an employer or every
            employee’s experience. Read the stories behind the counts; missing or limited data does
            not mean a workplace is good or bad.
          </p>
        </>
      )}
    </main>
  );
}

function CompareRowLabel({
  icon: Icon,
  title,
  detail,
}: {
  icon: typeof MessageSquare;
  title: string;
  detail: string;
}) {
  return (
    <div className="sticky left-0 z-10 flex min-w-0 flex-col justify-center border-r border-border bg-card px-4 py-3.5 xl:px-3">
      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
        <Icon className="size-4 shrink-0 text-primary" />
        <span>{title}</span>
      </div>
      <p className="mt-1 text-[10px] leading-4 text-muted-foreground">{detail}</p>
    </div>
  );
}

function MobileCompareMetric({
  icon: Icon,
  title,
  note,
  rows,
}: {
  icon: typeof BookOpen;
  title: string;
  note: string;
  rows: {
    name: string;
    verified?: boolean;
    value: string;
    percent: number;
    color: string;
    caption?: string;
    detail?: string;
    empty?: boolean;
  }[];
}) {
  return (
    <article className="rounded-[1.5rem] bg-card p-4 shadow-[0_6px_18px_rgba(0,0,0,.045)]">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <span className="flex size-8 items-center justify-center rounded-full bg-secondary text-foreground">
          <Icon className="size-4" />
        </span>
        {title}
      </h3>
      <div className="mt-4 space-y-3">
        {rows.map((row) => (
          <div
            key={row.name}
            className="grid grid-cols-[88px_minmax(0,1fr)_44px] items-center gap-3"
          >
            <span className="flex min-w-0 items-center gap-0.5 truncate text-xs text-muted-foreground">
              <span className="truncate">{row.name}</span>
              {row.verified ? <CompanyVerifiedBadge className="size-3.5" /> : null}
            </span>
            <div className="h-2.5 overflow-hidden rounded-full bg-secondary">
              <div
                className={cn(
                  "h-full rounded-full transition-[width]",
                  row.empty ? "bg-secondary" : row.color,
                )}
                style={{ width: `${Math.min(100, Math.max(0, row.percent))}%` }}
              />
            </div>
            <span className="text-right text-sm font-semibold leading-tight">
              {row.value}
              {row.caption ? (
                <span className="block text-[10px] font-normal text-muted-foreground">
                  {row.caption}
                </span>
              ) : null}
            </span>
            {row.detail ? (
              <span className="sr-only col-start-1 col-end-4">{row.detail}</span>
            ) : null}
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs leading-4 text-muted-foreground">{note}</p>
    </article>
  );
}
