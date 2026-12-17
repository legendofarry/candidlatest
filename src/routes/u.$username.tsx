import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion } from "motion/react";
import {
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  BookOpen,
  Camera,
  CalendarDays,
  Ellipsis,
  Heart,
  Link2,
  LockKeyhole,
  MapPin,
  MessageSquare,
  PenLine,
  Pin,
  Share2,
  UserRound,
  UserPlus,
  UserCheck,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  getPublicProfile,
  getPublicProfileStories,
  startConversation,
  toggleBlockAccount,
  updateMyProfileBio,
} from "@/lib/messaging.functions";
import { followAccount } from "@/lib/social.functions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { notify } from "@/lib/notifications-store";
import { useAuth } from "@/hooks/useAuth";
import { cn, formatCount } from "@/lib/utils";
import {
  DEFAULT_PROFILE_COVER_URL,
  ProfileAvatar,
  coverDeliveryUrl,
} from "@/components/site/profile-photo";
import { MembershipBadge } from "@/components/site/membership-badge";
import { CompanyVerifiedBadge } from "@/components/site/company-verified-badge";
import { MentionText } from "@/components/site/mention-textarea";
import { ProfileCommunity } from "@/components/site/profile-community";
import { ProfileStoryComments } from "@/components/site/profile-story-comments";
import { ManageProfileStoriesSheet } from "@/components/site/manage-profile-stories-sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";

type ProfileStory = {
  id: string;
  title: string;
  body: string;
  company_name: string | null;
  company_verified: boolean;
  county: string | null;
  area: string | null;
  created_at: string;
  comment_count: number;
  likes: number;
  post_type: "workplace_story" | "announcement";
  media: { url: string; resource_type: "image" | "video" }[];
  is_pinned?: boolean;
};

