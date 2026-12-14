import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useInfiniteQuery, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Activity,
  ArrowUpRight,
  Building2,
  ArrowRight,
  Clock3,
  Lightbulb,
  Navigation,
  PenLine,
  Radar,
  Sparkles,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { getFilterOptions, listStories, listStoryPage } from "@/lib/public.functions";
import { StoryCard } from "@/components/site/story-card";
import type { PublicStory } from "@/components/site/story-card";
import { FeedDiscussionPanel } from "@/components/site/feed-discussion-panel";
import { PulseLoader } from "@/components/site/route-progress";
import { FilterBar } from "@/components/site/filter-bar";
import { CandidPulse } from "@/components/site/candid-pulse";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CompanyVerifiedBadge } from "@/components/site/company-verified-badge";
import { getOnboardingState } from "@/lib/onboarding.functions";
import { useAuth } from "@/hooks/useAuth";
import { useAutoCollapsingCount } from "@/hooks/use-auto-collapsing-count";
import { useWatchedCompanies } from "@/hooks/use-watched-companies";
import { useNearMe } from "@/hooks/use-near-me";
import { NearMePanel, type NearEmployer } from "@/components/site/near-me-panel";
import { NearMeSheet } from "@/components/site/near-me-sheet";
import { getLensStories, getNearMeFeed } from "@/lib/near-me.functions";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

const feedQuery = queryOptions({
  queryKey: ["stories", "new"],
  queryFn: () => listStoryPage({ data: { limit: 20, cursor: null } }),
});

const filtersQuery = queryOptions({
  queryKey: ["filters"],
  queryFn: () => getFilterOptions(),
});

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(feedQuery),
      context.queryClient.ensureQueryData(filtersQuery),
    ]);
  },
  head: () => ({
    meta: [
      { title: "Candid — workplace stories from Kenya" },
      {
        name: "description",
        content:
          "Read workplace stories from Kenyan employees and research employers before you accept an offer. Pay, contracts, respect and workload — told by the people who left.",
      },
      { property: "og:title", content: "Candid — Kenyan workplace stories" },
      {
        property: "og:description",
        content:
          "Why Kenyans really left their jobs. Search workplace stories employer by employer.",
      },
    ],
  }),
  component: FeedPage,
});

const SORTS = [
  { key: "new", label: "Latest" },
  { key: "top", label: "Top rated" },
  { key: "trending", label: "Most discussed" },
] as const;

