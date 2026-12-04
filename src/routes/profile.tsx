import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import {
  BadgeCheck,
  Bookmark,
  Building2,
  ChevronDown,
  ChevronRight,
  Eye,
  FileText,
  Link2,
  LogOut,
  MessageSquare,
  PenLine,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { declareAccountType, getOnboardingState } from "@/lib/onboarding.functions";
import { claimVerificationBadge, getVerificationState } from "@/lib/verification.functions";
import { FollowedStories } from "@/components/site/followed-stories";
import { SavedCommunityPosts } from "@/components/site/saved-community-posts";
import { useAuth } from "@/hooks/useAuth";
import { inbox, notify as toast } from "@/lib/notifications-store";
import {
  ProfileAvatar,
  ProfileCoverPicker,
  ProfilePhotoPicker,
} from "@/components/site/profile-photo";
import { MembershipBadge } from "@/components/site/membership-badge";
import { AccountSwitcher } from "@/components/site/account-switcher";
import { ProfileSettingsSheet } from "@/components/site/profile-settings-sheet";
import { SplitVisualPanel } from "@/components/site/split-visual-panel";
import { getPublicProfile } from "@/lib/messaging.functions";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";

type ProfileSection = "overview" | "following" | "saved" | "contributions" | "account";

export const Route = createFileRoute("/profile")({
  head: () => ({
    meta: [
      { title: "Your profile | Candid" },
      {
        name: "description",
        content: "View your Candid profile, contributions and followed stories.",
      },
      { property: "og:title", content: "Your profile | Candid" },
      { property: "og:type", content: "profile" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { user, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [accountSwitcherOpen, setAccountSwitcherOpen] = useState(false);
  const [profileSettingsOpen, setProfileSettingsOpen] = useState(false);
  const [activeProfileSection, setActiveProfileSection] = useState<ProfileSection>("overview");

  const fetchOnboardingState = useServerFn(getOnboardingState);
  const onboarding = useQuery({
    queryKey: ["onboarding-state", user?.uid ?? null],
    queryFn: () => fetchOnboardingState(),
    enabled: Boolean(user),
  });
  const socials = onboarding.data?.socials ?? null;
  const fetchPublicProfile = useServerFn(getPublicProfile);
  const publicProfile = useQuery({
    queryKey: ["my-public-profile", user?.uid ?? null, onboarding.data?.username ?? null],
    queryFn: () => fetchPublicProfile({ data: { username: onboarding.data?.username ?? "" } }),
    enabled: Boolean(user && onboarding.data?.username),
  });

  // Some accounts never got classified at signup. After a week we ask directly,
  // because company replies and employer tools depend on knowing.
  const declareType = useServerFn(declareAccountType);
  const createdAt = user?.metadata?.creationTime ? Date.parse(user.metadata.creationTime) : null;
  const olderThanAWeek = createdAt ? Date.now() - createdAt > 7 * 24 * 60 * 60 * 1000 : false;
  const askAccountType =
    Boolean(user) && onboarding.data?.accountType === "unknown" && olderThanAWeek;
  const [savingType, setSavingType] = useState(false);

  async function chooseAccountType(accountType: "individual" | "company") {
    setSavingType(true);
    try {
      await declareType({ data: { accountType } });
      await queryClient.invalidateQueries({ queryKey: ["onboarding-state"] });
    } catch {
      toast.error("Could not save that", {
        description: "Check your connection and try again.",
      });
    } finally {
      setSavingType(false);
    }
  }
  const socialLinks = socials
    ? (Object.entries(socials) as [string, string | null][]).filter(([, value]) => Boolean(value))
    : [];
  const profileSections: { value: ProfileSection; label: string }[] = [
    { value: "overview", label: "Overview" },
    { value: "following", label: "Following" },
    { value: "saved", label: "Saved" },
    ...(user ? [{ value: "contributions" as const, label: "Contributions" }] : []),
    { value: "account", label: "Account" },
  ];

  const fetchVerification = useServerFn(getVerificationState);
  const claimBadgeFn = useServerFn(claimVerificationBadge);
  const verification = useQuery({
    queryKey: ["verification-state", user?.uid ?? null],
    queryFn: () => fetchVerification(),
    enabled: Boolean(user),
  });
  const [claiming, setClaiming] = useState(false);

  async function handleClaimBadge() {
    setClaiming(true);
    try {
      const result = await claimBadgeFn();
      if (result.ok && "approved" in result && result.approved) {
        inbox.success("Badge claimed — your account is now verified", {
          dedupeKey: "badge-claimed",
        });
        await verification.refetch();
      } else if (result.ok && "pending" in result && result.pending) {
        inbox.success("Verification request sent for review", {
          dedupeKey: "badge-review-pending",
        });
        await verification.refetch();
      } else {
        toast.error("reason" in result ? result.reason : "Could not submit the request");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not claim the badge");
    } finally {
      setClaiming(false);
    }
  }

  const handle = onboarding.data?.username
    ? `@${onboarding.data.username}`
    : user?.email
      ? `anon-${user.uid.slice(0, 6)}`
      : "Guest";
  return (
    <div className="split-page-root">
      {user ? (
        <AccountSwitcher
          open={accountSwitcherOpen}
          onOpenChange={setAccountSwitcherOpen}
          user={user}
          username={onboarding.data?.username ?? null}
          profilePhotoUrl={onboarding.data?.photoUrl ?? null}
          premiumAccess={onboarding.data ? onboarding.data.membership.tier !== "basic" : undefined}
        />
      ) : null}
      {user ? (
        <ProfileSettingsSheet
          open={profileSettingsOpen}
          onOpenChange={setProfileSettingsOpen}
          username={onboarding.data?.username ?? null}
          photoUrl={onboarding.data?.photoUrl ?? null}
          coverUrl={onboarding.data?.coverUrl ?? null}
          onPhotoSaved={(photoUrl) => {
            queryClient.setQueryData(["onboarding-state", user.uid], (previous: unknown) =>
              previous && typeof previous === "object" ? { ...previous, photoUrl } : previous,
            );
            void queryClient.invalidateQueries({ queryKey: ["public-profile"] });
          }}
          onCoverSaved={(coverUrl) => {
            queryClient.setQueryData(["onboarding-state", user.uid], (previous: unknown) =>
              previous && typeof previous === "object" ? { ...previous, coverUrl } : previous,
            );
            void queryClient.invalidateQueries({ queryKey: ["public-profile"] });
          }}
          onEditUsername={() => {
            setProfileSettingsOpen(false);
            void navigate({
              to: "/onboarding",
              search: { editUsername: Boolean(onboarding.data?.username) },
            });
          }}
        />
      ) : null}
      <section className="min-h-screen md:h-full md:min-h-0">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: "easeOut" }}
          className="split-page-grid w-full space-y-4 px-3 pb-8 sm:px-5 md:gap-0 md:space-y-0 md:px-0 md:pb-0"
        >
          <SplitVisualPanel
            eyebrow="The Candid community"
            title={
              <>
                Your voice can <span className="text-primary">change work.</span>
              </>
            }
            description="Honest stories help people choose better workplaces — and help employers make real change."
          />

          <div className="split-page-content md:bg-background/90 md:px-8 md:pb-8 md:pt-6 lg:px-12">
            <div className="mx-auto w-full max-w-4xl space-y-4 pb-8 md:max-w-none md:space-y-5 md:pb-10">
          <p className="hidden text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground md:block">
            Your profile
          </p>
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.06, ease: "easeOut" }}
            className="relative -mx-3 overflow-hidden rounded-none border-y border-x-0 border-border bg-card pb-4 shadow-sm sm:mx-0 sm:rounded-3xl sm:border-x md:mx-0 md:overflow-visible md:rounded-none md:border-0 md:border-b md:border-border md:bg-transparent md:pb-5 md:shadow-none lg:pb-6"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5 }}
              className="relative h-[170px] overflow-hidden sm:h-56 md:hidden"
            >
              <ProfileCoverPicker
                coverUrl={onboarding.data?.coverUrl ?? null}
                editable={Boolean(user)}
                onSaved={(coverUrl) => {
                  queryClient.setQueryData(
                    ["onboarding-state", user?.uid ?? null],
                    (previous: unknown) =>
                      previous && typeof previous === "object"
                        ? { ...previous, coverUrl }
                        : previous,
                  );
                  void queryClient.invalidateQueries({ queryKey: ["public-profile"] });
                }}
              />
            </motion.div>
            <div className="relative px-4 pb-4 sm:px-6 md:px-0 md:pb-0">
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.08 }}
                className="-mt-10 flex flex-wrap items-end gap-3 sm:-mt-12 sm:flex-nowrap sm:gap-4 md:mt-0 md:items-center md:gap-3"
              >
                {user ? (
                  <ProfilePhotoPicker
                    compact
                    avatarOnly
                    avatarClassName="size-20 border-4 border-card shadow-lg md:size-14 md:border-0 md:shadow-none lg:size-16"
                    photoUrl={onboarding.data?.photoUrl}
                    initials={(handle.replace("@", "")[0] ?? "U").toUpperCase()}
                    onSaved={(photoUrl) => {
                      queryClient.setQueryData(
                        ["onboarding-state", user.uid],
                        (previous: unknown) =>
                          previous && typeof previous === "object"
                            ? { ...previous, photoUrl }
                            : previous,
                      );
                      void queryClient.invalidateQueries({ queryKey: ["public-profile"] });
                    }}
                  />
                ) : (
                  <ProfileAvatar
                    photoUrl={onboarding.data?.photoUrl}
                    initials={(handle.replace("@", "")[0] ?? "U").toUpperCase()}
                    className="size-20 shrink-0 border-4 border-card shadow-lg md:size-14 md:border-0 md:shadow-none lg:size-16"
                  />
                )}
                <div className="min-w-0">
                  <h1 className="mt-1 flex items-center gap-1.5 truncate text-xl font-semibold md:text-2xl">
                    {user ? (
                      <button
                        type="button"
                        aria-label="Switch accounts"
                        onClick={() => setAccountSwitcherOpen(true)}
                        className="inline-flex min-w-0 items-center gap-1 rounded-[0.3rem] text-inherit transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="truncate">{handle}</span>
                        <ChevronDown className="size-4 shrink-0" />
                      </button>
                    ) : (
                      handle
                    )}
                    {verification.data?.badgeStatus === "claimed" ? (
                      <BadgeCheck className="size-5 shrink-0 text-verified" aria-label="Verified" />
                    ) : (
                      <MembershipBadge
                        tier={onboarding.data?.membership?.tier}
                        official={onboarding.data?.accountType === "official"}
                      />
                    )}
                    {user ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Profile settings"
                        title="Profile settings"
                        className="size-8 shrink-0 rounded-[0.3rem] text-muted-foreground hover:bg-primary/10 hover:text-primary"
                        onClick={() => setProfileSettingsOpen(true)}
                      >
                        <Settings className="size-4" />
                      </Button>
                    ) : null}
                  </h1>
                  <p className="truncate text-sm text-muted-foreground">
                    {loading ? "Checking your session…" : user?.email ?? "Not signed in"}
                  </p>
                </div>
                {user && !onboarding.data?.username && !onboarding.isLoading ? (
                  <Button asChild size="sm" variant="outline" className="ml-auto">
                    <Link to="/onboarding" search={{ editUsername: false }}>
                      Claim username
                    </Link>
                  </Button>
                ) : null}
                {!user && !loading ? (
                  <Button asChild size="sm" className="ml-auto glow-primary">
                    <Link to="/auth">Sign in</Link>
                  </Button>
                ) : null}
              </motion.div>
              {user && onboarding.data?.username ? (
                <div className="mt-4 grid grid-cols-1 gap-2 border-t border-border pt-4 md:mt-3 md:w-fit md:border-0 md:pt-0">
                  <Button asChild className="h-11 rounded-[0.3rem] md:h-10 md:rounded-[0.3rem] md:px-5 md:text-sm">
                    <Link to="/post">
                      <PenLine className="size-4" /> Share a story
                    </Link>
                  </Button>
                </div>
              ) : null}
              {verification.data?.canClaim ? (
                <div className="mt-4 flex flex-wrap items-center gap-3 border-l-2 border-primary/40 py-2 pl-3 md:rounded-xl md:border md:border-primary/30 md:bg-primary/5 md:p-3">
                  <BadgeCheck className="size-5 shrink-0 text-primary" />
                  <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                    {verification.data.companyName
                      ? `Your account is recognised as ${verification.data.companyName}.`
                      : "Your account is recognised as official."}{" "}
                    Request the verified badge.
                  </p>
                  <Button size="sm" disabled={claiming} onClick={() => void handleClaimBadge()}>
                    Request review
                  </Button>
                </div>
              ) : null}
              {verification.data?.approvalStatus === "pending_review" ? (
                <div className="mt-4 flex items-center gap-3 rounded-xl border border-primary/25 bg-primary/5 p-3">
                  <BadgeCheck className="size-5 shrink-0 text-primary" />
                  <p className="text-sm text-muted-foreground">
                    Your verification request is being reviewed. We’ll update this profile when
                    there’s a decision.
                  </p>
                </div>
              ) : null}
            </div>
          </motion.section>

          <div className="space-y-5 md:hidden">

          {socialLinks.length > 0 ? (
            <section id="profile-links" className="scroll-mt-8 rounded-2xl border border-border bg-card p-4 sm:p-5 md:rounded-none md:border-0 md:bg-transparent md:p-0">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Links
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {socialLinks.map(([key, value]) => (
                  <a
                    key={key}
                    href={value ?? undefined}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-full bg-secondary/70 px-3 py-2 text-sm text-primary transition-colors hover:bg-primary/10"
                  >
                    <Link2 className="size-3.5" />
                    <span className="capitalize">{key}</span>
                  </a>
                ))}
              </div>
            </section>
          ) : null}

          <div id="profile-following" className="scroll-mt-8">
            <FollowedStories username={onboarding.data?.username ?? null} />
          </div>
          <div id="profile-saved" className="scroll-mt-8">
            <SavedCommunityPosts />
          </div>

          {user ? (
            <div id="profile-contributions" className="scroll-mt-8">
              <ContributionsPanel />
            </div>
          ) : null}

          <div id="profile-account" className="scroll-mt-8 space-y-5">
          {askAccountType ? (
            <SettingsGroup title="One quick question">
              <div className="px-4 py-3">
                <p className="text-sm font-medium">Are you here as a worker or an employer?</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  We never worked this out for your account. Employers get a reply tool and a
                  company page; workers can share workplace stories under their Candid handle.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={savingType}
                    onClick={() => void chooseAccountType("individual")}
                  >
                    I am a worker
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={savingType}
                    onClick={() => void chooseAccountType("company")}
                  >
                    I represent a company
                  </Button>
                </div>
              </div>
            </SettingsGroup>
          ) : null}

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.18, ease: "easeOut" }}
            className="grid divide-y divide-border sm:grid-cols-2 sm:gap-3 sm:divide-y-0"
          >
            {user ? (
              <Button
                asChild
                variant="outline"
                className="h-auto min-h-14 justify-between rounded-none border-0 bg-transparent px-0 py-3 text-left shadow-none hover:bg-secondary/30 md:min-h-16 md:rounded-xl md:border md:bg-background md:px-4"
              >
                <Link to="/my-companies">
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Building2 className="size-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-medium">My companies</span>
                      <span className="mt-0.5 block truncate text-xs font-normal text-muted-foreground">Private work history and group access</span>
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </Button>
            ) : null}
            <Button
              asChild
              variant="outline"
              className="h-auto min-h-14 justify-between rounded-none border-0 bg-transparent px-0 py-3 text-left shadow-none hover:bg-secondary/30 md:min-h-16 md:rounded-xl md:border md:bg-background md:px-4"
            >
              <Link to="/settings">
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Settings className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-medium">Account settings</span>
                    <span className="mt-0.5 block truncate text-xs font-normal text-muted-foreground">
                      Privacy and preferences
                    </span>
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </Button>

            {user ? (
              <Button
                variant="outline"
                className="h-auto min-h-14 justify-start gap-3 rounded-none border-0 bg-transparent px-0 py-3 text-left text-danger shadow-none hover:bg-danger/5 hover:text-danger md:min-h-16 md:rounded-xl md:border md:border-danger/20 md:bg-background md:px-4"
                onClick={() => setConfirmSignOut(true)}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-danger/10">
                  <LogOut className="size-4" />
                </span>
                <span>
                  <span className="block font-medium">Sign out</span>
                  <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                    End this session
                  </span>
                </span>
              </Button>
            ) : null}
          </motion.div>
          </div>

          <div className="hidden md:block">
            <nav
              aria-label="Profile sections"
              className="mb-6 flex gap-5 overflow-x-auto border-b border-border lg:hidden"
            >
              {profileSections.map((section) => (
                <button
                  key={section.value}
                  type="button"
                  aria-pressed={activeProfileSection === section.value}
                  onClick={() => setActiveProfileSection(section.value)}
                  className={cn(
                    "shrink-0 border-b-2 py-3 text-sm transition-colors",
                    activeProfileSection === section.value
                      ? "border-primary font-medium text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {section.label}
                </button>
              ))}
            </nav>

            <div className="grid gap-8 lg:grid-cols-[10rem_minmax(0,1fr)]">
              <nav aria-label="Profile sections" className="hidden lg:block">
                <div className="sticky top-8 space-y-1 border-l border-border pl-3">
                  {profileSections.map((section) => (
                    <button
                      key={section.value}
                      type="button"
                      aria-pressed={activeProfileSection === section.value}
                      onClick={() => setActiveProfileSection(section.value)}
                      className={cn(
                        "block w-full py-2 text-left text-sm transition-colors",
                        activeProfileSection === section.value
                          ? "font-medium text-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {section.label}
                    </button>
                  ))}
                </div>
              </nav>

              <div className="min-w-0">
                {activeProfileSection === "overview" ? (
                  <div className="space-y-7">
                    <section aria-labelledby="profile-activity-title" className="space-y-3">
                      <div className="flex items-end justify-between gap-4">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                            Your Candid activity
                          </p>
                          <h2 id="profile-activity-title" className="mt-1 text-lg font-semibold">
                            Profile at a glance
                          </h2>
                        </div>
                        {user ? (
                          <Link
                            to="/my-contributions"
                            className="inline-flex items-center gap-1 rounded-[0.3rem] px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
                          >
                            Manage contributions <ChevronRight className="size-3.5" />
                          </Link>
                        ) : null}
                      </div>
                      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
                        <ProfileMetric icon={FileText} label="Stories" value={publicProfile.data?.contributions.stories} />
                        <ProfileMetric icon={MessageSquare} label="Comments" value={publicProfile.data?.contributions.comments} />
                        <ProfileMetric icon={Users} label="Followers" value={publicProfile.data?.followers} />
                        <ProfileMetric icon={Eye} label="Following" value={publicProfile.data?.following} />
                      </div>
                    </section>

                    <section aria-labelledby="profile-recent-title" className="space-y-3">
                      <div className="flex items-center justify-between gap-4 border-b border-border pb-3">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                            Shared with the community
                          </p>
                          <h2 id="profile-recent-title" className="mt-1 text-lg font-semibold">
                            Recent stories
                          </h2>
                        </div>
                        {publicProfile.data?.stories.length ? (
                          <span className="text-xs text-muted-foreground">
                            {publicProfile.data.stories.length} shown
                          </span>
                        ) : null}
                      </div>
                      {publicProfile.isLoading ? (
                        <p className="py-3 text-sm text-muted-foreground">Loading your public activity…</p>
                      ) : publicProfile.data?.stories.length ? (
                        <div className="divide-y divide-border">
                          {publicProfile.data.stories.slice(0, 3).map((story) => (
                            <Link
                              key={story.id}
                              to="/stories/$id"
                              params={{ id: story.id }}
                              className="group flex items-center justify-between gap-4 py-3 transition-colors hover:text-primary"
                            >
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-medium text-foreground group-hover:text-primary">
                                  {story.title}
                                </span>
                                <span className="mt-1 block truncate text-xs text-muted-foreground">
                                  {story.company_name || "Workplace story"}
                                  {story.created_at ? ` · ${new Date(story.created_at).toLocaleDateString()}` : ""}
                                </span>
                              </span>
                              <ChevronRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
                            </Link>
                          ))}
                        </div>
                      ) : (
                        <div className="flex flex-col items-start gap-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                          <p className="max-w-md text-sm text-muted-foreground">
                            Your public stories will appear here. Share a workplace experience to start building your profile.
                          </p>
                          {user && onboarding.data?.username ? (
                            <Button asChild size="sm" className="rounded-[0.3rem]">
                              <Link to="/post"><PenLine className="size-3.5" /> Share a story</Link>
                            </Button>
                          ) : null}
                        </div>
                      )}
                    </section>

                    <section aria-labelledby="profile-links-title" className="border-t border-border pt-4">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                            Around Candid
                          </p>
                          <h2 id="profile-links-title" className="mt-1 text-sm font-semibold">
                            Your space
                          </h2>
                        </div>
                        <div className="flex flex-wrap justify-end gap-2">
                          {socialLinks.map(([key, value]) => (
                            <a
                              key={key}
                              href={value ?? undefined}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-[0.3rem] border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                            >
                              <Link2 className="size-3" /><span className="capitalize">{key}</span>
                            </a>
                          ))}
                          <button
                            type="button"
                            onClick={() => setActiveProfileSection("saved")}
                            className="inline-flex items-center gap-1.5 rounded-[0.3rem] border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                          >
                            <Bookmark className="size-3" /> Saved stories
                          </button>
                          <button
                            type="button"
                            onClick={() => setProfileSettingsOpen(true)}
                            className="inline-flex items-center gap-1.5 rounded-[0.3rem] border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                          >
                            <Settings className="size-3" /> Edit profile
                          </button>
                        </div>
                      </div>
                    </section>
                  </div>
                ) : null}

                {activeProfileSection === "following" ? (
                  <FollowedStories username={onboarding.data?.username ?? null} />
                ) : null}

                {activeProfileSection === "saved" ? <SavedCommunityPosts /> : null}

                {activeProfileSection === "contributions" && user ? <ContributionsPanel /> : null}

                {activeProfileSection === "account" ? (
                  <div className="space-y-5">
                    {askAccountType ? (
                      <SettingsGroup title="One quick question">
                        <div className="px-4 py-3">
                          <p className="text-sm font-medium">
                            Are you here as a worker or an employer?
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Employers get a reply tool and a company page; workers can share
                            workplace stories under their Candid handle.
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              disabled={savingType}
                              onClick={() => void chooseAccountType("individual")}
                            >
                              I am a worker
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={savingType}
                              onClick={() => void chooseAccountType("company")}
                            >
                              I represent a company
                            </Button>
                          </div>
                        </div>
                      </SettingsGroup>
                    ) : null}
                    <Button
                      asChild
                      variant="outline"
                      className="h-12 w-full justify-between rounded-xl border-border bg-card px-4"
                    >
                      <Link to="/my-companies">
                        <span className="flex items-center gap-3"><Building2 className="size-4 text-primary" /> My companies</span>
                        <ChevronRight className="size-4 text-muted-foreground" />
                      </Link>
                    </Button>
                    <Button
                      asChild
                      variant="outline"
                      className="h-12 w-full justify-between rounded-xl border-border bg-card px-4"
                    >
                      <Link to="/settings">
                        <span className="flex items-center gap-3">
                          <Settings className="size-4 text-primary" /> Account settings
                        </span>
                        <ChevronRight className="size-4 text-muted-foreground" />
                      </Link>
                    </Button>
                    {user ? (
                      <Button
                        variant="outline"
                        className="h-12 w-full justify-start gap-3 rounded-xl border-danger/20 bg-card px-4 text-danger hover:bg-danger/5 hover:text-danger"
                        onClick={() => setConfirmSignOut(true)}
                      >
                        <LogOut className="size-4" /> Sign out
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
          </div>
          </div>
          </div>
        </motion.div>

          {isMobile ? (
            <Drawer open={confirmSignOut} onOpenChange={setConfirmSignOut}>
              <DrawerContent className="rounded-t-3xl px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
                <DrawerHeader className="text-left">
                  <DrawerTitle>Sign out of Candid?</DrawerTitle>
                  <DrawerDescription>
                    You will need to sign in again to post stories, comment or vote.
                  </DrawerDescription>
                </DrawerHeader>
                <div className="mt-2 flex flex-col gap-2">
                  <Button
                    variant="destructive"
                    className="min-h-12 w-full"
                    onClick={() => {
                      setConfirmSignOut(false);
                      void signOut().then(() => navigate({ to: "/" }));
                    }}
                  >
                    Sign out
                  </Button>
                  <Button
                    variant="ghost"
                    className="min-h-12 w-full"
                    onClick={() => setConfirmSignOut(false)}
                  >
                    Stay signed in
                  </Button>
                </div>
              </DrawerContent>
            </Drawer>
          ) : (
            <AlertDialog open={confirmSignOut} onOpenChange={setConfirmSignOut}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Sign out of Candid?</AlertDialogTitle>
                  <AlertDialogDescription>
                    You will need to sign in again to post stories, comment or vote.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Stay signed in</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => {
                      setConfirmSignOut(false);
                      void signOut().then(() => navigate({ to: "/" }));
                    }}
                  >
                    Sign out
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
      </section>
    </div>
  );
}

function SettingsGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="animate-fade space-y-1">
      <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h2>
      <div className="divide-y divide-border border-y border-border bg-transparent md:overflow-hidden md:rounded-2xl md:border md:bg-card">
        {children}
      </div>
    </section>
  );
}

function ProfileMetric({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: number | undefined;
}) {
  return (
    <div className="flex items-center gap-3 border-b border-border py-3 first:border-t sm:first:border-t-0 xl:first:border-t">
      <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-lg font-semibold leading-none tabular-nums">{value ?? "—"}</p>
        <p className="mt-1 text-[11px] text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

function ContributionsPanel() {
  return (
    <Link
      to="/my-contributions"
      className="group flex items-center gap-4 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-primary/[0.03] sm:p-5"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <PenLine className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="mt-1 block text-lg font-semibold">My contributions</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary" />
    </Link>
  );
}