export const Route = createFileRoute("/u/$username")({
  head: ({ params }) => {
    const title = `@${params.username} on Candid`;
    const description = `See @${params.username}'s Candid profile — badge status, followers and a private message option.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "profile" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: PublicProfilePage,
});

function PublicProfilePage() {
  const { username } = Route.useParams();
  const { user, loading: authLoading } = useAuth();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [bioEditorOpen, setBioEditorOpen] = useState(false);
  const [manageStoriesOpen, setManageStoriesOpen] = useState(false);
  const [bioDraft, setBioDraft] = useState("");
  const [savingBio, setSavingBio] = useState(false);
  const [activeTab, setActiveTab] = useState<"All" | "Stories" | "About">("All");
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [signUpPromptOpen, setSignUpPromptOpen] = useState(false);
  const [commentStory, setCommentStory] = useState<ProfileStory | null>(null);
  const [openProfileImage, setOpenProfileImage] = useState<{
    url: string;
    alt: string;
  } | null>(null);

  const fetchProfile = useServerFn(getPublicProfile);
  const fetchProfileStories = useServerFn(getPublicProfileStories);
  const follow = useServerFn(followAccount);
  const block = useServerFn(toggleBlockAccount);
  const openChat = useServerFn(startConversation);
  const saveBio = useServerFn(updateMyProfileBio);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["public-profile", username, user?.uid ?? null],
    queryFn: () => fetchProfile({ data: { username } }),
    enabled: !authLoading,
    staleTime: 30_000,
  });
  const [profileStories, setProfileStories] = useState<ProfileStory[]>([]);
  const [profileStoriesCursor, setProfileStoriesCursor] = useState<{
    createdAt: string;
    id: string;
  } | null>(null);
  const [hasMoreProfileStories, setHasMoreProfileStories] = useState(false);
  const [loadingProfileStories, setLoadingProfileStories] = useState(false);

  useEffect(() => {
    if (!data) return;
    setProfileStories(data.stories as ProfileStory[]);
    setProfileStoriesCursor(data.storiesCursor);
    setHasMoreProfileStories(data.storiesHasMore);
  }, [data]);

  useEffect(() => {
    if (authLoading || user || !data || typeof window === "undefined") return;
    if (!window.matchMedia("(max-width: 767px)").matches) return;
    const key = `candid-profile-signup-prompt:${username}`;
    if (window.sessionStorage.getItem(key)) return;
    window.sessionStorage.setItem(key, "shown");
    setSignUpPromptOpen(true);
  }, [authLoading, data, user, username]);

  if (authLoading || isLoading) {
    return (
      <div className="grid min-h-[calc(100dvh-6rem)] w-full overflow-hidden border-y border-border bg-background xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,.8fr)]">
        <div className="flex flex-col justify-between border-b border-border p-6 sm:p-10 xl:border-b-0 xl:border-r xl:p-14">
          <div className="h-10 w-48 animate-pulse rounded-full bg-secondary/70" />
          <div className="max-w-2xl space-y-5 py-16">
            <div className="h-4 w-36 animate-pulse rounded bg-secondary/70" />
            <div className="h-16 w-4/5 animate-pulse rounded-xl bg-secondary/70" />
            <div className="h-5 w-2/3 animate-pulse rounded bg-secondary/60" />
            <div className="h-12 w-52 animate-pulse rounded-xl bg-secondary/70" />
          </div>
          <div className="h-4 w-56 animate-pulse rounded bg-secondary/50" />
        </div>
        <div className="flex flex-col justify-center gap-5 p-6 sm:p-10 xl:p-12">
          <div className="flex items-center gap-4">
            <div className="size-16 animate-pulse rounded-full bg-secondary/70" />
            <div className="flex-1 space-y-2">
              <div className="h-5 w-40 animate-pulse rounded bg-secondary/70" />
              <div className="h-4 w-28 animate-pulse rounded bg-secondary/50" />
            </div>
          </div>
          <div className="h-32 animate-pulse rounded-2xl bg-secondary/50" />
          <div className="h-32 animate-pulse rounded-2xl bg-secondary/40" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <EmptyState
        title="We couldn’t load this profile"
        body="Please try again in a moment. Your profile data is still safe."
        action={
          <Button
            className="h-12 rounded-xl px-6"
            onClick={() =>
              void queryClient.invalidateQueries({ queryKey: ["public-profile", username] })
            }
          >
            Try again
          </Button>
        }
      />
    );
  }

  if (!data) {
    return (
      <EmptyState
        title="Profile not found"
        body={`We could not find anyone using @${username}.`}
        notFound
        action={
          <Button className="h-12 rounded-xl px-6" onClick={() => navigate({ to: "/" })}>
            Back to feed
          </Button>
        }
      />
    );
  }

  const profile = data;
  const pinnedStories = (profile.pinnedStories ?? []) as ProfileStory[];
  const pinnedStoryIds = new Set<string>(profile.pinnedStoryIds ?? []);
  const visibleProfileStories = profileStories.filter((story) => !pinnedStoryIds.has(story.id));

  async function loadMoreProfileStories() {
    if (!profileStoriesCursor || loadingProfileStories) return;
    setLoadingProfileStories(true);
    try {
      const page = await fetchProfileStories({
        data: { username: profile.username, cursor: profileStoriesCursor },
      });
      setProfileStories((current) => {
        const known = new Set(current.map((story) => story.id));
        return [
          ...current,
          ...(page.stories as ProfileStory[]).filter((story) => !known.has(story.id)),
        ];
      });
      setProfileStoriesCursor(page.nextCursor);
      setHasMoreProfileStories(page.hasMore);
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Could not load more stories.");
    } finally {
      setLoadingProfileStories(false);
    }
  }

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["public-profile", username] }),
        queryClient.invalidateQueries({
          queryKey: ["account-relationship", user?.uid, profile.id],
        }),
      ]);
    } catch (error) {
      // Blocking is persisted before historical-interaction cleanup. Refresh even
      // after a cleanup error so an already-active block hides this profile at once.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["public-profile", username] }),
        queryClient.invalidateQueries({
          queryKey: ["account-relationship", user?.uid, profile.id],
        }),
      ]);
      notify.error(error instanceof Error ? error.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function shareProfile() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: `@${profile.username} on Candid`, url });
      else {
        await navigator.clipboard.writeText(url);
        notify.success("Profile link copied.");
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      notify.error("Could not share this profile link.");
    }
  }

  function openBioEditor() {
    setBioDraft(profile.bio ?? "");
    setBioEditorOpen(true);
  }

  async function submitBio() {
    setSavingBio(true);
    try {
      await saveBio({ data: { bio: bioDraft } });
      await queryClient.invalidateQueries({ queryKey: ["public-profile", username] });
      setBioEditorOpen(false);
      notify.success("Your About section was updated.");
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Could not update your About section.");
    } finally {
      setSavingBio(false);
    }
  }

  const socialLinks = profile.socials
    ? (Object.entries(profile.socials) as [string, string | null][])
        .map(([key, value]) => [key, profileLink(key, value)] as const)
        .filter((entry): entry is readonly [string, string] => Boolean(entry[1]))
    : [];
  const tabs = ["Stories", "About"] as const;
  const bioEditorForm = (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submitBio();
      }}
      className="space-y-4"
    >
      <label htmlFor="profile-bio" className="block text-sm font-medium">
        Bio
      </label>
      <Textarea
        id="profile-bio"
        value={bioDraft}
        onChange={(event) => setBioDraft(event.target.value)}
        maxLength={500}
        rows={5}
        placeholder="Write a little about yourself"
        className="resize-y"
      />
      <p className="-mt-3 text-right text-xs text-muted-foreground">{bioDraft.length}/500</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 w-full sm:w-auto"
          onClick={() => setBioEditorOpen(false)}
          disabled={savingBio}
        >
          Cancel
        </Button>
        <Button type="submit" className="min-h-11 w-full sm:w-auto" disabled={savingBio}>
          {savingBio ? "Saving…" : "Save bio"}
        </Button>
      </div>
    </form>
  );

  return (
    <div className="mx-auto w-full overflow-x-clip bg-background text-foreground xl:max-w-[1400px] xl:px-5 xl:pt-4 2xl:max-w-[1480px] 2xl:px-7">
      <motion.section
        id="profile-header"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="bg-card xl:overflow-hidden xl:rounded-[24px] xl:border xl:border-border/80 xl:shadow-[0_24px_80px_-56px_rgba(0,0,0,.9)]"
      >
        <div className="relative h-[170px] overflow-hidden bg-secondary sm:h-[280px] md:h-[360px] xl:h-[230px] 2xl:h-[260px]">
          <button
            type="button"
            onClick={() =>
              setOpenProfileImage({
                url: profile.cover_url || DEFAULT_PROFILE_COVER_URL,
                alt: `@${profile.username}'s cover photo`,
              })
            }
            className="absolute inset-0 z-0 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="View cover photo full screen"
          >
            <img
              src={coverDeliveryUrl(profile.cover_url || DEFAULT_PROFILE_COVER_URL)}
              alt=""
              className="size-full object-cover"
            />
          </button>
          <div className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-b from-black/35 via-transparent to-black/15" />
          <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-end p-3 text-white sm:p-5">
            <div className="flex items-center gap-2">
              <div className="relative">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="More profile options"
                  aria-expanded={profileMenuOpen}
                  className="rounded-full bg-black/30 text-white hover:bg-black/50 hover:text-white"
                  onClick={() => setProfileMenuOpen((open) => !open)}
                >
                  <Ellipsis className="size-5" />
                </Button>
                {profileMenuOpen ? (
                  <div className="absolute right-0 top-12 z-20 min-w-44 rounded-xl border border-border bg-card p-1.5 text-foreground shadow-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        void shareProfile();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-secondary"
                    >
                      <Share2 className="size-4" /> Share profile
                    </button>
                    {profile.isSelf ? (
                      <Link
                        to="/profile"
                        className="block rounded-lg px-3 py-2 text-sm hover:bg-secondary"
                      >
                        Edit profile
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setProfileMenuOpen(false);
                          void run(() => block({ data: { user_id: profile.id } }));
                        }}
                        className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-secondary disabled:opacity-50"
                      >
                        {profile.isBlocked ? "Unblock account" : "Block account"}
                      </button>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
          {profile.isSelf ? (
            <Button
              variant="secondary"
              size="sm"
              className="absolute bottom-3 right-3 z-10 rounded-lg bg-card text-foreground shadow-sm hover:bg-card/90"
              onClick={() => navigate({ to: "/profile" })}
            >
              <Camera className="size-4" /> Edit cover photo
            </Button>
          ) : null}
        </div>

        <div className="relative rounded-t-[24px] bg-card px-4 pb-3 sm:px-7 sm:pb-4 md:px-10 xl:rounded-none xl:px-8 xl:pb-4 2xl:px-10">
          <div className="flex flex-col gap-3 border-b border-border pb-3 sm:flex-row sm:items-end sm:justify-between sm:pb-4 xl:gap-5 xl:pb-4">
            <div className="flex min-w-0 items-end gap-3 sm:gap-5">
              <button
                type="button"
                onClick={() => {
                  if (profile.photo_url) {
                    setOpenProfileImage({
                      url: profile.photo_url,
                      alt: `@${profile.username}'s profile photo`,
                    });
                  }
                }}
                disabled={!profile.photo_url}
                aria-label={
                  profile.photo_url
                    ? "View profile photo full screen"
                    : "Profile photo not available"
                }
                className="-mt-9 shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-default sm:-mt-12"
              >
                <ProfileAvatar
                  photoUrl={profile.photo_url}
                  initials={profile.username.slice(0, 2)}
                  className="size-20 border-4 border-card bg-card text-2xl uppercase shadow sm:size-36 sm:text-3xl xl:size-28 xl:text-2xl"
                />
              </button>
              <div className="min-w-0 pb-1">
                <h1 className="flex flex-wrap items-center gap-1.5 text-xl font-bold tracking-tight sm:text-3xl xl:text-[2rem]">
                  @{profile.username}
                  {profile.verified ? <BadgeCheck className="size-5 text-sky-500" /> : null}
                  {!profile.verified ? (
                    <MembershipBadge
                      tier={profile.membership_tier as "basic" | "premium" | "gold" | null}
                      official={profile.official}
                    />
                  ) : null}
                </h1>
                <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                  {formatCount(profile.followers)} followers · {formatCount(profile.following)}{" "}
                  following
                  {profile.can_view_contributions
                    ? ` · ${formatCount(profile.contributions.stories)} stories`
                    : " · Private profile"}
                </p>
                {profile.official ? (
                  <p className="text-xs font-medium text-primary">Official Candid account</p>
                ) : null}
              </div>
            </div>
            {!profile.isSelf ? (
              <div className="flex gap-2 sm:pb-1 xl:gap-2.5">
                <Button
                  disabled={busy || profile.isBlocked}
                  className={cn(
                    "h-10 flex-1 rounded-xl sm:flex-none xl:px-5",
                    profile.isFollowing && "bg-secondary text-foreground hover:bg-secondary/80",
                  )}
                  onClick={() => {
                    if (!user) {
                      void navigate({ to: "/auth" });
                      return;
                    }
                    void run(() => follow({ data: { user_id: profile.id } }));
                  }}
                >
                  {profile.isFollowing ? (
                    <UserCheck className="size-4" />
                  ) : (
                    <UserPlus className="size-4" />
                  )}
                  {profile.isFollowing
                    ? "Unfollow"
                    : profile.followStatus === "pending"
                      ? "Cancel request"
                      : profile.followsYou
                        ? "Follow back"
                        : user
                          ? "Follow"
                          : "Sign in to follow"}
                </Button>
                <Button
                  variant="secondary"
                  className="h-10 flex-1 rounded-xl sm:flex-none xl:px-5"
                  disabled={
                    busy || profile.isBlocked || Boolean(user && !profile.messaging.allowed)
                  }
                  onClick={() =>
                    void (async () => {
                      if (!user) {
                        void navigate({ to: "/auth" });
                        return;
                      }
                      setBusy(true);
                      try {
                        const result = await openChat({ data: { user_id: profile.id } });
                        navigate({ to: "/messages/$id", params: { id: result.conversation_id } });
                      } catch (error) {
                        notify.error(
                          error instanceof Error ? error.message : "Cannot message this account",
                        );
                      } finally {
                        setBusy(false);
                      }
                    })()
                  }
                >
                  <MessageSquare className="size-4" /> {user ? "Message" : "Sign in to message"}
                </Button>
              </div>
            ) : null}
          </div>

          {profile.role_label || (profile.followsYou && !profile.isSelf) ? (
            <div className="border-b border-border py-2 text-left sm:py-3">
              {profile.role_label ? <p className="font-medium">{profile.role_label}</p> : null}
              {profile.followsYou && !profile.isSelf ? (
                <p className="mt-1 text-xs text-muted-foreground">Follows you</p>
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-x-4 gap-y-2 pt-3 text-xs text-muted-foreground sm:text-sm">
            {profile.contributions.joined_at ? (
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-4" /> Joined{" "}
                {new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(
                  new Date(profile.contributions.joined_at),
                )}
              </span>
            ) : null}
          </div>
        </div>
      </motion.section>

      <nav
        aria-label="Profile sections"
        className="sticky top-16 z-40 flex gap-1 overflow-x-auto border-t border-border bg-background/95 px-1 backdrop-blur-md sm:px-6 xl:top-[70px] xl:mt-4 xl:rounded-2xl xl:border xl:px-3"
      >
        {tabs.map((tab) => (
          <button
            type="button"
            key={tab}
            aria-current={activeTab === tab ? "page" : undefined}
            onClick={() => setActiveTab(tab)}
            className={cn(
              "relative shrink-0 px-3 py-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary/60 sm:px-4 sm:py-4",
              activeTab === tab &&
                "text-primary after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-full after:bg-primary",
            )}
          >
            {tab}
          </button>
        ))}
      </nav>

      <div className="space-y-3 pb-3 sm:px-5 xl:grid xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start xl:gap-4 xl:space-y-0 2xl:grid-cols-[minmax(0,1fr)_350px]">
      {activeTab !== "Stories" ? (
        <div
          id="profile-about"
          className={cn(
            "space-y-2 bg-background py-2 sm:space-y-3 sm:py-3 xl:sticky xl:top-[132px]",
            activeTab === "About"
              ? "xl:col-span-2"
              : "xl:col-start-2 xl:row-start-1 xl:row-span-2",
          )}
        >
          <section className="border-y border-border/70 bg-card/80 px-4 py-3 sm:rounded-xl sm:border sm:px-5 sm:py-4 xl:rounded-2xl xl:border-border/80 xl:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold sm:text-xl">About @{profile.username}</h2>
              {profile.isSelf ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Edit your bio"
                  title="Edit your bio"
                  onClick={openBioEditor}
                >
                  <PenLine className="size-5" />
                </Button>
              ) : null}
            </div>
            <div className="space-y-3">
              {profile.bio ? (
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{profile.bio}</p>
              ) : null}
              {profile.role_label ? (
                <p className="flex items-center gap-3 text-sm">
                  <BriefcaseBusiness className="size-4 shrink-0 text-muted-foreground" />
                  <span>
                    <span className="block font-medium">{profile.role_label}</span>
                    <span className="text-xs text-muted-foreground">Workplace or role</span>
                  </span>
                </p>
              ) : null}
              {profile.county ? (
                <p className="flex items-center gap-3 text-sm">
                  <MapPin className="size-4 shrink-0 text-muted-foreground" />
                  <span>{profile.county}, Kenya</span>
                </p>
              ) : null}
              {socialLinks.map(([key, href]) => (
                <a
                  key={key}
                  href={href}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="flex items-center gap-3 text-sm text-primary"
                >
                  <Link2 className="size-4" />
                  <span className="capitalize">{key}</span>
                </a>
              ))}
              {!profile.bio &&
              !profile.role_label &&
              !profile.county &&
              socialLinks.length === 0 ? (
                <p className="text-sm text-muted-foreground">No public details have been shared.</p>
              ) : null}
            </div>
          </section>

          <section className="rounded-none border-y border-border/70 bg-card/50 px-4 py-3 sm:rounded-xl sm:border sm:px-5 sm:py-4 xl:rounded-2xl xl:border-border/80 xl:p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-primary">
                  Community
                </p>
                <h2 className="mt-1 font-display text-lg font-semibold">Connections</h2>
              </div>
              <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
                <UserPlus className="size-4" />
              </span>
            </div>
            <ProfileCommunity
              username={profile.username}
              followerCount={profile.followers}
              followingCount={profile.following}
            />
          </section>
        </div>
      ) : null}

      {activeTab !== "About" ? (
        !profile.can_view_contributions ? (
          <section className="border-y border-border bg-background px-5 py-10 text-center sm:rounded-2xl sm:border xl:col-start-1 xl:row-start-1 xl:rounded-2xl xl:bg-card xl:px-8">
            <LockKeyhole className="mx-auto size-7 text-primary" />
            <h2 className="mt-3 font-semibold">This profile is private</h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
              Only @{profile.username} can see this account’s stories and contributions.
            </p>
          </section>
        ) : profile.isSelf && pinnedStories.length ? (
          <section className="mx-4 mb-3 overflow-hidden rounded-2xl border border-primary/40 bg-primary/10 shadow-[0_8px_28px_-18px_hsl(var(--primary)/0.55)] sm:mx-0 xl:col-start-1 xl:row-start-1 xl:mb-0 xl:rounded-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-primary/20 bg-primary/10 px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2">
                <Pin className="size-4 text-primary" />
                <h2 className="font-semibold">Pinned stories</h2>
              </div>
              {profile.isSelf ? (
                <Link to="/my-contributions" className="text-xs font-medium text-primary">
                  Manage pins
                </Link>
              ) : null}
            </div>
            <div className="divide-y divide-primary/15">
              {pinnedStories.map((story) => (
                <article
                  key={story.id}
                  className="border-l-[3px] border-primary bg-primary/[0.035] px-4 py-3 sm:px-5"
                >
                  <p className="text-xs text-muted-foreground">
                    {story.post_type === "announcement"
                      ? "Candid"
                      : story.company_name || "Workplace story"}
                    {story.post_type !== "announcement" && story.company_verified ? (
                      <CompanyVerifiedBadge />
                    ) : null}
                    {story.county ? ` · ${story.county}${story.area ? `, ${story.area}` : ""}` : ""}
                  </p>
                  <Link
                    to="/stories/$id"
                    params={{ id: story.id }}
                    className="mt-1 block font-semibold hover:text-primary"
                  >
                    {story.post_type === "announcement" ? "Candid" : story.title}
                  </Link>
                  <p className="mt-1 line-clamp-2 whitespace-pre-line text-sm text-muted-foreground">
                    <MentionText text={story.body} />
                  </p>
                </article>
              ))}
            </div>
          </section>
        ) : null
      ) : null}

      {activeTab !== "About" ? (
        profile.can_view_contributions ? (
          <div className={cn("bg-background pb-3 sm:px-0 xl:col-start-1 xl:pb-0", profile.isSelf && pinnedStories.length ? "xl:row-start-2" : "xl:row-start-1")}>
            <section id="profile-stories" className="overflow-hidden border-y border-border/70 bg-card sm:rounded-xl sm:border xl:rounded-2xl xl:border-border/80">
              <div className="flex items-center justify-between px-4 py-3 sm:px-5 sm:py-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-primary">
                    Profile activity
                  </p>
                  <h2 className="mt-1 text-lg font-bold sm:text-xl">Stories</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {formatCount(profile.contributions.stories)} published
                  </p>
                </div>
              </div>
              {profile.isSelf ? (
                isMobile ? (
                  <button
                    type="button"
                    onClick={() => setManageStoriesOpen(true)}
                    className="mx-4 my-3 flex min-h-11 w-[calc(100%-2rem)] items-center justify-center gap-2 border-y border-border px-4 py-2.5 text-sm font-semibold sm:mx-5 sm:w-[calc(100%-2.5rem)]"
                  >
                    <BookOpen className="size-4" /> Manage stories
                  </button>
                ) : (
                  <Link
                    to="/my-contributions"
                    className="mx-4 my-3 flex items-center justify-center gap-2 rounded-lg bg-secondary px-4 py-2.5 text-sm font-semibold sm:mx-5"
                  >
                    <BookOpen className="size-4" /> Manage stories
                  </Link>
                )
              ) : null}
              {profile.isSelf && visibleProfileStories.length ? (
                <div className="divide-y divide-border">
                  {visibleProfileStories.map((story) => (
                    <article key={story.id} className="px-4 py-4 sm:px-5">
                      <div className="flex items-start gap-3">
                        <ProfileAvatar
                          photoUrl={profile.photo_url}
                          initials={profile.username.slice(0, 2)}
                          className="size-10 border border-border"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold">@{profile.username}</p>
                          <p className="text-xs text-muted-foreground">
                            {story.post_type === "announcement"
                              ? "Candid"
                              : story.company_name || "Workplace story"}
                            {story.post_type !== "announcement" && story.company_verified ? (
                              <CompanyVerifiedBadge />
                            ) : null}
                            {story.post_type !== "announcement" && story.county
                              ? ` · ${story.county}${story.area ? `, ${story.area}` : ""}`
                              : ""}{" "}
                            · {new Date(story.created_at).toLocaleDateString("en-KE")}
                          </p>
                        </div>
                      </div>
                      <Link
                        to="/stories/$id"
                        params={{ id: story.id }}
                        className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <h3 className="mt-3 text-base font-semibold">
                          {story.post_type === "announcement" ? "Candid" : story.title}
                        </h3>
                        <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                          <MentionText text={story.body} linkMentions={false} />
                        </p>
                      </Link>
                      {story.media.length ? (
                        <div
                          className={`mt-3 grid gap-1.5 overflow-hidden rounded-xl bg-secondary ${story.media.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}
                        >
                          {story.media.map((media, index) =>
                            media.resource_type === "video" ? (
                              <video
                                key={`${media.url}-${index}`}
                                src={media.url}
                                controls
                                playsInline
                                className="max-h-[60vh] min-h-32 w-full object-contain"
                              />
                            ) : (
                              <img
                                key={`${media.url}-${index}`}
                                src={media.url}
                                alt={`Candid attachment ${index + 1}`}
                                loading="lazy"
                                className="max-h-[60vh] min-h-32 w-full object-contain"
                              />
                            ),
                          )}
                        </div>
                      ) : null}
                      <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-sm text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <Heart className="size-4" /> {formatCount(story.likes)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setCommentStory(story)}
                          aria-label={`View comments, ${formatCount(story.comment_count)} total`}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <MessageSquare className="size-4" />
                          {formatCount(story.comment_count)} comments
                        </button>
                        <Link
                          to="/stories/$id"
                          params={{ id: story.id }}
                          className="font-medium text-primary"
                        >
                          Read story
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              ) : profile.isSelf && pinnedStories.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No published stories yet.
                </p>
              ) : null}
              {profile.isSelf && hasMoreProfileStories ? (
                <div className="flex justify-center border-t border-border p-4">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={loadingProfileStories}
                    onClick={() => void loadMoreProfileStories()}
                  >
                    {loadingProfileStories ? "Loading stories…" : "Load 30 more stories"}
                  </Button>
                </div>
              ) : null}
            </section>
          </div>
        ) : null
      ) : null}
      </div>

      {profile.isSelf && isMobile ? (
        <Drawer open={bioEditorOpen} onOpenChange={setBioEditorOpen}>
          <DrawerContent className="max-h-[85dvh] rounded-t-3xl px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <DrawerHeader className="text-left">
              <DrawerTitle>Edit your bio</DrawerTitle>
              <DrawerDescription>
                Add a short introduction to your public profile.
              </DrawerDescription>
            </DrawerHeader>
            {bioEditorForm}
          </DrawerContent>
        </Drawer>
      ) : profile.isSelf ? (
        <Dialog open={bioEditorOpen} onOpenChange={setBioEditorOpen}>
          <DialogContent>
            <DialogTitle>Edit your bio</DialogTitle>
            <DialogDescription>Add a short introduction to your public profile.</DialogDescription>
            {bioEditorForm}
          </DialogContent>
        </Dialog>
      ) : null}

      {profile.isSelf && isMobile ? (
        <ManageProfileStoriesSheet
          open={manageStoriesOpen}
          onOpenChange={setManageStoriesOpen}
        />
      ) : null}

      <ProfileStoryComments
        story={commentStory}
        open={Boolean(commentStory)}
        onOpenChange={(open) => {
          if (!open) setCommentStory(null);
        }}
      />
      <Dialog
        open={Boolean(openProfileImage)}
        onOpenChange={(open) => !open && setOpenProfileImage(null)}
      >
        <DialogContent
          hideCloseButton
          className="!inset-0 !left-0 !top-0 !h-[100dvh] !max-w-none !translate-x-0 !translate-y-0 rounded-none border-0 bg-black/95 p-4 sm:p-10 lg:p-16"
        >
          <DialogTitle className="sr-only">Profile image</DialogTitle>
          <DialogDescription className="sr-only">A full-screen profile image.</DialogDescription>
          <DialogClose asChild>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="absolute right-4 top-[calc(1rem+env(safe-area-inset-top))] z-10 !size-12 rounded-full bg-card text-foreground shadow-lg"
              aria-label="Close image"
            >
              <X className="size-5" />
            </Button>
          </DialogClose>
          {openProfileImage ? (
            <img
              src={openProfileImage.url}
              alt={openProfileImage.alt}
              className="mx-auto h-full w-full rounded-lg object-contain shadow-2xl"
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog open={signUpPromptOpen} onOpenChange={setSignUpPromptOpen}>
        <DialogContent className="!fixed !left-0 !right-0 !top-auto !bottom-0 !translate-x-0 !translate-y-0 rounded-t-3xl rounded-b-none p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:!left-1/2 sm:!right-auto sm:!top-1/2 sm:!bottom-auto sm:!-translate-x-1/2 sm:!-translate-y-1/2 sm:rounded-3xl sm:pb-6 sm:max-w-md">
          <DialogTitle className="font-display text-xl">Join Candid?</DialogTitle>
          <DialogDescription>
            You can keep browsing @{profile.username}’s public profile, or create an account to
            follow, comment and message.
          </DialogDescription>
          <div className="mt-3 flex gap-2">
            <Button
              className="flex-1 rounded-xl"
              onClick={() => {
                setSignUpPromptOpen(false);
                void navigate({ to: "/auth" });
              }}
            >
              Create account
            </Button>
            <Button
              variant="outline"
              className="flex-1 rounded-xl"
              onClick={() => setSignUpPromptOpen(false)}
            >
              Maybe later
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function profileLink(key: string, raw: string | null) {
  const value = raw?.trim();
  if (!value) return null;
  if (/^https:\/\//i.test(value)) {
    try {
      return new URL(value).protocol === "https:" ? value : null;
    } catch {
      return null;
    }
  }
  const handle = value.replace(/^@/, "").replace(/^\/+/, "");
  if (!handle || /[\s/]/.test(handle)) return null;
  if (key === "x") return `https://x.com/${encodeURIComponent(handle)}`;
  if (key === "instagram") return `https://instagram.com/${encodeURIComponent(handle)}`;
  if (key === "tiktok") return `https://tiktok.com/@${encodeURIComponent(handle)}`;
  if (key === "linkedin") return `https://linkedin.com/${encodeURIComponent(handle)}`;
  return null;
}

function EmptyState({
  title,
  body,
  action,
  notFound = false,
}: {
  title: string;
  body: string;
  action: React.ReactNode;
  notFound?: boolean;
}) {
  return (
    <div className="relative isolate grid min-h-[calc(100dvh-6rem)] w-full overflow-hidden border-y border-border bg-background text-foreground xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,.8fr)]">
      <section className="relative flex min-h-[480px] flex-col justify-between overflow-hidden border-b border-border px-6 py-8 sm:px-10 sm:py-10 xl:min-h-[calc(100dvh-6rem)] xl:border-b-0 xl:border-r xl:px-14 xl:py-12 2xl:px-20">
        <div aria-hidden="true" className="pointer-events-none absolute -left-28 top-20 -z-10 size-[30rem] rounded-full bg-primary/[.055] blur-3xl" />
        <div className="relative flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl border border-primary/25 bg-primary/[.08] text-primary">
            <UserRound className="size-5" />
          </span>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-primary">Member profile</p>
            <p className="mt-1 text-xs text-muted-foreground">Candid community</p>
          </div>
        </div>

        <div className="relative max-w-3xl py-14 xl:py-20">
          <p className="mb-4 text-xs font-semibold uppercase tracking-[.24em] text-muted-foreground">
            {notFound ? "Profile not found" : "A momentary interruption"}
          </p>
          <h1 className="max-w-[16ch] font-display text-4xl font-semibold leading-[1.02] tracking-tight sm:text-5xl xl:text-6xl 2xl:text-7xl">
            {title}
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
            {body}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">{action}</div>
        </div>

        <div className="relative flex items-center gap-2 border-t border-border/70 pt-4 text-xs text-muted-foreground">
          <LockKeyhole className="size-4 text-primary" />
          {notFound ? "Profile information stays private." : "Your private profile details remain protected."}
        </div>
      </section>

      <aside className="relative flex min-h-[360px] flex-col justify-between overflow-hidden bg-card/45 p-6 sm:p-10 xl:min-h-[calc(100dvh-6rem)] xl:p-12 2xl:p-16">
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -right-24 size-[28rem] rounded-full border border-primary/10 bg-primary/[.025]" />
        <div className="relative">
          <div className="mb-8 flex size-16 items-center justify-center rounded-[1.35rem] border border-primary/20 bg-primary/[.08] text-primary shadow-[0_0_70px_-28px_hsl(var(--primary)/.65)]">
            <LockKeyhole className="size-7" />
          </div>
          <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-primary">
            {notFound ? "No matching profile" : "Your profile is safe"}
          </p>
          <h2 className="mt-3 max-w-sm font-display text-2xl font-semibold leading-tight sm:text-3xl">
            {notFound ? "The page may have moved or the handle may be different." : "Your place in the community is still here."}
          </h2>
          <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">
            {notFound
              ? "Check the username, or keep exploring the Candid community."
              : "Refresh the profile, or keep exploring Candid while we reconnect to this page."}
          </p>
        </div>

        <div className="relative mt-10 space-y-3 border-t border-border/70 pt-5">
          <p className="mb-3 text-[10px] font-semibold uppercase tracking-[.18em] text-muted-foreground">
            Keep exploring
          </p>
          <Link
            to="/"
            className="flex min-h-12 items-center justify-between border-b border-border/60 py-2 text-sm font-medium transition-colors hover:text-primary"
          >
            Return to the feed <ArrowRight className="size-4 text-primary" />
          </Link>
          <Link
            to="/companies"
            className="flex min-h-12 items-center justify-between border-b border-border/60 py-2 text-sm font-medium transition-colors hover:text-primary"
          >
            Explore companies <ArrowRight className="size-4 text-primary" />
          </Link>
        </div>
      </aside>
    </div>
  );
}