function FeedPage() {
  const { user } = useAuth();
  const watchedCompanies = useWatchedCompanies();
  const { data: filters } = useSuspenseQuery(filtersQuery);
  const { data: initialFeed } = useSuspenseQuery(feedQuery);
  const [sort, setSort] = useState<"new" | "top" | "trending">("new");
  const [industry, setIndustry] = useState<string | null>(null);
  const [county, setCounty] = useState<string | null>(null);
  const [area, setArea] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [lens, setLens] = useState<null | "radar" | "following" | "near">(null);
  const radarOnly = lens === "radar";
  const [nearSheetOpen, setNearSheetOpen] = useState(false);
  const nearMe = useNearMe();
  const fetchNearFeed = useServerFn(getNearMeFeed);
  const fetchLens = useServerFn(getLensStories);
  const [activeDiscussion, setActiveDiscussion] = useState<PublicStory | null>(null);
  const [pulseSheetOpen, setPulseSheetOpen] = useState(false);
  const [heroSlide, setHeroSlide] = useState<"pulse" | "story">("pulse");
  const [heroPaused, setHeroPaused] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const receiveSearch = (event: Event) => {
      const value = (event as CustomEvent<string>).detail;
      if (typeof value === "string") setQ(value);
    };
    window.addEventListener("candid:feed-search", receiveSearch);
    return () => window.removeEventListener("candid:feed-search", receiveSearch);
  }, []);

  useEffect(() => {
    if (reduceMotion || heroPaused) return;
    const timer = window.setInterval(() => {
      setHeroSlide((current) => (current === "pulse" ? "story" : "pulse"));
    }, 8500);
    return () => window.clearInterval(timer);
  }, [heroPaused, reduceMotion]);
  const { visibleCount, expandBy, resetVisibleCount } = useAutoCollapsingCount(20);

  /**
   * The unfiltered view reuses the data the loader already fetched, so the
   * server and the first client render agree (no hydration mismatch).
   */
  const isDefaultView = sort === "new" && industry === null && county === null && area === null;

  useEffect(() => resetVisibleCount(), [sort, industry, county, area, q, lens, resetVisibleCount]);

  // Bring the Near me lens back for members who left it on last time.
  const restoredNear = useRef(false);
  useEffect(() => {
    if (restoredNear.current || !nearMe.location) return;
    restoredNear.current = true;
    if (nearMe.on) setLens("near");
  }, [nearMe.location, nearMe.on]);

  // Without a location there is nothing to look near, so drop the lens once the sheet closes.
  useEffect(() => {
    if (lens === "near" && !nearSheetOpen && !nearMe.location) setLens(null);
  }, [lens, nearSheetOpen, nearMe.location]);

  const nearActive = lens === "near" && Boolean(nearMe.location);
  const lensActive = lens === "following";
  const pagedFeed = !nearActive && !lensActive;

  const nearFeed = useQuery({
    queryKey: [
      "near-me-feed",
      user?.uid ?? null,
      nearMe.location?.lat.toFixed(3),
      nearMe.location?.lng.toFixed(3),
      nearMe.radius,
    ],
    queryFn: () =>
      fetchNearFeed({
        data: { lat: nearMe.location!.lat, lng: nearMe.location!.lng, radiusKm: nearMe.radius },
      }),
    enabled: nearActive,
    staleTime: 60_000,
  });
  const lensFeed = useQuery({
    queryKey: ["lens-stories", user?.uid ?? null, lens],
    queryFn: () => fetchLens(),
    enabled: lensActive && Boolean(user?.emailVerified),
    staleTime: 30_000,
  });

  const feedPages = useInfiniteQuery({
    enabled: pagedFeed,
    queryKey: ["story-pages", user?.uid ?? null, sort, industry, county, area],
    initialPageParam: null as { createdAt: string; id: string } | null,
    queryFn: ({ pageParam }) =>
      sort === "new"
        ? listStoryPage({ data: { limit: 20, cursor: pageParam, industry, county, area } })
        : listStories({ data: { sort, industry, county, area, cursor: pageParam } }),
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.nextCursor : undefined),
    ...(!user && isDefaultView
      ? { initialData: { pages: [initialFeed], pageParams: [null] } }
      : {}),
  });
  const areaOptions = county ? (filters.areasByCounty[county] ?? []) : filters.areas;

  const needle = q.trim().toLowerCase();
  const sourceStories = (
    nearActive
      ? (nearFeed.data?.stories ?? [])
      : lensActive
        ? (lensFeed.data?.stories ?? [])
        : (feedPages.data?.pages.flatMap((page) => page.stories) ?? [])
  ) as PublicStory[];
  const feedPending = nearActive
    ? nearFeed.isPending
    : lensActive
      ? lensFeed.isPending
      : feedPages.isPending;
  const sameText = (a: string | null | undefined, b: string | null) =>
    (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
  const stories = sourceStories.filter((story) => {
    // Near me and followed accounts load their own lists, so filters apply here instead.
    if (!pagedFeed) {
      if (industry && !sameText(story.industry, industry)) return false;
      if (county && !sameText(story.county, county)) return false;
      if (area && !sameText(story.area, area)) return false;
    }
    const matchesSearch = needle
      ? [
          story.title,
          story.body,
          story.company_name ?? "",
          ...((story as { reasons?: string[] }).reasons ?? []),
        ]
          .join(" ")
          .toLowerCase()
          .includes(needle)
      : true;
    const matchesRadar =
      !radarOnly ||
      Boolean(
        (story.company_id && watchedCompanies.ids.has(story.company_id)) ||
        (story.company_slug && watchedCompanies.slugs.has(story.company_slug)),
      );
    return matchesSearch && matchesRadar;
  });

  function scrollToFeed() {
    requestAnimationFrame(() =>
      document.getElementById("feed")?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }

  const canReset =
    Boolean(needle) ||
    industry !== null ||
    county !== null ||
    area !== null ||
    sort !== "new" ||
    lens !== null;

  const mostDiscussedList = (className: string, desktop: boolean) => (
    <ul className={className}>
      {filters.companies.slice(0, desktop ? 4 : 6).map((company) => (
        <li key={company.slug}>
          <Link
            to="/companies/$slug"
            params={{ slug: company.slug }}
            className={desktop
              ? "flex min-h-[55px] items-center gap-3 px-1 text-sm text-foreground transition-colors hover:text-primary"
              : "text-muted-foreground hover:text-primary"}
          >
            {desktop ? <><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary xl:rounded-[0.3rem]"><Building2 className="size-4" /></span><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{company.name}</span><span className="mt-1 block truncate text-xs text-muted-foreground">{company.industry || "Workplace stories"}</span></span><ArrowUpRight className="size-4 shrink-0 text-muted-foreground" /></> : <span>{company.name}</span>}
            {company.verified ? (
              <CompanyVerifiedBadge className={desktop ? "shrink-0" : "ml-1 align-middle"} />
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
  const renderMostDiscussed = (desktop: boolean) =>
    desktop ? (
      <aside className="hidden min-h-[280px] flex-col rounded-3xl border border-border bg-card/80 p-5 lg:flex xl:min-h-[326px] xl:home-surface xl:rounded-[0.3rem] xl:p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Community pulse</p>
        <h2 className="mt-2 flex items-center gap-2 text-xl font-semibold xl:text-sm">
          <TrendingUp className="size-4 text-primary" /> Most discussed
        </h2>
        {mostDiscussedList("mt-5 flex-1 divide-y divide-border", true)}
      </aside>
    ) : (
      <aside className="mt-8 grid gap-4 border-t border-border/70 pt-6 sm:grid-cols-2 lg:hidden">
        <div className="rounded-2xl border border-border bg-card p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <TrendingUp className="size-4 text-primary" /> Most discussed
          </h2>
          {mostDiscussedList("mt-3 space-y-2 text-sm", false)}
        </div>
      </aside>
    );

  return (
      <div className={`grid gap-8 px-3 sm:px-0 ${activeDiscussion ? "lg:grid-cols-1" : "lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_285px]"} xl:gap-[17px] xl:pr-8`}>
      <div className="min-w-0 space-y-5 md:space-y-8 xl:text-sm">
      <div className="grid gap-4">
        <section className="mesh-hero animate-fade relative -mx-3 overflow-hidden border-0 px-4 py-4 sm:mx-0 sm:rounded-3xl sm:border sm:p-6 md:p-12 lg:min-h-0 lg:rounded-none lg:border-0 lg:bg-transparent lg:bg-none lg:p-0 lg:shadow-none">
        <div className="lg:hidden">
          <h1 className="max-w-3xl text-3xl font-semibold leading-[1.05] sm:text-4xl md:text-6xl">
            The <span className="text-gradient">real reasons</span> Kenyans left their jobs.
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-muted-foreground sm:mt-4 sm:text-base md:text-lg">
            Workplace stories, employer ratings and salary insights across Kenya.
          </p>
          <div className="mt-4 flex flex-wrap gap-3 sm:mt-6">
            <Button asChild size="lg" className="glow-primary">
              <Link to="/post">
                <PenLine className="size-4" /> Share your exit story
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="hidden sm:inline-flex">
              <Link to="/companies">Browse companies</Link>
            </Button>
          </div>
        </div>

        <div className="hidden lg:block">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary"><span className="size-2 rounded-full bg-primary" />Your community feed</p>
          <div className="mt-3 flex items-end justify-between gap-4">
            <div><h1 className="font-display text-4xl font-semibold tracking-tight xl:text-[32px]">The inside scoop.</h1><p className="mt-2 text-base text-muted-foreground xl:text-sm">Honest stories and useful insights from people who know work best.</p></div>
            <span className="mb-1 inline-flex shrink-0 items-center gap-2 rounded-full border border-border px-3 py-2 text-xs text-muted-foreground"><span className="size-2 rounded-full bg-cyan-400" />{stories.length} stories in this feed</span>
          </div>
          <div className="mt-6 grid grid-cols-3 gap-3">
            <div className="home-surface rounded-xl border border-border bg-card/70 px-4 py-4 xl:rounded-[0.3rem] xl:px-3 xl:py-3"><span className="text-xs text-muted-foreground">Stories in feed</span><strong className="mt-2 block text-2xl tabular-nums xl:mt-1 xl:text-lg">{stories.length.toLocaleString()}</strong></div>
            <div className="home-surface rounded-xl border border-border bg-card/70 px-4 py-4 xl:rounded-[0.3rem] xl:px-3 xl:py-3"><span className="text-xs text-muted-foreground">Employers explored</span><strong className="mt-2 block text-2xl tabular-nums xl:mt-1 xl:text-lg">{filters.companies.length.toLocaleString()}</strong></div>
            <div className="home-surface rounded-xl border border-border bg-card/70 px-4 py-4 xl:rounded-[0.3rem] xl:px-3 xl:py-3"><span className="text-xs text-muted-foreground">Helpful reactions</span><strong className="mt-2 block text-2xl tabular-nums xl:mt-1 xl:text-lg">{stories.length ? Math.round((stories.reduce((sum, story) => sum + (story.upvotes ?? 0), 0) / Math.max(1, stories.reduce((sum, story) => sum + (story.upvotes ?? 0) + (story.metoo ?? 0), 0))) * 100) : 0}%</strong></div>
          </div>
        </div>
        <div
          className="relative hidden h-full min-h-[280px] lg:hidden"
          aria-label="Candid highlights"
          role="region"
          aria-roledescription="carousel"
          onMouseEnter={() => setHeroPaused(true)}
          onMouseLeave={() => setHeroPaused(false)}
          onFocusCapture={() => setHeroPaused(true)}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setHeroPaused(false);
            }
          }}
        >
          <AnimatePresence mode="wait" initial={false}>
            {heroSlide === "pulse" ? (
              <motion.div
                key="pulse"
                initial={{ opacity: 0, x: 28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -28 }}
                transition={{ duration: reduceMotion ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 flex items-center justify-center px-2 pb-8"
              >
                <div className="h-full w-full">
                  <CandidPulse
                    compactDesktop
                    onReason={(reason) => {
                      setQ(reason);
                      scrollToFeed();
                    }}
                    onStories={() => {
                      setSort("new");
                      scrollToFeed();
                    }}
                    onThisWeek={() => {
                      setSort("trending");
                      scrollToFeed();
                    }}
                  />
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="story"
                initial={{ opacity: 0, x: 28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -28 }}
                transition={{ duration: reduceMotion ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 flex flex-col items-start justify-center px-5 pb-6 xl:px-10"
              >
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
                  Workplace stories across Kenya
                </p>
                <h1 className="max-w-none text-[clamp(2rem,3vw,3rem)] font-semibold leading-[1.04] tracking-tight">
                  Why Kenyans <span className="block text-gradient">leave their jobs.</span>
                </h1>
                <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground xl:text-base">
                  Anonymous workplace stories and salary insights from across Kenya.
                </p>
                <Button asChild size="lg" className="mt-5 glow-primary">
                  <Link to="/post">
                    <PenLine className="size-4" /> Share your exit story
                  </Link>
                </Button>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-2" aria-label="Choose hero slide">
            <button
              type="button"
              onClick={() => setHeroSlide("pulse")}
              aria-label="Show Candid Pulse"
              aria-pressed={heroSlide === "pulse"}
              className={`h-1.5 rounded-full transition-all ${heroSlide === "pulse" ? "w-8 bg-primary" : "w-2 bg-foreground/25 hover:bg-foreground/50"}`}
            />
            <button
              type="button"
              onClick={() => setHeroSlide("story")}
              aria-label="Show story introduction"
              aria-pressed={heroSlide === "story"}
              className={`h-1.5 rounded-full transition-all ${heroSlide === "story" ? "w-8 bg-primary" : "w-2 bg-foreground/25 hover:bg-foreground/50"}`}
            />
          </div>
        </div>
        </section>
      </div>

      <div className="lg:hidden"><FreePackageBanner /></div>

      <button
        type="button"
        onClick={() => setPulseSheetOpen(true)}
        className="flex w-full items-center gap-2 rounded-2xl border border-border bg-card/75 px-3 py-2 text-left shadow-sm transition-colors hover:bg-card sm:gap-3 sm:px-4 sm:py-3 lg:hidden"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary sm:size-10 sm:rounded-xl">
          <Activity className="size-4 sm:size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold sm:text-sm">Candid Pulse</span>
          <span className="block truncate text-xs text-muted-foreground">
            <span className="sm:hidden">Live workplace signals</span>
            <span className="hidden sm:inline">Anonymous workplace stories and salary insights from across Kenya.</span>
          </span>
        </span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="size-2 animate-pulse rounded-full bg-primary" /> Live
        </span>
      </button>

      <Drawer open={pulseSheetOpen} onOpenChange={setPulseSheetOpen}>
        <DrawerContent className="max-h-[82dvh] overflow-y-auto rounded-t-[2rem] border-border bg-background px-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:hidden">
          <DrawerHeader className="px-1 pb-4 text-left">
            <DrawerTitle>Candid Pulse</DrawerTitle>
            <DrawerDescription>Live workplace signals from across Kenya.</DrawerDescription>
          </DrawerHeader>
          <CandidPulse
            onReason={(reason) => {
              setQ(reason);
              setPulseSheetOpen(false);
              scrollToFeed();
            }}
            onStories={() => {
              setSort("new");
              setPulseSheetOpen(false);
              scrollToFeed();
            }}
            onThisWeek={() => {
              setSort("trending");
              setPulseSheetOpen(false);
              scrollToFeed();
            }}
          />
        </DrawerContent>
      </Drawer>

      <div
        className={`grid min-w-0 gap-6 ${activeDiscussion ? "lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]" : "grid-cols-1"}`}
      >
        <div id="feed" className="min-w-0 scroll-mt-20 space-y-0">
          <Link to="/post" className="home-surface mb-5 hidden min-h-20 items-center gap-4 rounded-xl border border-border bg-card px-5 transition-colors lg:flex xl:min-h-16 xl:gap-3 xl:rounded-[0.3rem] xl:px-4">
            <span className="flex size-12 items-center justify-center rounded-full bg-primary/15 text-primary xl:size-9"><Sparkles className="size-5 xl:size-4" /></span>
            <span className="flex-1 text-base font-medium xl:text-sm">What’s the real story at work?</span>
            <span className="text-sm font-semibold">Write anonymously</span>
          </Link>
          <FeedChips
            className="lg:hidden"
            verified={Boolean(user?.emailVerified)}
            signedIn={Boolean(user)}
            lens={lens}
            sort={sort}
            radarCount={watchedCompanies.data?.length ?? 0}
            nearLabel={nearMe.location?.label ?? null}
            onLens={(next) => {
              setLens((current) => (current === next ? null : next));
              nearMe.setOn(false);
            }}
            onSort={setSort}
            onClearLens={() => { setLens(null); nearMe.setOn(false); }}
            onNear={() => {
              if (lens === "near") {
                setLens(null);
                nearMe.setOn(false);
              } else {
                setLens("near");
                if (nearMe.location) nearMe.setOn(true);
                else setNearSheetOpen(true);
              }
            }}
          />
          {nearActive ? (
            <NearMePanel
              employers={(nearFeed.data?.employers ?? []) as NearEmployer[]}
              loading={nearFeed.isPending}
              onChange={() => setNearSheetOpen(true)}
            />
          ) : null}
          <NearMeSheet open={nearSheetOpen} onOpenChange={setNearSheetOpen} />
          <FilterBar
            inputId="feed-search"
            hideControlsAtXl
            query={q}
            onQueryChange={setQ}
            placeholder="Search stories, employers…"
            canReset={canReset}
            onReset={() => {
              setQ("");
              window.dispatchEvent(new Event("candid:feed-search-reset"));
              setIndustry(null);
              setCounty(null);
              setArea(null);
              setSort("new");
              setLens(null);
              nearMe.setOn(false);
            }}
            collapsibleFilters
            filters={[
              {
                id: "sort",
                label: "Sort",
                value: sort,
                required: true,
                options: SORTS.map((s) => s.key),
                optionLabel: (key) => SORTS.find((s) => s.key === key)?.label ?? key,
                onChange: (next) => setSort((next as typeof sort) ?? "new"),
              },
              {
                id: "industry",
                label: "Industry",
                value: industry,
                options: filters.industries,
                onChange: setIndustry,
              },
              {
                id: "county",
                label: "County",
                value: county,
                options: filters.counties,
                onChange: (next) => {
                  setCounty(next);
                  setArea(null);
                },
              },
              {
                id: "area",
                label: "Area",
                value: area,
                options: areaOptions,
                onChange: setArea,
              },
            ]}
          />

          {feedPending ? (
            <div className="space-y-4">
              <PulseLoader label="Loading stories" />
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-44 w-full rounded-2xl" />
              ))}
            </div>
          ) : stories.length === 0 ? (
            <p className="rounded-2xl border border-border p-8 text-center text-sm text-muted-foreground">
              {nearActive
                ? `No stories within ${nearMe.radius} km yet. Try searching wider from Change above.`
                : lens === "following"
                  ? "No stories from people you follow yet. Follow members from their profiles to see their stories here."
                  : radarOnly && watchedCompanies.data?.length === 0
                    ? "You aren't watching any companies yet. Watch a company to see its stories here."
                    : radarOnly && feedPages.hasNextPage
                      ? "No stories from the companies you watch in this batch yet. Load more to continue scanning."
                      : radarOnly
                        ? "No stories from the companies you watch yet."
                        : "No stories match these filters yet."}
            </p>
          ) : (
            stories
              .slice(0, visibleCount)
              .map((story, index) => (
                <StoryCard
                  key={story.id}
                  story={story}
                  index={index}
                  trackedCompany={Boolean(
                    (story.company_id && watchedCompanies.ids.has(story.company_id)) ||
                    (story.company_slug && watchedCompanies.slugs.has(story.company_slug)),
                  )}
                  discussionOpen={activeDiscussion?.id === story.id}
                  onToggleDiscussion={() =>
                    setActiveDiscussion((current) => (current?.id === story.id ? null : story))
                  }
                />
              ))
          )}
          {stories.length > visibleCount || (pagedFeed && feedPages.hasNextPage) ? (
            <div className="flex justify-center py-3">
              <Button
                variant="outline"
                onClick={(event) => {
                  if (visibleCount < stories.length) {
                    expandBy(20, event.currentTarget);
                  } else {
                    const anchor = event.currentTarget;
                    void feedPages.fetchNextPage().then((result) => {
                      if (result.isSuccess) expandBy(20, anchor);
                    });
                  }
                }}
                disabled={feedPages.isFetchingNextPage}
              >
                {feedPages.isFetchingNextPage
                  ? "Loading stories…"
                  : visibleCount < stories.length
                    ? "Show 20 more stories"
                    : "Load more stories"}
              </Button>
            </div>
          ) : null}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {activeDiscussion ? (
            <FeedDiscussionPanel
              key={`discussion-${activeDiscussion.id}`}
              story={activeDiscussion}
              onClose={() => setActiveDiscussion(null)}
            />
          ) : null}
        </AnimatePresence>
      </div>
      {!activeDiscussion ? renderMostDiscussed(false) : null}
      </div>
      <aside className={activeDiscussion ? "hidden" : "hidden space-y-5 lg:block"}>
        {renderMostDiscussed(true)}
        <section className="home-surface rounded-2xl border border-border bg-card/80 p-5 xl:rounded-[0.3rem] xl:p-4">
          <div className="flex items-center gap-3"><span className="flex size-11 items-center justify-center rounded-xl bg-cyan-400/10 text-cyan-400 xl:size-9 xl:rounded-[0.3rem]"><Activity className="size-5 xl:size-4" /></span><h2 className="text-lg font-semibold xl:text-sm">Salary insights</h2></div>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">See how pay ranges compare across roles and experience levels.</p>
          <div className="mt-4 flex items-center justify-between rounded-lg bg-background px-4 py-3 text-xs text-muted-foreground xl:rounded-[0.3rem] xl:px-3 xl:py-2"><span>Explore salary ranges</span><ArrowRight className="size-4 text-cyan-400" /></div>
          <Link to="/salaries" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary">Explore insights <ArrowRight className="size-4" /></Link>
        </section>
        <section className="home-surface rounded-2xl border border-border bg-card/80 p-5 xl:rounded-[0.3rem] xl:p-4">
          <div className="flex items-center gap-3"><span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary xl:size-9 xl:rounded-[0.3rem]"><Lightbulb className="size-5 xl:size-4" /></span><h2 className="text-lg font-semibold xl:text-sm">Compare employers</h2></div>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">Bring the details together before your next career move.</p>
          <p className="mt-4 text-xs text-muted-foreground">Culture · pay · growth</p>
        <Link to="/compare" search={{ companyId: undefined, compareWith: undefined }} className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary">Start comparing <ArrowRight className="size-4" /></Link>
        </section>
        <section className="home-surface rounded-2xl border border-border bg-card/80 p-5 xl:rounded-[0.3rem] xl:p-4">
          <div className="flex items-center gap-3"><span className="flex size-11 items-center justify-center rounded-xl bg-rose-400/10 text-rose-400 xl:size-9 xl:rounded-[0.3rem]"><TrendingUp className="size-5 xl:size-4" /></span><h2 className="text-lg font-semibold xl:text-sm">Community voices</h2></div>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">Thoughtful stories help everyone make better work choices.</p>
          <Link to="/leaderboards" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary">Meet the community <ArrowRight className="size-4" /></Link>
        </section>
        <p className="flex items-center gap-3 px-3 py-2 text-xs text-muted-foreground"><ShieldCheck className="size-5 shrink-0" />Privacy<Link to="/privacy" className="font-semibold text-foreground text-primary">Learn how</Link></p>
      </aside>
    </div>
  );
}

function FeedChips({
  className = "",
  verified,
  signedIn,
  lens,
  sort,
  radarCount,
  nearLabel,
  onLens,
  onNear,
  onSort,
  onClearLens,
}: {
  className?: string;
  verified: boolean;
  signedIn: boolean;
  lens: null | "radar" | "following" | "near";
  sort: "new" | "top" | "trending";
  radarCount: number;
  nearLabel: string | null;
  onLens: (lens: "radar" | "following") => void;
  onNear: () => void;
  onSort: (sort: "new" | "top" | "trending") => void;
  onClearLens: () => void;
}) {
  const chip = (active: boolean) =>
    `h-9 shrink-0 gap-1.5 rounded-full px-3.5 text-sm ${active ? "" : "bg-background"}`;
  const renderGated = ({
    id,
    label,
    icon: Icon,
    count,
  }: {
    id: "radar" | "following";
    label: string;
    icon: LucideIcon;
    count?: number;
  }) => {
    const active = lens === id;
    if (!verified) {
      return (
        <Button asChild variant="outline" className={chip(false)}>
          <Link to={signedIn ? "/verify-email" : "/auth"}>
            <Icon className="size-4" /> {label}
          </Link>
        </Button>
      );
    }
    return (
      <Button
        type="button"
        variant={active ? "default" : "outline"}
        aria-pressed={active}
        onClick={() => onLens(id)}
        className={chip(active)}
      >
        <Icon className={`size-4 ${active && id === "radar" ? "animate-pulse" : ""}`} />
        {label}
        {count !== undefined ? <span className="tabular-nums opacity-75">{count}</span> : null}
      </Button>
    );
  };
  return (
    <>
    <div role="group" aria-label="Desktop feed views" className="mb-3 hidden items-center gap-1 border-b border-border lg:flex">
      <button type="button" onClick={() => { onSort("new"); onClearLens(); }} className={`rounded-t-[0.3rem] px-4 py-3 text-sm font-medium ${sort === "new" && lens === null ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}>For you</button>
      <button type="button" onClick={() => { onSort("trending"); onClearLens(); }} className={`rounded-t-[0.3rem] px-4 py-3 text-sm font-medium ${sort === "trending" && lens === null ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}><TrendingUp className="mr-2 inline size-4" />Trending</button>
      <button type="button" onClick={() => { onLens("following"); }} className={`rounded-t-[0.3rem] px-4 py-3 text-sm font-medium ${lens === "following" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}>Following</button>
      <span className="ml-auto inline-flex items-center gap-2 pb-3 text-sm text-muted-foreground"><Clock3 className="size-4" />{sort === "trending" ? "Trending stories" : sort === "top" ? "Top rated" : "Latest stories"}</span>
    </div>
    <div
      role="group"
      aria-label="Feed shortcuts"
      className={`-mx-3 mb-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden ${className}`}
    >
      {renderGated({ id: "radar", label: "Companies I watch", icon: Radar, count: radarCount })}
      {renderGated({ id: "following", label: "People I follow", icon: UserCheck })}
      <Button
        type="button"
        variant={lens === "near" ? "default" : "outline"}
        aria-pressed={lens === "near"}
        onClick={onNear}
        className={chip(lens === "near")}
      >
        <Navigation className="size-4" />
        {lens === "near" && nearLabel ? `Near ${nearLabel}` : "Near me"}
      </Button>
    </div>
    </>
  );
}

function FreePackageBanner() {
  const { user, loading } = useAuth();
  const getOnboarding = useServerFn(getOnboardingState);
  const [dismissed, setDismissed] = useState(false);
  const { data } = useQuery({
    queryKey: ["onboarding-state", user?.uid ?? null],
    queryFn: () => getOnboarding(),
    enabled: Boolean(user) && !loading,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!user || typeof window === "undefined") return;
    setDismissed(window.localStorage.getItem("candid-free-welcome:" + user.uid) === "dismissed");
  }, [user?.uid]);

  if (
    dismissed ||
    !user ||
    data?.membership.tier !== "basic" ||
    data.membership.source !== "default" ||
    data.accountType === "official"
  )
    return null;

  return (
    <section className="relative flex items-center gap-3 border-y border-primary/25 bg-primary/10 px-4 py-3 sm:rounded-2xl sm:border sm:px-5">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <Sparkles className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">You’re on Free</p>
        <p className="text-sm text-muted-foreground">
          Share stories, react, manage your posts and use privacy tools. Premium raises selected
          daily and monthly limits and lets you pin stories.
        </p>
      </div>
      <Button
        asChild
        size="sm"
        variant="outline"
        className="hidden shrink-0 rounded-full sm:inline-flex"
      >
        <Link to="/billing">View membership</Link>
      </Button>
      <button
        type="button"
        aria-label="Dismiss Free package notice"
        className="shrink-0 rounded-full p-2 text-muted-foreground hover:bg-background"
        onClick={() => {
          window.localStorage.setItem("candid-free-welcome:" + user.uid, "dismissed");
          setDismissed(true);
        }}
      >
        <X className="size-4" />
      </button>
    </section>
  );
}
