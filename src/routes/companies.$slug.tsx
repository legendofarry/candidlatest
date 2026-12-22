import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { queryOptions, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type CSSProperties } from "react";
import {
  ArrowUpRight,
  Banknote,
  Briefcase,
  ChevronRight,
  FileText,
  Loader2,
  Scale,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Users,
  type LucideIcon,
} from "lucide-react";
import { getCompany, listCompanyScores } from "@/lib/public.functions";
import { StoryCard } from "@/components/site/story-card";
import { CompanyHero } from "@/components/site/company-hero";
import { CompanyLogo } from "@/components/site/company-logo";
import { CompanyVerifiedBadge } from "@/components/site/company-verified-badge";
import { CompanyWatchButton } from "@/components/site/company-watch-button";
import { CompanyRatingDialog } from "@/components/site/company-rating-dialog";
import { getCompanyAccent } from "@/lib/company-branding";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { CompanyIntelPanel } from "@/components/site/company-intel";
import { useAuth } from "@/hooks/useAuth";
import { formatCount } from "@/lib/utils";
import {
  deleteMyCompanyRatingFn,
  getMyCompanyRating,
  getMyCompanyRatingEligibility,
} from "@/lib/company.functions";
import { notify as toast } from "@/lib/notifications-store";

const companyQuery = (slug: string) =>
  queryOptions({
    queryKey: ["company", slug],
    queryFn: () => getCompany({ data: { slug } }),
  });

const companyDirectoryQuery = queryOptions({
  queryKey: ["company-scores"],
  queryFn: () => listCompanyScores(),
  staleTime: 60_000,
});

