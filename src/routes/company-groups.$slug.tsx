import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { queryOptions, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  BarChart3,
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  ChevronRight,
  FileText,
  Flag,
  Loader2,
  LockKeyhole,
  MessageCircle,
  MoreHorizontal,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CompanyLogo } from "@/components/site/company-logo";
import { CompanyVerifiedBadge } from "@/components/site/company-verified-badge";
import { StoryCard } from "@/components/site/story-card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { getCompany } from "@/lib/public.functions";
import { listCompanyScores } from "@/lib/public.functions";
import type { PublicStoryRecord } from "@/lib/firebase-data.server";
import {
  applyCompanyGroupModeratorAction,
  createCompanyGroupPostAction,
  decideCompanyGroupJoinAction,
  decideCompanyGroupModeratorAction,
  decideCompanyTagCorrectionAction,
  endorseCompanyGroupModeratorAction,
  getCompanyGroup,
  getCompanyGroupModerationQueue,
  getCompanyTagCorrections,
  leaveCompanyGroupAction,
  moderateCompanyGroupPostAction,
  moderateCompanyGroupStoryAction,
  removeCompanyGroupMemberAction,
  recordCompanyGroupTimeAction,
  requestCompanyGroupJoinAction,
  suggestCompanyTagCorrectionAction,
  updateCompanyGroupRulesAction,
} from "@/lib/company-groups.functions";
import { notify as toast } from "@/lib/notifications-store";
import { cn, formatCount } from "@/lib/utils";

export const Route = createFileRoute("/company-groups/$slug")({
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(companyQuery(params.slug));
    if (!data) throw notFound();
    return { name: data.company.name };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `#${loaderData.name} community | Candid` : "Company community | Candid" }],
  }),
  component: CompanyGroupPage,
});

const companyQuery = (slug: string) => queryOptions({
  queryKey: ["company", slug],
  queryFn: () => getCompany({ data: { slug } }),
});

type GroupTab = "stories" | "discussion" | "members" | "rules" | "manage" | "tag-review";

