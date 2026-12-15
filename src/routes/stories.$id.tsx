import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { ArrowBigUp, ArrowRight, Building2, Clock3, MapPin, Sparkles, Users } from "lucide-react";
import { notify as toast } from "@/lib/notifications-store";
import { getStory, listStoryPage } from "@/lib/public.functions";
import { cn, formatCount } from "@/lib/utils";
import { castVote, getMyEngagement } from "@/lib/actions.functions";
import {
  FeedPostMenu,
  formatDate,
  reasonTone,
  type PublicStory,
} from "@/components/site/story-card";
import { CommentThread } from "@/components/site/comment-thread";
import { MembershipBadge } from "@/components/site/membership-badge";
import { ReportDialog } from "@/components/site/report-dialog";
import { useAuth } from "@/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StorySocial } from "@/components/site/story-social";
import { StoryLocationDialog } from "@/components/site/story-location-dialog";
import { CompanyVerifiedBadge } from "@/components/site/company-verified-badge";
import { ProfileAvatar } from "@/components/site/profile-photo";
import { MentionText } from "@/components/site/mention-textarea";

const storyQuery = (id: string) =>
  queryOptions({
    queryKey: ["story", id],
    queryFn: () => getStory({ data: { id } }),
    staleTime: 30_000,
  });

export const Route = createFileRoute("/stories/$id")({
  validateSearch: (search: Record<string, unknown>): { comment?: string } =>
    typeof search["comment"] === "string" ? { comment: search["comment"] } : {},
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(storyQuery(params.id));
    if (!data) throw notFound();
    return {
      title: data.story.post_type === "announcement" ? "Candid" : data.story.title,
      company: data.story.post_type === "announcement" ? "Community" : data.story.company_name,
      body: data.story.body,
    };
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {
        meta: [{ title: "Story unavailable | Candid" }, { name: "robots", content: "noindex" }],
      };
    }
    const title = `${loaderData.title} — ${loaderData.company} | Candid`;
    const description = (loaderData.body ?? "").slice(0, 150);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
      ],
    };
  },
  component: StoryPage,
});