export const Route = createFileRoute("/companies/$slug")({
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(companyQuery(params.slug));
    if (!data) throw notFound();
    return { name: data.company.name, descriptor: data.profile?.descriptor ?? null };
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {
        meta: [{ title: "Company not found | Candid" }, { name: "robots", content: "noindex" }],
      };
    }
    const title = `${loaderData.name} — employee exit stories & culture score | Candid`;
    const description =
      loaderData.descriptor ??
      `Workplace stories, red-flag scores and salary ranges reported for ${loaderData.name} in Kenya.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
      ],
    };
  },
  component: CompanyPage,
  notFoundComponent: CompanyNotFound,
  errorComponent: CompanyLoadError,
});

function CompanyNotFound() {
  return (
    <CompanyMessage
      title="Company not found"
      message="This company page may have moved or may not be public yet."
    />
  );
}

function CompanyLoadError({ reset }: { reset: () => void }) {
  return (
    <CompanyMessage
      title="Company page unavailable"
      message="We couldn’t load this company’s information. Try again, or return to the company directory."
      retry={reset}
    />
  );
}

function CompanyMessage({
  title,
  message,
  retry,
}: {
  title: string;
  message: string;
  retry?: (() => void) | undefined;
}) {
  return (
    <section className="mx-auto max-w-xl rounded-3xl border border-border bg-card px-6 py-10 text-center sm:py-14">
      <h1 className="font-display text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{message}</p>
      <div className="mt-6 flex justify-center gap-3">
        {retry ? (
          <button
            type="button"
            onClick={retry}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            Try again
          </button>
        ) : null}
        <Link
          to="/companies"
          className="rounded-xl border border-border px-4 py-2 text-sm font-medium"
        >
          Browse companies
        </Link>
      </div>
    </section>
  );
}

const METRICS = [
  ["pay_on_time", "Pay on time"],
  ["compliance", "Contracts & statutory (NSSF/SHIF/PAYE)"],
  ["respect", "Respect"],
  ["workload", "Workload"],
  ["growth", "Growth"],
] as const;

function CompanyPage() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(companyQuery(slug));
  const { data: directoryData } = useQuery(companyDirectoryQuery);
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const readMyRating = useServerFn(getMyCompanyRating);
  const checkEligibility = useServerFn(getMyCompanyRatingEligibility);
  const removeRating = useServerFn(deleteMyCompanyRatingFn);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [deletingRating, setDeletingRating] = useState(false);
  const companyId = data?.company.id ?? "";
  const myRating = useQuery({
    queryKey: ["my-company-rating", user?.uid ?? null, companyId],
    queryFn: () => readMyRating({ data: { company_id: companyId } }),
    enabled: Boolean(user && companyId),
  });
  const ratingEligibility = useQuery({
    queryKey: ["company-rating-eligibility", user?.uid ?? null, companyId],
    queryFn: () => checkEligibility({ data: { company_id: companyId } }),
    enabled: Boolean(user?.emailVerified && companyId),
  });
  if (!data) return null;
  const { company, score, profile, stories } = data;
  const overall = toScore(score?.overall);
  const storyCount = Number(score?.story_count ?? stories.length);
  const ratingCount = Number(score?.rating_count ?? 0);
  const canRate = Boolean(user?.emailVerified);
  const rateDestination = !user ? "/auth" : "/verify-email";
  async function deleteRating() {
    if (!user || !myRating.data) return;
    if (!window.confirm(`Delete your rating for ${company.name}? You can rate it again afterward.`))
      return;

    setDeletingRating(true);
    try {
      await removeRating({ data: { company_id: company.id } });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["my-company-rating", user.uid, company.id] }),
        queryClient.invalidateQueries({
          queryKey: ["company-rating-eligibility", user.uid, company.id],
        }),
        queryClient.invalidateQueries({ queryKey: ["company-intel", company.id] }),
        queryClient.invalidateQueries({ queryKey: ["company"] }),
      ]);
      toast.success("Your rating was deleted. You can rate this company again.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete your rating");
    } finally {
      setDeletingRating(false);
    }
  }
  const comparableCompanies = (directoryData?.companies ?? [])
    .filter(
      (
        candidate,
      ): candidate is typeof candidate & { company_id: string; name: string; slug: string } =>
        Boolean(candidate.company_id && candidate.slug && candidate.name) &&
        candidate.company_id !== company.id,
    )
    .sort((a, b) => {
      const sameIndustry =
        Number(b.industry === company.industry) - Number(a.industry === company.industry);
      return sameIndustry || Number(b.story_count ?? 0) - Number(a.story_count ?? 0);
    })
    .slice(0, 3);

  return (
    <>
      <CompanyContextSidebar
        company={company}
        overall={overall}
        storyCount={storyCount}
        ratingCount={ratingCount}
      />

      <div className="space-y-8 xl:space-y-4">
        <div id="company-overview" className="scroll-mt-28">
          <CompanyHero
            company={company}
            score={score}
            descriptor={profile?.descriptor ?? null}
            stories={stories}
            actionsInSidebar
          />
        </div>

        <Link
          to="/company-groups/$slug"
          params={{ slug: company.slug }}
          className="group flex min-h-16 items-center gap-3 border-y border-primary/20 bg-primary/[0.04] px-4 py-3 transition-colors hover:bg-primary/[0.08] sm:px-5 xl:min-h-12 xl:gap-2 xl:rounded-[0.3rem] xl:border xl:border-border xl:bg-card/70 xl:px-3 xl:py-2 xl:home-surface xl:hover:bg-secondary/70"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary xl:size-8 xl:rounded-[0.3rem]">
            <Users className="size-5 xl:size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold xl:text-xs">
              Open #{company.slug} community
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground xl:text-[11px]">
              Join members, read discussions, and follow workplace stories
            </span>
          </span>
          <ArrowUpRight className="size-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </Link>

        <nav
          aria-label={`${company.name} profile sections`}
          className="sticky top-16 z-20 -mx-1 flex items-center gap-1 overflow-x-auto border-y border-border/70 bg-background/90 px-2 py-2 backdrop-blur-md md:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {[
            ["company-overview", "Overview"],
            ["company-stories", "Exit stories"],
            ["company-ratings", "Ratings & insights"],
            ["company-scores", "Pay & compliance"],
            ["company-open-roles", "Open roles"],
          ].map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="shrink-0 rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {label}
            </a>
          ))}
        </nav>

        <div className="hidden grid-cols-2 gap-2 md:grid lg:hidden">
          <CompanyRatingAction
            canRate={canRate}
            rateHref={rateDestination}
            rated={Boolean(myRating.data)}
            eligible={ratingEligibility.data === true}
            checking={
              myRating.isLoading ||
              myRating.isError ||
              (canRate && (ratingEligibility.isLoading || ratingEligibility.isError))
            }
            deleting={deletingRating}
            onRate={() => setRatingOpen(true)}
            onDelete={() => void deleteRating()}
            compact
          />
          <Link
            to="/post"
            className="flex h-11 items-center justify-center gap-2 rounded-full border border-border text-sm font-semibold"
          >
            <ArrowUpRight className="size-4" /> Share a story
          </Link>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] xl:gap-4 xl:grid-cols-[minmax(0,1fr)_250px]">
          <div className="min-w-0 space-y-8 xl:space-y-4">
            <section id="company-stories" className="scroll-mt-28">
              <div className="mb-4 flex items-center justify-between gap-4 xl:mb-2 xl:gap-2">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">
                    Candid community
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-semibold xl:text-base">
                    Exit stories
                  </h2>
                </div>
                <span className="rounded-full border border-border px-3 py-1 text-sm text-muted-foreground xl:rounded-[0.3rem] xl:px-2 xl:py-0.5 xl:text-xs">
                  {formatCount(storyCount)} {storyCount === 1 ? "story" : "stories"}
                </span>
              </div>
              {stories.length === 0 ? (
                <div className="flex min-h-48 flex-col items-center justify-center rounded-3xl border border-dashed border-border bg-card/30 px-6 py-10 text-center xl:min-h-36 xl:rounded-[0.3rem] xl:px-4 xl:py-6">
                  <FileText className="size-8 text-muted-foreground/70" />
                  <p className="mt-4 max-w-md text-muted-foreground">
                    No published stories for this employer yet.
                  </p>
                  <Link
                    to="/post"
                    className="mt-4 rounded-full border border-primary/40 px-5 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/10 xl:mt-3 xl:rounded-[0.3rem] xl:px-3 xl:py-1.5 xl:text-xs"
                  >
                    Be the first to share one
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {stories.map((story, index) => (
                    <StoryCard key={story.id} story={story} index={index} compactDesktop />
                  ))}
                </div>
              )}
            </section>

            <div className="grid gap-6 lg:grid-cols-2 2xl:grid-cols-3">
              <section id="company-ratings" className="scroll-mt-28">
                <div className="mb-4 flex items-center justify-between gap-4 xl:mb-2 xl:gap-2">
                  <h2 className="font-display text-xl font-semibold xl:text-sm">
                    Ratings &amp; insights
                  </h2>
                  <span className="rounded-full border border-border px-3 py-1 text-sm text-muted-foreground xl:rounded-[0.3rem] xl:px-2 xl:py-0.5 xl:text-xs">
                    {formatCount(ratingCount)}
                  </span>
                </div>
                {company.id.startsWith("seed-") ? (
                  <div className="flex min-h-40 items-center rounded-3xl border border-border bg-card/40 p-6 text-sm leading-6 text-muted-foreground xl:min-h-32 xl:rounded-[0.3rem] xl:p-4 xl:text-xs xl:leading-5">
                    Member ratings and workplace insights will appear here as people share their
                    experiences.
                  </div>
                ) : (
                  <CompanyIntelPanel
                    companyId={company.id}
                    metooTotal={stories.reduce(
                      (total, story) => total + Number(story.metoo ?? 0),
                      0,
                    )}
                  />
                )}
              </section>

              <section
                id="company-scores"
                className="scroll-mt-28 rounded-3xl border border-border bg-card p-6 xl:home-surface xl:rounded-[0.3rem] xl:p-4"
              >
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">
                  Workplace metrics
                </p>
                <h2 className="mt-1 font-display text-xl font-semibold xl:text-sm">
                  Pay &amp; compliance
                </h2>
                <div className="mt-5 space-y-4 xl:mt-3 xl:space-y-3">
                  {METRICS.map(([key, label]) => {
                    const value = score ? Number(score[key] ?? 0) : 0;
                    return (
                      <div key={key}>
                        <div className="flex justify-between gap-3 text-xs text-muted-foreground xl:text-[11px]">
                          <span>{label}</span>
                          <span>{value ? value.toFixed(1) : "—"}</span>
                        </div>
                        <Progress value={(value / 5) * 100} className="mt-1.5 h-1.5" />
                      </div>
                    );
                  })}
                </div>
              </section>

              <section
                id="company-salaries"
                className="scroll-mt-28 rounded-3xl border border-border bg-card/40 p-6 xl:home-surface xl:rounded-[0.3rem] xl:p-4"
              >
                <Banknote className="size-5 text-primary" />
                <h2 className="mt-3 font-display text-xl font-semibold xl:mt-2 xl:text-sm">
                  Salary insights
                </h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground xl:text-xs xl:leading-5">
                  See worker-reported pay ranges for roles at {company.name}.
                </p>
                {company.id.startsWith("seed-") ? (
                  <Link
                    to="/salaries"
                    className="mt-5 inline-flex items-center rounded-full border border-border px-4 py-2 text-sm font-semibold transition-colors hover:border-primary/40 hover:text-primary xl:mt-3 xl:rounded-[0.3rem] xl:px-3 xl:py-1.5 xl:text-xs"
                  >
                    Browse salaries
                  </Link>
                ) : (
                  <Link
                    to="/salaries/$slug"
                    params={{ slug: company.slug }}
                    className="mt-5 inline-flex items-center rounded-full border border-border px-4 py-2 text-sm font-semibold transition-colors hover:border-primary/40 hover:text-primary xl:mt-3 xl:rounded-[0.3rem] xl:px-3 xl:py-1.5 xl:text-xs"
                  >
                    View salaries
                  </Link>
                )}
              </section>

              <section
                id="company-open-roles"
                className="scroll-mt-28 rounded-3xl border border-border bg-card/40 p-6 xl:home-surface xl:rounded-[0.3rem] xl:p-4"
              >
                <Briefcase className="size-5 text-primary" />
                <h2 className="mt-3 font-display text-xl font-semibold xl:mt-2 xl:text-sm">
                  Open roles
                </h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground xl:text-xs xl:leading-5">
                  Openings shared for this employer will appear here.
                </p>
                <span className="mt-5 inline-flex rounded-full bg-secondary px-3 py-1 text-xs font-medium text-muted-foreground">
                  Not listed yet
                </span>
              </section>

              {profile ? (
                <section className="rounded-3xl border border-verified/30 bg-verified/5 p-6 xl:rounded-[0.3rem] xl:p-4">
                  <h2 className="flex items-center gap-2 font-display text-xl font-semibold xl:text-sm">
                    <Sparkles className="size-4 text-verified" /> About this employer
                  </h2>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground xl:mt-2 xl:text-xs xl:leading-5">
                    {profile.summary}
                  </p>
                  <dl className="mt-4 space-y-1.5 text-xs text-muted-foreground">
                    {profile.headquarters ? (
                      <div>
                        <dt className="inline font-medium text-foreground">Headquarters: </dt>
                        <dd className="inline">{profile.headquarters}</dd>
                      </div>
                    ) : null}
                    {profile.size_band ? (
                      <div>
                        <dt className="inline font-medium text-foreground">Size: </dt>
                        <dd className="inline">{profile.size_band}</dd>
                      </div>
                    ) : null}
                    {profile.founded_year ? (
                      <div>
                        <dt className="inline font-medium text-foreground">Founded: </dt>
                        <dd className="inline">{profile.founded_year}</dd>
                      </div>
                    ) : null}
                  </dl>
                  {profile.typical_roles?.length ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {profile.typical_roles.map((role) => (
                        <Badge key={role} variant="secondary">
                          {role}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                  {profile.employment_context ? (
                    <p className="mt-3 text-xs text-muted-foreground">
                      {profile.employment_context}
                    </p>
                  ) : null}
                  <p className="mt-3 text-[11px] text-muted-foreground">
                    Generated {new Date(profile.generated_at).toLocaleDateString("en-KE")} ·
                    background only, not a claim about this employer.
                  </p>
                </section>
              ) : null}

              <section className="rounded-3xl border border-border bg-card/40 p-6 text-sm xl:home-surface xl:rounded-[0.3rem] xl:p-4 xl:text-xs">
                <ShieldCheck className="size-5 text-primary" />
                <h2 className="mt-3 font-display text-xl font-semibold xl:mt-2 xl:text-sm">
                  Right of reply
                </h2>
                <p className="mt-2 leading-6 text-muted-foreground xl:text-xs xl:leading-5">
                  Employers can request a verified response to any story on this page.
                </p>
                <Link
                  to="/about"
                  className="mt-4 inline-block font-medium text-primary xl:mt-3 xl:text-xs"
                >
                  How to reply →
                </Link>
              </section>
            </div>
          </div>

          <aside className="hidden space-y-5 lg:sticky lg:top-20 lg:block lg:self-start xl:space-y-3">
            <CompanyActionCard
              company={company}
              overall={overall}
              ratingCount={ratingCount}
              canRate={canRate}
              rateHref={rateDestination}
              rated={Boolean(myRating.data)}
              eligible={ratingEligibility.data === true}
              checking={
                myRating.isLoading ||
                myRating.isError ||
                (canRate && (ratingEligibility.isLoading || ratingEligibility.isError))
              }
              deleting={deletingRating}
              onRate={() => setRatingOpen(true)}
              onDelete={() => void deleteRating()}
            />
            <CompanyCompareCard companies={comparableCompanies} currentCompanyId={company.id} />
          </aside>
        </div>
      </div>

      {canRate && myRating.isSuccess && !myRating.data ? (
        <CompanyRatingDialog
          open={ratingOpen}
          onOpenChange={setRatingOpen}
          companyId={company.id}
          companyName={company.name}
        />
      ) : null}
    </>
  );
}

function toScore(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function CompanyRatingAction({
  canRate,
  rateHref,
  rated,
  eligible,
  checking,
  deleting,
  onRate,
  onDelete,
  compact = false,
}: {
  canRate: boolean;
  rateHref: "/auth" | "/verify-email";
  rated: boolean;
  eligible: boolean;
  checking: boolean;
  deleting: boolean;
  onRate: () => void;
  onDelete: () => void;
  compact?: boolean;
}) {
  const className = compact
    ? "flex h-11 w-full items-center justify-center gap-2 rounded-[0.3rem] border border-border text-sm font-semibold transition-colors hover:border-primary/40 hover:text-primary"
    : "flex h-12 w-full items-center justify-center gap-2 rounded-[0.3rem] border border-border text-sm font-semibold text-foreground transition-colors hover:border-primary/40 hover:text-primary xl:h-9 xl:text-xs";

  if (rated) {
    return (
      <button type="button" disabled={deleting} onClick={onDelete} className={className}>
        {deleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
        Delete rating
      </button>
    );
  }
  if (!canRate) {
    return (
      <Link to={rateHref} className={className}>
        <Star className="size-4" /> Rate
      </Link>
    );
  }
  if (checking) {
    return (
      <button type="button" disabled className={className}>
        <Loader2 className="size-4 animate-spin" /> Checking eligibility
      </button>
    );
  }
  if (eligible) {
    return (
      <button type="button" onClick={onRate} className={className}>
        <Star className="size-4" /> Rate
      </button>
    );
  }
  return (
    <Link to="/post" className={className}>
      <ArrowUpRight className="size-4" /> Share your experience
    </Link>
  );
}

function CompanyActionCard({
  company,
  overall,
  ratingCount,
  canRate,
  rateHref,
  rated,
  eligible,
  checking,
  deleting,
  onRate,
  onDelete,
}: {
  company: { id: string; name: string; slug: string };
  overall: number | null;
  ratingCount: number;
  canRate: boolean;
  rateHref: "/auth" | "/verify-email";
  rated: boolean;
  eligible: boolean;
  checking: boolean;
  deleting: boolean;
  onRate: () => void;
  onDelete: () => void;
}) {
  const ratingsNeeded = Math.max(0, 5 - ratingCount);
  const scoreMessage =
    overall === null
      ? `Needs ${ratingsNeeded} ${ratingsNeeded === 1 ? "rating" : "ratings"} to score`
      : `Based on ${formatCount(ratingCount)} ${ratingCount === 1 ? "rating" : "ratings"}`;

  return (
    <section className="rounded-3xl border border-border bg-card p-5 shadow-sm xl:home-surface xl:rounded-[0.3rem] xl:p-4 xl:shadow-none">
      <div className="flex flex-col items-center border-b border-border/70 pb-5 text-center xl:pb-3">
        <MiniScoreRing value={overall} large />
        <p className="mt-3 text-sm text-muted-foreground xl:mt-2 xl:text-xs">{scoreMessage}</p>
      </div>
      <div className="mt-5 space-y-2.5 xl:mt-3 xl:space-y-2">
        <CompanyWatchButton
          companyId={company.id}
          companySlug={company.slug}
          companyName={company.name}
          variant="sidebar"
        />
        <CompanyRatingAction
          canRate={canRate}
          rateHref={rateHref}
          rated={rated}
          eligible={eligible}
          checking={checking}
          deleting={deleting}
          onRate={onRate}
          onDelete={onDelete}
        />
        <Link
          to="/post"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-border text-sm font-semibold text-foreground transition-colors hover:border-primary/40 hover:text-primary xl:h-9 xl:rounded-[0.3rem] xl:text-xs"
        >
          <ArrowUpRight className="size-4" /> Share a story
        </Link>
      </div>
    </section>
  );
}

function CompanyCompareCard({
  companies,
  currentCompanyId,
}: {
  companies: Array<{
    company_id: string;
    name: string;
    slug: string;
    industry?: string | null | undefined;
    verified?: boolean;
  }>;
  currentCompanyId: string;
}) {
  return (
    <section className="rounded-3xl border border-border bg-card p-5 shadow-sm xl:home-surface xl:rounded-[0.3rem] xl:p-4 xl:shadow-none">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-base font-semibold xl:text-sm">Compare with</h2>
        <Scale className="size-4 text-muted-foreground" />
      </div>
      {companies.length ? (
        <div className="mt-3 space-y-1 xl:mt-2">
          {companies.map((company) => (
            <Link
              key={company.company_id}
              to="/compare"
              search={{ companyId: company.company_id, compareWith: currentCompanyId }}
              className="group flex items-center gap-3 rounded-2xl px-2 py-2.5 transition-colors hover:bg-secondary/70 xl:gap-2 xl:rounded-[0.3rem] xl:py-1.5"
            >
              <CompanyLogo
                name={company.name}
                sizeClassName="size-10 rounded-full xl:size-8 xl:rounded-[0.3rem]"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold group-hover:text-primary xl:text-xs">
                  {company.name}
                  {company.verified ? <CompanyVerifiedBadge /> : null}
                </span>
                <span className="block truncate text-xs text-muted-foreground xl:text-[11px]">
                  {company.industry ?? "Employer"}
                </span>
              </span>
              <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
            </Link>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-sm leading-6 text-muted-foreground xl:text-xs xl:leading-5">
          Similar employers will appear here as the directory grows.
        </p>
      )}
      <Link
        to="/compare"
        search={{ companyId: undefined, compareWith: undefined }}
        className="mt-3 flex items-center justify-center gap-1 rounded-full py-2 text-sm font-semibold text-primary transition-colors hover:text-foreground xl:mt-2 xl:rounded-[0.3rem] xl:py-1.5 xl:text-xs"
      >
        See all <ChevronRight className="size-4" />
      </Link>
    </section>
  );
}

function CompanyContextSidebar({
  company,
  overall,
  storyCount,
  ratingCount,
}: {
  company: {
    id: string;
    name: string;
    slug: string;
    industry?: string | null | undefined;
    county?: string | null | undefined;
    verified?: boolean;
  };
  overall: number | null;
  storyCount: number;
  ratingCount: number;
}) {
  const [activeSection, setActiveSection] = useState("company-overview");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const sections = [
      "company-overview",
      "company-stories",
      "company-ratings",
      "company-scores",
      "company-open-roles",
    ]
      .map((id) => document.getElementById(id))
      .filter((section): section is HTMLElement => section !== null);
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActiveSection(visible.target.id);
      },
      { rootMargin: "-18% 0px -68% 0px", threshold: 0 },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  const navItems = [
    { id: "company-overview", label: "Overview", icon: Sparkles },
    { id: "company-stories", label: "Exit stories", icon: FileText, count: storyCount },
    { id: "company-ratings", label: "Ratings & insights", icon: Star, count: ratingCount },
    { id: "company-scores", label: "Pay & compliance", icon: ShieldCheck },
    { id: "company-open-roles", label: "Open roles", icon: Briefcase },
  ];
  const accent = getCompanyAccent(company.name);

  return (
    <aside className="fixed bottom-0 left-0 top-16 z-40 hidden w-72 flex-col border-r border-border bg-background/95 px-4 pb-4 pt-5 backdrop-blur-xl md:flex xl:top-[70px] xl:w-[260px] xl:px-3 xl:pb-3 xl:pt-4 xl:backdrop-blur-none">
      <div
        className="company-brand-panel rounded-3xl border p-4 xl:rounded-[0.3rem] xl:p-3"
        style={{ "--company-accent": accent } as CSSProperties}
      >
        <div className="flex min-w-0 items-center gap-3 xl:gap-2">
          <CompanyLogo
            name={company.name}
            sizeClassName="size-12 rounded-full xl:size-10 xl:rounded-[0.3rem]"
          />
          <div className="min-w-0">
            <h2 className="flex min-w-0 items-center gap-1 truncate font-display text-base font-semibold xl:text-sm">
              <span className="truncate">{company.name}</span>
              {company.verified ? <CompanyVerifiedBadge /> : null}
            </h2>
            <p className="mt-0.5 truncate text-xs text-muted-foreground xl:text-[11px]">
              {company.industry ?? "Industry not listed"} · {company.county ?? "Kenya"}
            </p>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-border/70 pt-4 xl:mt-3 xl:pt-3">
          <MiniScoreRing value={overall} />
          <div className="space-y-1 text-right text-sm text-muted-foreground xl:text-xs">
            <p>
              <span className="font-semibold text-foreground">{formatCount(ratingCount)}</span>{" "}
              ratings
            </p>
            <p>
              <span className="font-semibold text-foreground">{formatCount(storyCount)}</span>{" "}
              stories
            </p>
          </div>
        </div>
      </div>

      <nav
        className="mt-7 min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden xl:mt-5"
        aria-label="Company navigation"
      >
        <p className="mb-3 px-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground xl:mb-2 xl:px-1 xl:text-[10px]">
          On this page
        </p>
        <div className="space-y-1">
          {navItems.slice(0, 3).map((item) => (
            <CompanySectionLink key={item.id} item={item} active={activeSection === item.id} />
          ))}
          {company.id.startsWith("seed-") ? (
            <Link
              to="/salaries"
              className="flex min-h-12 items-center gap-3 rounded-2xl px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground xl:min-h-9 xl:gap-2 xl:rounded-[0.3rem] xl:px-2 xl:text-xs"
            >
              <Banknote className="size-5 shrink-0 xl:size-4" />
              <span className="min-w-0 flex-1 truncate">Salaries</span>
            </Link>
          ) : (
            <Link
              to="/salaries/$slug"
              params={{ slug: company.slug }}
              className="flex min-h-12 items-center gap-3 rounded-2xl px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground xl:min-h-9 xl:gap-2 xl:rounded-[0.3rem] xl:px-2 xl:text-xs"
            >
              <Banknote className="size-5 shrink-0 xl:size-4" />
              <span className="min-w-0 flex-1 truncate">Salaries</span>
            </Link>
          )}
          {navItems.slice(3).map((item) => (
            <CompanySectionLink key={item.id} item={item} active={activeSection === item.id} />
          ))}
        </div>
      </nav>
    </aside>
  );
}

function CompanySectionLink({
  item,
  active,
}: {
  item: { id: string; label: string; icon: LucideIcon; count?: number };
  active: boolean;
}) {
  const Icon = item.icon;
  return (
    <a
      href={`#${item.id}`}
      aria-current={active ? "location" : undefined}
      className={`flex min-h-12 items-center gap-3 rounded-2xl px-3 text-sm font-medium transition-colors xl:min-h-9 xl:gap-2 xl:rounded-[0.3rem] xl:px-2 xl:text-xs ${
        active
          ? "bg-primary/10 text-primary"
          : "text-muted-foreground hover:bg-secondary hover:text-foreground"
      }`}
    >
      <Icon className="size-5 shrink-0 xl:size-4" />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.count !== undefined ? (
        <span className="min-w-7 rounded-full bg-secondary px-2 py-0.5 text-center text-xs tabular-nums text-muted-foreground xl:min-w-6 xl:rounded-[0.3rem] xl:px-1.5 xl:text-[10px]">
          {formatCount(item.count)}
        </span>
      ) : null}
    </a>
  );
}

function MiniScoreRing({ value, large = false }: { value: number | null; large?: boolean }) {
  const progress = value === null ? 0 : Math.min(100, Math.max(0, (value / 5) * 100));
  return (
    <div
      role="img"
      aria-label={value === null ? "No score yet" : `Culture score ${value.toFixed(1)} out of 5`}
      className={`grid place-items-center rounded-full p-[5px] xl:p-1 ${large ? "size-36 xl:size-20" : "size-[4.5rem] xl:size-12"}`}
      style={{
        background: `conic-gradient(var(--primary) ${progress}%, var(--border) 0)`,
      }}
    >
      <div className="grid size-full place-items-center rounded-full bg-card text-center">
        <div>
          <p
            className={`font-display font-bold leading-none tabular-nums ${large ? "text-3xl xl:text-2xl" : "text-lg xl:text-sm"}`}
          >
            {value === null ? "—" : value.toFixed(1)}
          </p>
          <p className="mt-1 text-[9px] uppercase tracking-wider text-muted-foreground">of 5</p>
        </div>
      </div>
    </div>
  );
}