function CompanyGroupPage() {
  const { slug } = Route.useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: companyDataResult } = useSuspenseQuery(companyQuery(slug));
  if (!companyDataResult) throw notFound();
  const companyData = companyDataResult as typeof companyDataResult & { stories: PublicStoryRecord[] };
  const company = { ...companyData.company, name: companyData.company.name ?? "Company" };
  const publicStories = companyData.stories.filter((story): story is typeof story & { id: string } => Boolean(story.id));
  const loadGroup = useServerFn(getCompanyGroup);
  const requestJoin = useServerFn(requestCompanyGroupJoinAction);
  const leaveGroup = useServerFn(leaveCompanyGroupAction);
  const postToGroup = useServerFn(createCompanyGroupPostAction);
  const loadQueue = useServerFn(getCompanyGroupModerationQueue);
  const decideJoin = useServerFn(decideCompanyGroupJoinAction);
  const decideModerator = useServerFn(decideCompanyGroupModeratorAction);
  const applyModerator = useServerFn(applyCompanyGroupModeratorAction);
  const endorseModerator = useServerFn(endorseCompanyGroupModeratorAction);
  const updateRules = useServerFn(updateCompanyGroupRulesAction);
  const moderatePost = useServerFn(moderateCompanyGroupPostAction);
  const moderateStory = useServerFn(moderateCompanyGroupStoryAction);
  const removeMember = useServerFn(removeCompanyGroupMemberAction);
  const recordGroupTime = useServerFn(recordCompanyGroupTimeAction);
  const loadCorrections = useServerFn(getCompanyTagCorrections);
  const suggestTag = useServerFn(suggestCompanyTagCorrectionAction);
  const decideCorrection = useServerFn(decideCompanyTagCorrectionAction);
  const [tab, setTab] = useState<GroupTab>("stories");
  const [body, setBody] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [applicationNote, setApplicationNote] = useState("");
  const [rulesDraft, setRulesDraft] = useState<string[]>([]);
  const [storyForCorrection, setStoryForCorrection] = useState("");
  const [correctionCompanyId, setCorrectionCompanyId] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [hashtagPreviewOpen, setHashtagPreviewOpen] = useState(false);
  const reduceMotion = Boolean(useReducedMotion());

  const group = useQuery({
    queryKey: ["company-group", company.id, user?.uid ?? null],
    queryFn: () => loadGroup({ data: { company_id: company.id } }),
  });
  const groupView = group.data;
  const viewer = groupView?.viewer ?? {
    signed_in: false, is_member: false, role: null, is_moderator: false, is_official: false, is_company_representative: false,
    account_type: "unknown", can_post: false, post_mode: "member", join_request_status: null,
    moderator_application_status: null, moderator_verification_status: "not_submitted",
  };
  useEffect(() => {
    if (!user?.emailVerified || !groupView?.viewer.is_member) return;
    let active = true;
    const sendHeartbeat = () => {
      if (active && document.visibilityState === "visible") {
        void recordGroupTime({ data: { company_id: company.id, seconds: 60 } }).catch(() => undefined);
      }
    };
    const timer = window.setInterval(sendHeartbeat, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [company.id, groupView?.viewer.is_member, recordGroupTime, user?.emailVerified]);
  const moderationQueue = useQuery({
    queryKey: ["company-group-moderation", company.id],
    queryFn: () => loadQueue({ data: { company_id: company.id } }),
    enabled: Boolean(viewer?.is_moderator),
  });
  const corrections = useQuery({
    queryKey: ["company-tag-corrections", company.id, user?.uid ?? null],
    queryFn: () => loadCorrections({ data: { company_id: company.id } }),
    enabled: Boolean(user),
  });
  const directory = useQuery({
    queryKey: ["company-scores"],
    queryFn: () => listCompanyScores(),
    enabled: Boolean(viewer?.is_moderator || hashtagPreviewOpen),
    staleTime: 60_000,
  });

  useEffect(() => {
    if (groupView?.group.rules) setRulesDraft(groupView.group.rules);
  }, [groupView?.group.rules]);

  const tabs: Array<{ id: GroupTab; label: string; icon: typeof FileText; count?: number }> = [
    { id: "stories", label: "Stories", icon: FileText, count: publicStories.length },
    { id: "discussion", label: "Discussion", icon: MessageCircle, count: groupView?.posts.length ?? 0 },
    { id: "members", label: "Members", icon: Users, count: groupView?.member_count ?? 0 },
    { id: "rules", label: "Rules", icon: ShieldCheck },
    ...(viewer?.is_moderator ? [{ id: "manage" as const, label: "Manage", icon: LockKeyhole }] : []),
    { id: "tag-review", label: "Tag review", icon: Flag, count: corrections.data?.length ?? 0 },
  ];

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["company-group", company.id] }),
      queryClient.invalidateQueries({ queryKey: ["company-group-moderation", company.id] }),
      queryClient.invalidateQueries({ queryKey: ["company-tag-corrections", company.id] }),
      queryClient.invalidateQueries({ queryKey: ["company", slug] }),
    ]);
  }

  async function run<T>(action: () => Promise<T>, successMessage?: string | ((result: T) => string)) {
    setBusy(true);
    setError("");
    try {
      const result = await action();
      const message = typeof successMessage === "function" ? successMessage(result) : successMessage;
      if (message) toast.success(message);
      await refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not complete that action.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function submitGroupPost(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(async () => {
      await postToGroup({ data: { company_id: company.id, body, anonymous: anonymous && viewer?.post_mode !== "official_company" } });
      setBody("");
      setAnonymous(false);
    }, "Posted to the company community");
  }

  async function saveRules(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(async () => {
      await updateRules({ data: { company_id: company.id, rules: rulesDraft } });
    }, "Group rules updated");
  }

  async function suggestCorrection(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(async () => {
      await suggestTag({ data: { story_id: storyForCorrection, from_company_id: company.id, to_company_id: correctionCompanyId, reason: correctionReason } });
      setStoryForCorrection("");
      setCorrectionCompanyId("");
      setCorrectionReason("");
    }, "Tag suggestion sent to the other group");
  }

  const visibleCorrections = useMemo(() => corrections.data ?? [], [corrections.data]);

  if (group.isLoading) {
    return <div className="flex min-h-[60dvh] items-center justify-center text-sm text-muted-foreground"><Loader2 className="mr-2 size-4 animate-spin" />Opening #{company.slug}…</div>;
  }
  if (!groupView) return <section className="mx-auto max-w-xl py-16 text-center"><h1 className="text-2xl font-semibold">Community unavailable</h1><p className="mt-2 text-sm text-muted-foreground">This company page is not available for group access.</p><Button asChild variant="outline" className="mt-5 rounded-full"><Link to="/companies/$slug" params={{ slug }}>Back to company</Link></Button></section>;

  const joinStatus = viewer?.join_request_status;
  const applicationStatus = viewer?.moderator_application_status;
  const isCompanyAccount = viewer?.account_type === "company";
  const hiddenStoryIds = new Set(groupView.hidden_story_ids ?? []);
  const visibleStories = publicStories.filter((story) => !hiddenStoryIds.has(story.id));
  const scoreRows = (directory.data?.companies ?? []).filter(
    (score): score is typeof score & { company_id: string; slug: string } =>
      Boolean(score.company_id && score.slug),
  );
  const storyRankedCompanies = [...scoreRows].sort(
    (a, b) => Number(b.story_count ?? 0) - Number(a.story_count ?? 0),
  );
  const currentCompanyScore = scoreRows.find((score) => score.company_id === company.id) ?? null;
  const currentStoryCount = Number(currentCompanyScore?.story_count ?? 0);
  const storyRank = currentCompanyScore && currentStoryCount > 0
    ? 1 + storyRankedCompanies.filter((score) => Number(score.story_count ?? 0) > currentStoryCount).length
    : null;
  const ratedCompanies = scoreRows
    .filter((score) => Number(score.rating_count ?? 0) > 0 && score.overall !== null)
    .sort((a, b) => Number(b.overall ?? 0) - Number(a.overall ?? 0));
  const currentOverall = currentCompanyScore?.overall;
  const cultureRank = currentOverall !== null && currentOverall !== undefined &&
      Number(currentCompanyScore?.rating_count ?? 0) > 0
    ? 1 + ratedCompanies.filter((score) => Number(score.overall ?? 0) > currentOverall).length
    : null;
  const comparisonCompanies = [
    ...storyRankedCompanies.filter((score) => Number(score.story_count ?? 0) > 0).slice(0, 4),
  ];
  if (currentCompanyScore && !comparisonCompanies.some((score) => score.company_id === company.id)) {
    comparisonCompanies.push(currentCompanyScore);
  }
  comparisonCompanies.sort((a, b) => Number(b.story_count ?? 0) - Number(a.story_count ?? 0));
  const maxComparisonStories = Math.max(
    1,
    ...comparisonCompanies.map((score) => Number(score.story_count ?? 0)),
  );

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="company-group-page mx-auto w-full max-w-[1500px] px-4 pb-12 pt-4 sm:px-6 lg:px-10 lg:pt-8 xl:max-w-none xl:px-8 xl:pb-10 xl:pt-5 xl:[&_button]:h-8 xl:[&_button]:rounded-[0.3rem] xl:[&_button]:px-2.5 xl:[&_button]:text-xs xl:[&_button_svg]:size-3.5 xl:[&_input]:h-8 xl:[&_input]:rounded-[0.3rem] xl:[&_input]:text-xs xl:[&_textarea]:min-h-20 xl:[&_textarea]:rounded-[0.3rem] xl:[&_textarea]:text-xs xl:[&_select]:h-8 xl:[&_select]:rounded-[0.3rem] xl:[&_select]:text-xs xl:[&_a]:rounded-[0.3rem] xl:[&_h2]:text-base">
        <header className="grid gap-5 border-b border-border pb-6 sm:pb-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-end xl:gap-4 xl:pb-4">
          <div className="flex min-w-0 items-center gap-4 sm:gap-5 xl:gap-3">
            <CompanyLogo name={company.name} sizeClassName="size-16 rounded-2xl sm:size-20 sm:rounded-[1.6rem] xl:size-12 xl:rounded-[0.3rem]" />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-primary xl:text-[9px] xl:tracking-[0.16em]">Company community</p>
              <h1 className="mt-1 flex min-w-0 items-center gap-1 truncate font-display text-3xl font-semibold tracking-tight sm:text-4xl xl:text-[28px]"><span className="truncate">{company.name}</span>{company.verified ? <CompanyVerifiedBadge className="size-6 xl:size-5" /> : null}</h1>
              <p className="mt-1 flex min-w-0 items-center gap-1 truncate text-sm text-muted-foreground xl:text-xs">
                <span className="truncate">{company.industry ?? "Company"} ·</span>
                <Dialog open={hashtagPreviewOpen} onOpenChange={setHashtagPreviewOpen}>
                  <DialogTrigger asChild>
                    <button
                      type="button"
                      aria-label={`See how hashtag ${company.slug} compares with other company hashtags`}
                      className="shrink-0 rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      #{company.slug}
                    </button>
                  </DialogTrigger>
                  <DialogContent className="max-h-[85dvh] max-w-xl overflow-y-auto border-border bg-background p-0">
                    <div className="border-b border-border p-5 pr-12 sm:p-7 sm:pr-14 xl:p-4 xl:pr-12">
                      <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">
                        <TrendingUp className="size-4" />
                        Hashtag performance
                      </div>
                      <DialogHeader className="mt-3 space-y-2 text-left">
                        <DialogTitle className="font-display text-3xl font-semibold tracking-tight xl:text-xl">
                          #{company.slug}
                        </DialogTitle>
                        <DialogDescription className="max-w-md leading-5">
                          See how this company hashtag compares across Candid’s published stories and member ratings.
                        </DialogDescription>
                      </DialogHeader>
                    </div>
                    {directory.isLoading ? (
                      <div className="flex items-center gap-3 px-5 py-10 text-sm text-muted-foreground sm:px-7">
                        <span className="size-4 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
                        Loading hashtag performance…
                      </div>
                    ) : directory.isError || directory.data?.error ? (
                      <p role="alert" className="px-5 py-10 text-sm text-muted-foreground sm:px-7">
                        Performance data is temporarily unavailable. Please try again shortly.
                      </p>
                    ) : currentCompanyScore ? (
                      <>
                        <div className="grid divide-y divide-border border-b border-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                          <div className="p-5 sm:p-6 xl:p-3">
                            <p className="flex items-center gap-2 text-xs text-muted-foreground"><BarChart3 className="size-4 text-primary" />Story activity</p>
                            <p className="mt-3 font-display text-3xl font-semibold xl:mt-2 xl:text-xl">{formatCount(currentStoryCount)}</p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {storyRank ? `#${storyRank} of ${scoreRows.length} hashtags` : "Not ranked yet"}
                            </p>
                          </div>
                          <div className="p-5 sm:p-6 xl:p-3">
                            <p className="flex items-center gap-2 text-xs text-muted-foreground"><Star className="size-4 text-primary" />Culture score</p>
                            <p className="mt-3 font-display text-3xl font-semibold xl:mt-2 xl:text-xl">
                              {currentOverall === null || currentOverall === undefined ? "—" : `${Number(currentOverall).toFixed(1)}/5`}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {cultureRank ? `#${cultureRank} of ${ratedCompanies.length} rated` : "No member ratings yet"}
                            </p>
                          </div>
                          <div className="p-5 sm:p-6 xl:p-3">
                            <p className="flex items-center gap-2 text-xs text-muted-foreground"><Users className="size-4 text-primary" />Would work here again</p>
                            <p className="mt-3 font-display text-3xl font-semibold xl:mt-2 xl:text-xl">
                              {currentCompanyScore.would_work_again_pct === null
                                ? "—"
                                : `${Math.round(Number(currentCompanyScore.would_work_again_pct))}%`}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              From {formatCount(Number(currentCompanyScore.rating_count ?? 0))} member ratings
                            </p>
                          </div>
                        </div>
                        <section className="p-5 sm:p-7 xl:p-4">
                          <div className="mb-5">
                            <h3 className="text-sm font-semibold">Story activity across hashtags</h3>
                            <p className="mt-1 text-xs text-muted-foreground">Compared with the most discussed company hashtags.</p>
                          </div>
                          {comparisonCompanies.length ? (
                            <ol className="space-y-4">
                              {comparisonCompanies.map((score, index) => {
                                const isCurrent = score.company_id === company.id;
                                const storyCount = Number(score.story_count ?? 0);
                                const barWidth = (storyCount / maxComparisonStories) * 100;
                                return (
                                  <li key={score.company_id} className="grid grid-cols-[minmax(5rem,7rem)_1fr_auto] items-center gap-3">
                                    <span className={`truncate text-xs ${isCurrent ? "font-semibold text-primary" : "text-muted-foreground"}`}>
                                      #{score.slug}
                                    </span>
                                    <span className="h-2 overflow-hidden rounded-full bg-secondary">
                                      <motion.span
                                        aria-hidden="true"
                                        className={`block h-full rounded-full ${isCurrent ? "bg-primary" : "bg-muted-foreground/50"}`}
                                        initial={{ width: reduceMotion ? `${barWidth}%` : 0 }}
                                        animate={{ width: `${barWidth}%` }}
                                        transition={{ duration: reduceMotion ? 0 : 0.75, delay: reduceMotion ? 0 : index * 0.08, ease: "easeOut" }}
                                      />
                                    </span>
                                    <span className={`w-8 text-right text-xs tabular-nums ${isCurrent ? "font-semibold text-primary" : "text-muted-foreground"}`}>
                                      {formatCount(storyCount)}
                                    </span>
                                  </li>
                                );
                              })}
                            </ol>
                          ) : (
                            <p className="border-y border-border py-5 text-sm text-muted-foreground">
                              No published stories to compare yet.
                            </p>
                          )}
                        </section>
                        <p className="border-t border-border px-5 py-4 text-[11px] leading-5 text-muted-foreground sm:px-7">
                          Rankings use currently published stories and available member ratings across {formatCount(scoreRows.length)} company hashtags.
                        </p>
                      </>
                    ) : (
                      <p className="px-5 py-10 text-sm text-muted-foreground sm:px-7">
                        There isn’t enough public data to rank this hashtag yet.
                      </p>
                    )}
                  </DialogContent>
                </Dialog>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 md:justify-end">
            <span className="inline-flex h-10 items-center gap-2 rounded-full border border-border px-4 text-sm text-muted-foreground xl:h-8 xl:gap-1.5 xl:rounded-[0.3rem] xl:px-2.5 xl:text-xs"><Users className="size-4 xl:size-3.5" />{groupView.member_count} members</span>
            {!user ? <Button asChild className="h-10 rounded-full px-5 xl:h-8 xl:rounded-[0.3rem] xl:px-3 xl:text-xs"><Link to="/auth">Sign in to join</Link></Button> : user.emailVerified ? viewer.is_member ? (
              <Button variant="outline" disabled={busy} onClick={() => void run(() => leaveGroup({ data: { company_id: company.id } }), "You left this group")} className="h-10 rounded-full px-5 xl:h-8 xl:rounded-[0.3rem] xl:px-3 xl:text-xs">Leave group</Button>
            ) : isCompanyAccount ? (
              <span className="inline-flex h-10 items-center rounded-full border border-border px-4 text-xs text-muted-foreground">Company accounts don’t join worker groups</span>
            ) : joinStatus === "pending" ? (
              <Button variant="outline" disabled={busy} onClick={() => void run(() => requestJoin({ data: { company_id: company.id } }), (result) => result.status === "active" ? "You joined this group" : "Your request is still pending")} className="h-10 rounded-full px-5 xl:h-8 xl:rounded-[0.3rem] xl:px-3 xl:text-xs">Check request</Button>
            ) : (
              <Button disabled={busy} onClick={() => void run(() => requestJoin({ data: { company_id: company.id } }), (result) => result.status === "active" ? "You joined this group" : "Join request sent")} className="h-10 rounded-full px-5 xl:h-8 xl:rounded-[0.3rem] xl:px-3 xl:text-xs">Request to join <ArrowRight className="size-4" /></Button>
            ) : <Button asChild className="h-10 rounded-full px-5 xl:h-8 xl:rounded-[0.3rem] xl:px-3 xl:text-xs"><Link to="/verify-email">Verify email to join</Link></Button>}
          </div>
        </header>

        <div className="mt-5 flex items-center gap-1 overflow-x-auto border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden xl:mt-3" role="tablist" aria-label="Company group sections">
          {tabs.map(({ id, label, icon: Icon, count }) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cn("flex min-h-12 shrink-0 items-center gap-2 border-b-2 px-3 text-sm transition-colors sm:px-4 xl:min-h-9 xl:gap-1.5 xl:px-3 xl:text-xs", tab === id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
              <Icon className="size-4 xl:size-3.5" />{label}{count !== undefined ? <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] xl:rounded-[0.3rem] xl:px-1.5">{count}</span> : null}
            </button>
          ))}
        </div>

        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-10 xl:mt-4 xl:grid-cols-[minmax(0,1fr)_240px] xl:gap-5">
          <section className="min-w-0">
            {tab === "stories" ? (
              <div>
                <div className="mb-5 flex items-end justify-between gap-4 xl:mb-3 xl:gap-3">
                  <div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">Tagged #{company.slug}</p><h2 className="mt-1 font-display text-2xl font-semibold xl:text-base">Workplace stories</h2></div>
                  <Button asChild variant="outline" className="h-10 shrink-0 rounded-full xl:h-8 xl:rounded-[0.3rem] xl:text-xs"><Link to="/post">Share a story</Link></Button>
                </div>
                {visibleStories.length ? <div className="space-y-4 xl:space-y-2">{visibleStories.map((story) => <div key={story.id}><StoryCard story={story} compactDesktop />{viewer.is_moderator ? <button type="button" onClick={() => { const reason = window.prompt("Why should this story be hidden from this company group?"); if (reason?.trim()) void run(() => moderateStory({ data: { company_id: company.id, story_id: story.id, decision: "hide", reason } }), "Story hidden from this group"); }} className="mt-2 text-xs text-muted-foreground hover:text-foreground">Hide from this group</button> : null}</div>)}</div> : <EmptyState icon={FileText} title="No stories here yet" description={hiddenStoryIds.size ? "There are no visible stories in this group right now." : "The first story tagged to this company will start the conversation."} />}
                {viewer.is_moderator && hiddenStoryIds.size ? <section className="mt-8 border-t border-border pt-5"><h3 className="text-sm font-semibold">Hidden from this group</h3><p className="mt-1 text-xs text-muted-foreground">This only changes the company group wall. The original story and main feed are not affected.</p><div className="mt-3 space-y-2">{publicStories.filter((story) => hiddenStoryIds.has(story.id)).map((story) => <div key={story.id} className="flex items-center gap-3 border-b border-border py-3"><p className="min-w-0 flex-1 truncate text-sm">{story.title}</p><Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => moderateStory({ data: { company_id: company.id, story_id: story.id, decision: "restore", reason: "" } }), "Story restored to group")}>Restore</Button></div>)}</div></section> : null}
              </div>
            ) : null}

            {tab === "discussion" ? (
              <div>
                <div className="mb-5 xl:mb-3"><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">Member space</p><h2 className="mt-1 font-display text-2xl font-semibold">Group discussion</h2><p className="mt-1 text-sm text-muted-foreground xl:text-xs">A place for members to compare experiences and support each other.</p></div>
                {viewer.can_post ? (
                  <form onSubmit={submitGroupPost} className="mb-7 border-y border-border py-5 xl:mb-4 xl:rounded-[0.3rem] xl:border xl:border-border xl:bg-card/60 xl:p-3">
                    {viewer.post_mode === "official_company" ? <p className="mb-3 inline-flex items-center gap-2 text-xs font-medium text-primary"><BadgeCheck className="size-4" />Posting as verified company</p> : null}
                    <Label htmlFor="group-post" className="sr-only">Write to the company group</Label>
                    <Textarea id="group-post" value={body} onChange={(event) => setBody(event.target.value)} minLength={12} maxLength={3000} placeholder="Share something useful with this company community…" className="min-h-32 resize-y border-0 bg-transparent px-0 text-base shadow-none focus-visible:ring-0 xl:min-h-20 xl:text-xs" />
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 xl:mt-2 xl:gap-2 xl:pt-2">
                      {viewer.post_mode !== "official_company" ? <label className="inline-flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={anonymous} onChange={(event) => setAnonymous(event.target.checked)} className="size-4 accent-primary" />Post anonymously</label> : <span className="text-xs text-muted-foreground">Official company updates are labeled.</span>}
                      <div className="flex items-center gap-3"><span className="text-xs text-muted-foreground">{body.length}/3000</span><Button type="submit" disabled={busy || body.trim().length < 12} className="h-10 rounded-full px-5">Post <ArrowRight className="size-4" /></Button></div>
                    </div>
                    {error ? <p role="alert" className="mt-3 text-sm text-danger">{error}</p> : null}
                  </form>
                ) : (
                  <div className="mb-7 flex items-start gap-3 border-y border-border py-5"><LockKeyhole className="mt-0.5 size-5 shrink-0 text-primary" /><div><p className="text-sm font-medium">{isCompanyAccount ? "Read-only company access" : "Join the group to take part"}</p><p className="mt-1 text-sm leading-6 text-muted-foreground">{isCompanyAccount ? "Verified company accounts with Premium can publish a clearly labeled official update." : "Anyone can read public stories. A moderator reviews requests when one is active; otherwise, you join immediately."}</p></div></div>
                )}
                {groupView.posts.length ? <div className="divide-y divide-border">{groupView.posts.map((post) => <article key={post.id} className="py-5 xl:py-3"><div className="flex items-start gap-3 xl:gap-2"><span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary text-xs font-semibold text-muted-foreground xl:size-8 xl:rounded-[0.3rem]">{post.author_photo_url ? <img src={post.author_photo_url} alt="" className="size-full object-cover" /> : (post.author_username?.[0] ?? "M").toUpperCase()}</span><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="text-sm font-semibold xl:text-xs">{post.author_kind === "official_company" ? `${company.name} · Official` : post.author_username}</span>{post.author_kind === "official_company" ? <><BadgeCheck className="size-4 text-primary xl:size-3.5" />{company.verified ? <CompanyVerifiedBadge className="size-4 xl:size-3.5" /> : null}</> : null}<time className="ml-auto shrink-0 text-xs text-muted-foreground xl:text-[10px]">{formatDate(post.created_at)}</time></div><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground/90 xl:mt-1 xl:text-xs xl:leading-5">{post.body}</p></div>{viewer.is_moderator && post.author_kind !== "official_company" ? <button type="button" aria-label="Hide discussion post" onClick={() => { const reason = window.prompt("Why does this post break the group rules?"); if (reason?.trim()) void run(() => moderatePost({ data: { company_id: company.id, post_id: post.id, reason } }), "Post hidden from this group"); }} className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground xl:size-7"><MoreHorizontal className="size-5 xl:size-4" /></button> : null}</div></article>)}</div> : <EmptyState icon={MessageCircle} title="A thoughtful conversation starts here" description="Members can share questions, context, and support. Workplace stories remain in the public story stream." />}
              </div>
            ) : null}

            {tab === "members" ? (
              <div><div className="mb-5 xl:mb-3"><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">People</p><h2 className="mt-1 font-display text-2xl font-semibold xl:text-base">Group members</h2></div>{viewer.is_member ? groupView.members.length ? <div className="divide-y divide-border">{groupView.members.map((member) => <div key={member.user_id} className="flex items-center gap-3 py-3 xl:gap-2 xl:py-2"><span className="flex size-10 items-center justify-center overflow-hidden rounded-full bg-secondary text-xs font-semibold xl:size-8 xl:rounded-[0.3rem]">{member.photo_url ? <img src={member.photo_url} alt="" className="size-full object-cover" /> : member.username[0]?.toUpperCase()}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium xl:text-xs">@{member.username}</p><p className="text-xs text-muted-foreground xl:text-[10px]">{member.role === "lead_moderator" ? "Lead moderator" : member.role === "moderator" ? "Moderator" : "Member"}</p></div>{viewer.is_moderator && member.role === "member" ? <Button size="sm" variant="ghost" onClick={() => { const reason = window.prompt("Reason for removing this member?"); if (reason?.trim()) void run(() => removeMember({ data: { company_id: company.id, user_id: member.user_id, reason } }), "Member removed"); }}>Remove</Button> : null}</div>)}</div> : <EmptyState icon={Users} title="The member list is private to members" description="Join this group to see other members." /> : <div className="border-y border-border py-7 xl:py-4"><p className="text-sm font-medium xl:text-xs">Members choose to be here</p><p className="mt-1 text-sm text-muted-foreground xl:text-xs">Join to see the member list. Your work history doesn’t automatically make your membership public.</p></div>}</div>
            ) : null}

            {tab === "rules" ? (
              <div><div className="mb-5"><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">Group norms</p><h2 className="mt-1 font-display text-2xl font-semibold">Rules for #{company.slug}</h2></div>{viewer.is_moderator ? <form onSubmit={saveRules} className="space-y-4">{rulesDraft.map((rule, index) => <div key={index} className="flex items-start gap-3"><span className="mt-3 text-xs font-semibold text-primary">{String(index + 1).padStart(2, "0")}</span><Input value={rule} maxLength={240} onChange={(event) => setRulesDraft((current) => current.map((item, row) => row === index ? event.target.value : item))} className="h-12" /><button type="button" aria-label="Remove rule" onClick={() => setRulesDraft((current) => current.filter((_, row) => row !== index))} className="flex size-11 shrink-0 items-center justify-center text-muted-foreground hover:text-danger">×</button></div>)}{rulesDraft.length < 10 ? <Button type="button" variant="outline" onClick={() => setRulesDraft((current) => [...current, ""])} className="rounded-full">Add rule</Button> : null}<Button type="submit" disabled={busy} className="ml-2 rounded-full">Save rules</Button></form> : <ol className="divide-y divide-border">{groupView.group.rules.map((rule, index) => <li key={`${index}-${rule}`} className="flex gap-4 py-5"><span className="text-xs font-semibold text-primary">{String(index + 1).padStart(2, "0")}</span><p className="text-sm leading-6">{rule}</p></li>)}</ol>}<p className="mt-6 border-l-2 border-primary/50 pl-4 text-xs leading-5 text-muted-foreground">Moderators apply group rules consistently. Decisions are recorded, and you can ask Candid to review a removal or hidden discussion.</p></div>
            ) : null}

            {tab === "manage" && viewer.is_moderator ? (
              <div className="space-y-10 xl:space-y-6">
                <section><div className="mb-4"><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">Access</p><h2 className="mt-1 font-display text-2xl font-semibold">Join requests</h2></div>{moderationQueue.data?.joins.length ? <div className="divide-y divide-border">{moderationQueue.data.joins.map((entry) => <div key={entry.user_id} className="flex flex-wrap items-center gap-3 py-4"><div className="min-w-0 flex-1"><p className="text-sm font-medium">@{entry.username}</p><p className="text-xs text-muted-foreground">Requested {formatDate(entry.created_at)}</p></div><Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => decideJoin({ data: { company_id: company.id, user_id: entry.user_id, decision: "decline" } }))}>Decline</Button><Button size="sm" disabled={busy} onClick={() => void run(() => decideJoin({ data: { company_id: company.id, user_id: entry.user_id, decision: "approve" } }), "Member approved")}>Approve</Button></div>)}</div> : <p className="border-y border-border py-5 text-sm text-muted-foreground">No requests waiting.</p>}</section>
                <section><div className="mb-4"><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">Company appointments</p><h2 className="mt-1 font-display text-2xl font-semibold">Moderator candidates</h2><p className="mt-1 text-sm text-muted-foreground">The verified company representative reviews applications and appoints group moderators. Community vouches and contributions help inform the decision.</p></div>{moderationQueue.data?.applications.length ? <div className="divide-y divide-border">{moderationQueue.data.applications.map((candidate) => <div key={candidate.user_id} className="py-4"><div className="flex flex-wrap items-start gap-3"><div className="min-w-0 flex-1"><p className="flex items-center gap-2 text-sm font-medium">{candidate.username}{candidate.recommended ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary">Recommended</span> : null}</p><p className="mt-1 text-xs text-muted-foreground">{candidate.endorsements} vouches · {candidate.contributions} contributions</p></div><div className="flex gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => decideModerator({ data: { company_id: company.id, candidate_id: candidate.user_id, decision: "decline" } }))}>Decline</Button><Button size="sm" disabled={busy} onClick={() => void run(() => decideModerator({ data: { company_id: company.id, candidate_id: candidate.user_id, decision: "approve" } }), "Company group moderator appointed")}>Appoint moderator</Button></div></div>{candidate.note ? <p className="mt-3 text-sm leading-6 text-muted-foreground">{candidate.note}</p> : null}</div>)}</div> : <p className="border-y border-border py-5 text-sm text-muted-foreground">No moderator applications are waiting. Members can apply after passing Candid’s identity check.</p>}<Button asChild variant="outline" className="mt-4 rounded-full"><Link to="/moderator-forum">Open moderator forum <ArrowRight className="size-4" /></Link></Button></section>
                <section><div className="mb-4"><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">Tag accuracy</p><h2 className="mt-1 font-display text-2xl font-semibold">Suggest a story tag correction</h2><p className="mt-1 text-sm text-muted-foreground">The other group reviews first; the story author makes the final choice.</p></div><form onSubmit={suggestCorrection} className="grid gap-3 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="correction-story">Story</Label><select id="correction-story" value={storyForCorrection} onChange={(event) => setStoryForCorrection(event.target.value)} className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"><option value="">Choose a story</option>{publicStories.map((story) => <option key={story.id} value={story.id}>{story.title.slice(0, 70)}</option>)}</select></div><div className="space-y-2"><Label htmlFor="correction-company">Belongs under</Label><div className="flex items-center gap-2"><Select value={correctionCompanyId} onValueChange={setCorrectionCompanyId}><SelectTrigger id="correction-company" className="h-11 flex-1 rounded-xl"><SelectValue placeholder="Choose company" /></SelectTrigger><SelectContent>{(directory.data?.companies ?? []).filter((item) => item.company_id && item.company_id !== company.id).map((item) => <SelectItem key={item.company_id} value={item.company_id!}><span className="flex items-center gap-1"><span className="truncate">{item.name}</span>{item.verified ? <CompanyVerifiedBadge /> : null}</span></SelectItem>)}</SelectContent></Select>{directory.data?.companies.find((item) => item.company_id === correctionCompanyId)?.verified ? <CompanyVerifiedBadge /> : null}</div></div><div className="space-y-2 sm:col-span-2"><Label htmlFor="correction-reason">Why this tag may be wrong</Label><Textarea id="correction-reason" value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} maxLength={700} className="min-h-20" /></div><div className="sm:col-span-2"><Button disabled={busy || !storyForCorrection || !correctionCompanyId || correctionReason.trim().length < 5} className="rounded-full">Send suggestion <ArrowRight className="size-4" /></Button></div></form></section>
              </div>
            ) : null}

            {tab === "tag-review" ? (
              <div><div className="mb-5"><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">Two-step review</p><h2 className="mt-1 font-display text-2xl font-semibold">Story tag requests</h2><p className="mt-1 text-sm text-muted-foreground">A second group moderator reviews a suggestion. The story author decides whether the company tag changes.</p></div>{visibleCorrections.length ? <div className="divide-y divide-border">{visibleCorrections.map((correction) => { const isTargetModerator = correction.to_company_id === company.id && viewer.is_moderator && correction.status === "pending_target_moderator"; const isAuthorDecision = correction.author_id === user?.uid && correction.status === "pending_author"; return <article key={correction.id} className="py-5"><p className="flex flex-wrap items-center gap-1 text-sm font-semibold"><span>{String(correction.from_company_name)}</span>{correction.from_company_verified ? <CompanyVerifiedBadge /> : null}<span aria-hidden="true">→</span><span>{String(correction.to_company_name)}</span>{correction.to_company_verified ? <CompanyVerifiedBadge /> : null}</p><p className="mt-2 text-sm leading-6 text-muted-foreground">{String(correction.reason)}</p><p className="mt-2 text-xs text-muted-foreground">{String(correction.status).replaceAll("_", " ")}</p>{isTargetModerator || isAuthorDecision ? <div className="mt-3 flex gap-2"><Button size="sm" variant="outline" onClick={() => void run(() => decideCorrection({ data: { correction_id: String(correction.id), decision: "decline" } }))}>Decline</Button><Button size="sm" onClick={() => void run(() => decideCorrection({ data: { correction_id: String(correction.id), decision: "approve" } }))}>{isAuthorDecision ? "Accept new company tag" : "Send to author"}</Button></div> : null}</article>; })}</div> : <EmptyState icon={Flag} title="No open tag requests" description="If a story is tagged to the wrong company, moderators can suggest a correction here." />}</div>
            ) : null}
            {error && tab !== "discussion" ? <p role="alert" className="mt-4 text-sm text-danger">{error}</p> : null}
          </section>

          <aside className="space-y-7 lg:sticky lg:top-6 lg:self-start xl:space-y-3">
            <section className="border-y border-border py-5 lg:border-t-0 lg:pt-0 xl:home-surface xl:rounded-[0.3rem] xl:border xl:p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">About this community</p>
              <p className="mt-3 text-sm leading-6 text-muted-foreground xl:mt-2 xl:text-xs xl:leading-5">A place for people connected to {company.name} to share experiences, ask questions, and compare notes.</p>
              <div className="mt-4 flex items-center gap-3 text-sm xl:mt-3 xl:gap-2 xl:text-xs"><Users className="size-4 text-primary" />{groupView.member_count} members</div>
              <Link to="/companies/$slug" params={{ slug }} className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-primary hover:underline xl:mt-3 xl:min-h-8 xl:text-xs">View company profile <ChevronRight className="size-4" /></Link>
            </section>
            <section className="xl:home-surface xl:rounded-[0.3rem] xl:border xl:border-border xl:p-3">
              <div className="flex items-center justify-between"><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Group rules</p><button type="button" onClick={() => setTab("rules")} className="text-xs text-primary hover:underline">View all</button></div>
              <ol className="mt-3 space-y-3 xl:mt-2 xl:space-y-2">{groupView.group.rules.slice(0, 3).map((rule, index) => <li key={rule} className="flex gap-3 text-xs leading-5 text-muted-foreground"><span className="font-semibold text-primary">0{index + 1}</span><span>{rule}</span></li>)}</ol>
            </section>
            {viewer.is_member && !viewer.is_moderator && applicationStatus !== "pending" && applicationStatus !== "approved" ? (
              <section className="border-t border-border pt-5 xl:rounded-[0.3rem] xl:border xl:p-3"><p className="text-sm font-semibold xl:text-xs">Apply to represent this company</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Group moderators represent the company. A verified company representative reviews applications and appoints moderators. Your application can wait until the company claims and verifies its page.</p>{viewer.moderator_verification_status === "approved" ? <><Textarea value={applicationNote} onChange={(event) => setApplicationNote(event.target.value)} maxLength={1000} placeholder="Why are you suited to represent this company in the group?" className="mt-3 min-h-20 text-xs" /><Button disabled={busy} onClick={() => void run(() => applyModerator({ data: { company_id: company.id, note: applicationNote } }), "Moderator application submitted")} variant="outline" className="mt-3 w-full rounded-full xl:rounded-[0.3rem]">Apply to moderate</Button></> : <Button asChild variant="outline" className="mt-3 w-full rounded-full xl:rounded-[0.3rem]"><Link to="/moderator-verification">Verify identity to apply <ArrowRight className="size-4" /></Link></Button>}</section>
            ) : applicationStatus === "pending" ? <p className="border-t border-border pt-4 text-xs leading-5 text-muted-foreground">You’re in the moderator candidate forum. Your application is under review.</p> : null}
            {viewer.is_moderator ? <Button asChild variant="outline" className="w-full rounded-full"><Link to="/moderator-forum"><Sparkles className="size-4" />Moderator forum</Link></Button> : null}
            <p className="flex items-start gap-2 text-[11px] leading-5 text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />Group moderators can hide a tagged story from this group only. It remains unchanged in the main feed, with every action recorded.</p>
          </aside>
        </div>

        {groupView.moderator_candidates.length && viewer.is_member ? (
          <section className="mt-10 border-t border-border pt-6 xl:mt-6 xl:pt-4"><div className="flex items-center gap-2"><Users className="size-4 text-primary" /><h2 className="text-sm font-semibold">Vouch for a moderator</h2></div><p className="mt-1 text-xs text-muted-foreground">The community’s endorsements are one factor in moderator selection.</p><div className="mt-3 flex gap-3 overflow-x-auto pb-2">{groupView.moderator_candidates.map((candidate) => <div key={candidate.user_id} className="min-w-64 border border-border p-4 xl:min-w-52 xl:rounded-[0.3rem] xl:p-3"><p className="text-sm font-medium xl:text-xs">@{candidate.username}</p><p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{candidate.note || "Member candidate"}</p><div className="mt-3 flex items-center justify-between"><span className="text-xs text-muted-foreground">{candidate.endorsements} vouches</span><Button size="sm" variant={candidate.endorsed_by_viewer ? "outline" : "default"} disabled={candidate.endorsed_by_viewer || busy} onClick={() => void run(() => endorseModerator({ data: { company_id: company.id, candidate_id: candidate.user_id } }), "Your vouch was recorded")}>{candidate.endorsed_by_viewer ? "Vouched" : "Vouch"}</Button></div></div>)}</div></section>
        ) : null}
      </div>
    </main>
  );
}

function EmptyState({ icon: Icon, title, description }: { icon: typeof FileText; title: string; description: string }) {
  return <div className="border-y border-dashed border-border px-5 py-12 text-center sm:py-16 xl:py-6"><Icon className="mx-auto size-8 text-muted-foreground/70 xl:size-6" /><h3 className="mt-4 text-base font-semibold xl:mt-2 xl:text-xs">{title}</h3><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground xl:mt-1 xl:text-xs xl:leading-5">{description}</p></div>;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Recently" : new Intl.DateTimeFormat("en-KE", { dateStyle: "medium" }).format(date);
}