function StoryPage() {
  const { id } = Route.useParams();
  const { comment: focusCommentId } = Route.useSearch();
  const { data } = useSuspenseQuery(storyQuery(id));
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const vote = useServerFn(castVote);
  const engagementFn = useServerFn(getMyEngagement);
  const [reportOpen, setReportOpen] = useState(false);
  const [locallyReported, setLocallyReported] = useState(false);
  const [isCompact, setIsCompact] = useState(false);
  const [voteOverride, setVoteOverride] = useState<{ up: boolean | null; metoo: boolean | null }>({
    up: null,
    metoo: null,
  });

  useEffect(() => {
    const handleScroll = () => setIsCompact(window.scrollY > 180);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const isAnnouncement = data?.story.post_type === "announcement";
  const engagement = useQuery({
    queryKey: ["engagement", id, user?.uid ?? "anon"],
    queryFn: () => engagementFn({ data: { story_id: id } }),
    enabled: Boolean(user) && !isAnnouncement,
  });

  const voteMutation = useMutation({
    mutationFn: (kind: "up" | "metoo") => vote({ data: { story_id: id, kind } }),
    onMutate: (kind) => {
      setVoteOverride((current) => {
        const base = engagement.data?.votedKinds.includes(kind) ?? false;
        const voted = current[kind] ?? base;
        return { ...current, [kind]: !voted };
      });
    },
    onSuccess: (result, kind) => {
      setVoteOverride((current) => ({ ...current, [kind]: result.voted }));
      void queryClient.invalidateQueries({ queryKey: ["story", id] });
      void engagement.refetch();
    },
    onError: (error: Error, kind) => {
      setVoteOverride((current) => ({ ...current, [kind]: null }));
      toast.error(error.message);
    },
  });

  if (!data) return null;
  const { story, comments, commentTotal, commentsHasMore, commentsCursor } = data;
  const isReported = locallyReported || (engagement.data?.reportedTargetIds ?? []).includes(id);
  const votedKinds = engagement.data?.votedKinds ?? [];
  const voted = {
    up: voteOverride.up ?? votedKinds.includes("up"),
    metoo: voteOverride.metoo ?? votedKinds.includes("metoo"),
  };

  return (
    <div className="mx-auto grid w-full max-w-[1600px] grid-cols-1 gap-8 px-0 xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-10 xl:px-8 2xl:px-10">
    <article id="story-top" className="min-w-0 w-full pb-8 max-md:ml-[calc(50%-50vw)] max-md:w-screen">
      <div
        className={cn(
          "sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur-md transition-all duration-300",
          isCompact ? "px-4 pb-2 pt-3 sm:px-6" : "px-4 pb-5 pt-5 sm:px-6",
        )}
      >
        {isAnnouncement ? (
          <header className="flex items-center gap-3">
            <ProfileAvatar
              initials="C"
              photoUrl={story.author_photo_url}
              className={cn("size-12 shrink-0 transition-all", isCompact && "size-10")}
            />
            <div>
              <h1 className="sr-only">Candid</h1>
              <p className="font-semibold">Candid</p>
              <p className="text-xs text-muted-foreground">
                Candid · {formatDate(story.created_at)}
              </p>
            </div>
          </header>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {story.company_slug ? (
                <Link
                  to="/companies/$slug"
                  params={{ slug: story.company_slug }}
                  className="font-semibold text-foreground hover:text-primary"
                >
                  {story.company_name}
                  {story.company_verified ? <CompanyVerifiedBadge /> : null}
                </Link>
              ) : null}
              <span>· {story.industry}</span>
              <StoryLocationDialog
                storyId={id}
                county={story.county}
                area={story.area ?? null}
                initialCoordinates={
                  typeof story.workplace_lat === "number" && typeof story.workplace_lng === "number"
                    ? { lat: story.workplace_lat, lng: story.workplace_lng }
                    : null
                }
                authorId={story.author_id ?? null}
              />
              <span>· {story.tenure}</span>
              <span>· {story.role_level}</span>
            </div>
            <h1
              className={cn(
                "mt-3 break-words font-semibold leading-tight transition-all duration-300 [overflow-wrap:anywhere]",
                isCompact ? "text-2xl" : "text-3xl md:text-4xl",
              )}
            >
              {story.title}
            </h1>
            <p
              className={cn(
                "mt-2 text-xs text-muted-foreground transition-all duration-300",
                isCompact && "mt-1.5",
              )}
            >
              {story.author_username ? (
                <>
                  <Link
                    to="/u/$username"
                    params={{ username: story.author_username }}
                    className="hover:text-primary"
                  >
                    @{story.author_username}
                  </Link>
                  <MembershipBadge
                    tier={story.author_membership_tier}
                    official={
                      story.author_is_official ?? (story.author_username?.toLowerCase() === "candid")
                    }
                  />
                </>
              ) : (
                story.is_anonymous ? "Anonymous member" : "Candid member"
              )}{" "}
              · {formatDate(story.created_at)}
            </p>
          </>
        )}
      </div>

      <div className="px-4 py-5 sm:px-6">
        <div className="w-full space-y-6">
          {!isAnnouncement ? (
            <div className="flex flex-wrap gap-1.5">
              {(story.reasons ?? []).map((reason) => (
                <Badge
                  key={reason}
                  variant="outline"
                  className={
                    reasonTone(reason) === "verified"
                      ? "border-verified/40 text-verified"
                      : "border-danger/40 text-danger"
                  }
                >
                  {reason}
                </Badge>
              ))}
            </div>
          ) : null}

          <div
            className={
              isAnnouncement
                ? "whitespace-pre-line break-words text-base leading-relaxed [overflow-wrap:anywhere]"
                : "whitespace-pre-line break-words py-1 leading-relaxed [overflow-wrap:anywhere]"
            }
          >
            <MentionText text={story.body ?? ""} />
          </div>

          {isAnnouncement && story.media?.length ? (
            <div
              className={`-mx-4 grid w-[calc(100%+2rem)] gap-px overflow-hidden bg-border sm:-mx-6 sm:w-[calc(100%+3rem)] ${story.media.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}
            >
              {story.media.map((media, index) => (
                <div key={`${media.url}-${index}`} className="min-w-0 overflow-hidden bg-background">
                  {media.resource_type === "video" ? (
                    <video
                      src={media.url}
                      controls
                      playsInline
                      className="max-h-[75vh] min-h-40 w-full object-contain"
                    />
                  ) : (
                    <img
                      src={media.url}
                      alt={`Candid attachment ${index + 1}`}
                      className={`block w-full ${story.media!.length > 1 ? "aspect-square object-cover" : "max-h-[75vh] min-h-40 object-contain"}`}
                    />
                  )}
                </div>
              ))}
            </div>
          ) : null}

          <div className="relative flex flex-wrap items-center gap-2">
            {!isAnnouncement ? (
              <DetailAction
                icon={<ArrowBigUp className="size-4" />}
                label={`Upvote ${formatCount(story.upvotes ?? 0)}`}
                active={voted.up}
                disabled={!user}
                onClick={() => voteMutation.mutate("up")}
              />
            ) : null}
            {!isAnnouncement ? (
              <DetailAction
                icon={<Users className="size-4" />}
                label={`This happened to me too ${formatCount(story.metoo ?? 0)}`}
                active={voted.metoo}
                disabled={!user}
                onClick={() => voteMutation.mutate("metoo")}
              />
            ) : null}
            <StorySocial
              storyId={id}
              likes={story.likes ?? 0}
              followers={story.follower_count ?? 0}
              variant={isAnnouncement ? "announcement" : "story"}
            />
            <span className="ml-auto">
              <FeedPostMenu
                story={story as PublicStory}
                userId={user?.uid ?? null}
                onReport={() => setReportOpen(true)}
                reported={isReported}
              />
            </span>
          </div>

          {!user && !isAnnouncement ? (
            <p className="rounded-2xl border border-border p-4 text-sm text-muted-foreground">
              <Link to="/auth" className="font-medium text-primary">
                Sign in
              </Link>{" "}
              to upvote, add “me too” or comment.
            </p>
          ) : null}

          <div id="story-comments" className="scroll-mt-24">
            <CommentThread
              storyId={id}
              comments={comments}
              total={commentTotal}
              commentsHasMore={commentsHasMore}
              commentsCursor={commentsCursor}
              focusCommentId={focusCommentId}
              fullWidth
            />
          </div>
        </div>
      </div>

      {!isAnnouncement ? (
        <ReportDialog
          open={reportOpen}
          onOpenChange={setReportOpen}
          targetType="story"
          targetId={id}
          onReported={() => {
            setLocallyReported(true);
            void engagement.refetch();
          }}
        />
      ) : null}
    </article>
    <RelatedStorySidebar story={story as PublicStory} currentId={id} />
    </div>
  );
}

function RelatedStorySidebar({ story, currentId }: { story: PublicStory; currentId: string }) {
  const fetchStories = useServerFn(listStoryPage);
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1280px)");
    const update = () => setIsDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const relatedQuery = useQuery({
    queryKey: ["related-stories", currentId, story.company_slug, story.industry, story.county],
    queryFn: () =>
      fetchStories({
        data: {
          limit: 12,
          cursor: null,
          industry: story.industry ?? null,
          county: story.county ?? null,
          area: null,
        },
      }),
    staleTime: 60_000,
    enabled: isDesktop,
  });
  const relatedStories = (relatedQuery.data?.stories ?? [])
    .filter((item) => item.id && item.id !== currentId && item.post_type !== "announcement")
    .sort((a, b) => {
      const relevance = (item: PublicStory) =>
        Number(Boolean(story.company_id && item.company_id === story.company_id)) * 4 +
        Number(Boolean(story.company_slug && item.company_slug === story.company_slug)) * 3 +
        Number(Boolean(story.area && item.area === story.area)) * 2 +
        (item.reasons ?? []).filter((reason) => (story.reasons ?? []).includes(reason)).length;
      return relevance(b) - relevance(a);
    })
    .slice(0, 5);

  return (
    <aside className="hidden min-w-0 space-y-5 pb-8 xl:sticky xl:top-24 xl:block xl:self-start">
      {story.company_name ? (
        <section className="overflow-hidden rounded-2xl border border-border/80 bg-card/70 shadow-[0_24px_70px_-48px_rgba(199,255,0,.22)]">
          <div className="h-1 bg-gradient-to-r from-primary via-primary/35 to-transparent" />
          <div className="p-5">
            <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-primary">Employer context</p>
            <div className="mt-4 flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                <Building2 className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                {story.company_slug ? (
                  <Link
                    to="/companies/$slug"
                    params={{ slug: story.company_slug }}
                    className="inline-flex max-w-full items-center gap-1.5 font-display text-lg font-semibold leading-tight hover:text-primary"
                  >
                    <span className="truncate">{story.company_name}</span>
                    {story.company_verified ? <CompanyVerifiedBadge /> : null}
                  </Link>
                ) : (
                  <p className="truncate font-display text-lg font-semibold">{story.company_name}</p>
                )}
                <p className="mt-1 text-xs text-muted-foreground">{story.industry || "Workplace story"}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground">
              {story.county ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-2.5 py-1.5">
                  <MapPin className="size-3.5" /> {story.area ? `${story.area}, ` : ""}{story.county}
                </span>
              ) : null}
              {story.role_level ? <span className="rounded-full border border-border bg-background/70 px-2.5 py-1.5">{story.role_level}</span> : null}
            </div>
            {story.company_slug ? (
              <Link
                to="/companies/$slug"
                params={{ slug: story.company_slug }}
                className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-primary transition-colors hover:text-foreground"
              >
                Explore company <ArrowRight className="size-4" />
              </Link>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card/55">
        <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-primary">Keep exploring</p>
            <h2 className="mt-1 font-display text-lg font-semibold">Related stories</h2>
          </div>
          <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary"><Sparkles className="size-4" /></span>
        </div>
        <div className="divide-y divide-border/60">
          {relatedQuery.isPending ? (
            <div className="space-y-3 p-5" aria-label="Loading related stories">
              {[0, 1, 2].map((item) => <div key={item} className="h-14 animate-pulse rounded-lg bg-secondary/70" />)}
            </div>
          ) : relatedStories.length ? relatedStories.map((item) => (
            <Link
              key={item.id!}
              to="/stories/$id"
              params={{ id: item.id! }}
              className="group block px-5 py-4 transition-colors hover:bg-primary/[.045]"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="line-clamp-2 font-medium leading-snug group-hover:text-primary">{item.title || `Working at ${item.company_name || "this employer"}`}</p>
                <ArrowRight className="mt-0.5 size-4 shrink-0 -translate-x-1 text-muted-foreground opacity-0 transition-all group-hover:translate-x-0 group-hover:text-primary group-hover:opacity-100" />
              </div>
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <span className="truncate">{item.company_name || item.industry || "Candid story"}</span>
                {item.company_verified ? <CompanyVerifiedBadge /> : null}
                <span aria-hidden="true">·</span>
                <Clock3 className="size-3" />
                <span>{formatDate(item.created_at)}</span>
              </p>
              {item.reasons?.length ? <p className="mt-2 line-clamp-1 text-xs text-primary/80">{item.reasons.slice(0, 2).join(" · ")}</p> : null}
            </Link>
          )) : (
            <div className="px-5 py-6">
              <p className="text-sm font-medium">You’re all caught up.</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">More stories from this industry and area will appear here.</p>
            </div>
          )}
        </div>
      </section>
    </aside>
  );
}

function DetailAction({
  icon,
  label,
  active = false,
  disabled = false,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex h-10 items-center gap-1.5 rounded-lg px-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground active:scale-95 disabled:opacity-50",
        active && "[&_svg]:fill-primary/25 [&_svg]:text-primary",
      )}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
