import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Bell,
  BarChart3,
  BookOpen,
  Building2,
  Compass,
  ChevronDown,
  Flame,
  Gem,
  Globe2,
  Hash,
  Headset,
  Home,
  EyeOff,
  LogOut,
  Loader2,
  MessageSquareText,
  MessagesSquare,
  PenLine,
  Radar,
  Scale,
  Search,
  Settings,
  ShieldAlert,
  Smartphone,
  Trophy,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BiometricGate } from "@/components/site/biometric-gate";
import { AccountCheckScreen } from "@/components/site/account-check-screen";
import { BackButton } from "@/components/site/back-button";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/site/theme-toggle";
import { SplashScreen } from "@/components/site/splash-screen";
import { RouteProgress } from "@/components/site/route-progress";
import { NotificationBanners } from "@/components/site/notification-banners";
import { NotificationsOverlay } from "@/components/site/notifications-overlay";
import { BadgeClaimModal } from "@/components/site/badge-claim-modal";
import { SupportChat } from "@/components/site/support-chat";
import { MobileDock } from "@/components/site/mobile-dock";
import { InstallBanner } from "@/components/site/install-banner";
import { ProfileAvatar } from "@/components/site/profile-photo";
import { MechanicEasterEgg } from "@/components/site/mechanic-easter-egg";
import { CallCenter } from "@/components/site/call-center";
import { CompanyVerifiedBadge } from "@/components/site/company-verified-badge";
import { MembershipBadge } from "@/components/site/membership-badge";

import {
  closeNotifications,
  notify,
  toggleNotifications,
  useNotificationsOverlay,
  useUnreadCount,
} from "@/lib/notifications-store";
import { getPublicProfile, getUnreadMessages } from "@/lib/messaging.functions";
import { useAuth } from "@/hooks/useAuth";
import { requiresEmailVerification } from "@/lib/email-verification";
import { getOnboardingState } from "@/lib/onboarding.functions";
import {
  getMyCompanyWorkspaces,
  recordCompanyCommunityActivityAction,
} from "@/lib/company-groups.functions";
import { useServerNotificationsSync } from "@/hooks/use-server-notifications";
import { usePushRegistrationSync } from "@/hooks/use-push-registration-sync";
import { getStory, listCompanyScores } from "@/lib/public.functions";
import { isOfficialCandidEmail } from "@/lib/official-account";
import { hasCredentialFor, requestLock } from "@/lib/biometrics";
import { hydratePreferences, setPreference, usePreferences } from "@/lib/preferences";
import { MessagesInbox } from "@/routes/messages.index";
import { MessagesThread } from "@/routes/messages.$id";
import {
  closeMessagePanel,
  openMessagePanel,
  rememberConversation,
  useSelectedConversationId,
} from "@/lib/message-panel-state";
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
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

const primaryNav = [
  { to: "/", label: "Feed", icon: Home },
  { to: "/companies", label: "Companies", icon: Building2 },
] as const;

const exploreNav = [
  { to: "/salaries", label: "Salary insights", icon: Wallet },
  { to: "/compare", label: "Compare employers", icon: Scale },
  { to: "/leaderboards", label: "Leaderboards", icon: Trophy },
] as const;

const dockRoots = ["/", "/companies", "/salaries", "/profile"];

function isNestedRoute(pathname: string) {
  return !["/", "/companies", "/profile", "/salaries", "/compare", "/leaderboards"].includes(
    pathname,
  );
}

function nestedTitle(pathname: string) {
  if (pathname.startsWith("/stories/")) return "Story";
  if (pathname === "/companies/watched") return "Company radar";
  if (pathname.startsWith("/companies/")) return "Company";
  if (pathname.startsWith("/company-groups/")) return "Company community";
  if (pathname.startsWith("/messages/")) return "Conversation";
  if (pathname.startsWith("/salaries/")) return "Salary insight";
  if (pathname.startsWith("/billing/")) return "Checkout";
  if (pathname.startsWith("/u/")) return "Member profile";
  return (
    {
      "/search": "Search",
      "/post": "Post a story",
      "/support": "Help & support",
      "/settings": "Settings",
      "/billing": "Billing & packages",
      "/profile": "Your profile",
      "/my-contributions": "Your contributions",
      "/about": "About Candid",
      "/guidelines": "Community guidelines",
      "/rights": "Safety & your rights",
      "/privacy": "Privacy & disclaimer",
      "/leaderboards": "Leaderboards",
      "/compare": "Compare employers",
      "/messages": "Messages",
      "/download": "Download Candid",
    }[pathname] ?? "Back"
  );
}

export function SiteShell({ children }: { children: React.ReactNode }) {
  const { user, signOut } = useAuth();
  useServerNotificationsSync();
  usePushRegistrationSync();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const companySetupRoute = pathname === "/company/setup";
  const companyProfileRoute =
    /^\/companies\/[^/]+\/?$/.test(pathname) && pathname !== "/companies/watched";
  const needsEmailVerification = requiresEmailVerification(user);
  const routeConversationId = pathname.match(/^\/messages\/([^/]+)\/?$/)?.[1];
  const selectedConversationId = useSelectedConversationId();
  const activeConversationId = selectedConversationId ?? routeConversationId;
  const unread = useUnreadCount();
  const { open: notificationsOpen } = useNotificationsOverlay();
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [feedSearchText, setFeedSearchText] = useState("");
  const onMessagesRoute =
    pathname === "/messages" || pathname === "/messages/" || Boolean(routeConversationId);
  const messagesInboxRoute = pathname === "/messages" || pathname === "/messages/";
  const messagesVisible = messagesOpen || Boolean(activeConversationId) || onMessagesRoute;
  const messagePanelOpen = messagesVisible && !messagesInboxRoute;
  const returnPathRef = useRef("/");
  const previousPathname = useRef(pathname);
  const focusFeedSearchAfterNavigation = useRef(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [rememberChoice, setRememberChoice] = useState(false);
  const [mechanicEggOpen, setMechanicEggOpen] = useState(false);
  const brandTapTimer = useRef<number | null>(null);
  const prefs = usePreferences();
  const getFeedSearchInput = useCallback(
    () =>
      document.getElementById(
        window.matchMedia("(min-width: 1280px)").matches ? "top-feed-search" : "feed-search",
      ),
    [],
  );

  useEffect(() => {
    hydratePreferences();
  }, []);
  const recordActivity = useServerFn(recordCompanyCommunityActivityAction);
  useEffect(() => {
    if (!user) return;
    void recordActivity().catch(() => undefined);
  }, [recordActivity, user?.uid]);
  const canLock = Boolean(user && prefs.biometricUnlock && hasCredentialFor(user.uid));
  const fetchProfile = useServerFn(getOnboardingState);
  const fetchCompanyWorkspaces = useServerFn(getMyCompanyWorkspaces);
  const { data: companyWorkspaces = [] } = useQuery({
    queryKey: ["company-workspaces", user?.uid ?? null],
    queryFn: () => fetchCompanyWorkspaces(),
    enabled: Boolean(user),
    staleTime: 60_000,
  });
  const {
    data: accountProfile,
    isLoading: accountProfileLoading,
    isFetchedAfterMount: accountProfileFetchedAfterMount,
    isError: accountProfileError,
    refetch: refetchAccountProfile,
  } = useQuery({
    queryKey: ["onboarding-state", user?.uid ?? null],
    queryFn: () => fetchProfile(),
    enabled: Boolean(user),
    // Do not let a cached profile from before an account-type change authorize
    // access to the rest of the app. Resolve the current account on each mount.
    refetchOnMount: "always",
    // One profile read supplies both onboarding and account-hold state.
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const pendingCompanySignup = (() => {
    if (!user || typeof window === "undefined" || (user.emailVerified && isOfficialCandidEmail(user.email))) return false;
    try {
      return window.sessionStorage.getItem("candid:signup-account-type") === "company";
    } catch {
      return false;
    }
  })();
  const officialCandidLogin = Boolean(user?.emailVerified && isOfficialCandidEmail(user.email));
  const companySetupRequired = !officialCandidLogin &&
    accountProfile?.accountType !== "official" &&
    (pendingCompanySignup ||
      (accountProfile?.accountType === "company" &&
        (!accountProfile.companyOnboardingComplete ||
          accountProfile.companyReviewStatus !== "approved")));
  const fetchUnreadMessages = useServerFn(getUnreadMessages);
  const { data: messageState } = useQuery({
    queryKey: ["unread-messages", user?.uid ?? null],
    queryFn: () => fetchUnreadMessages(),
    enabled: Boolean(user) && !needsEmailVerification,
    refetchInterval: 60_000,
  });
  const nested = isNestedRoute(pathname);
  const companyWatchRoute = pathname === "/companies/watched";
  const companyGroupSlug = pathname.match(/^\/company-groups\/([^/]+)\/?$/)?.[1];
  const storyId = pathname.match(/^\/stories\/([^/]+)\/?$/)?.[1];
  const profileUsername = pathname.match(/^\/u\/([^/]+)\/?$/)?.[1];
  const fetchStoryContext = useServerFn(getStory);
  const { data: storyContext, isError: storyContextError } = useQuery({
    queryKey: ["story", storyId],
    queryFn: () => fetchStoryContext({ data: { id: storyId! } }),
    enabled: Boolean(storyId),
    staleTime: 30_000,
  });
  const fetchPublicProfileContext = useServerFn(getPublicProfile);
  const { data: profileContext, isError: profileContextError } = useQuery({
    queryKey: ["public-profile", profileUsername, user?.uid ?? null],
    queryFn: () => fetchPublicProfileContext({ data: { username: profileUsername! } }),
    enabled: Boolean(profileUsername),
    staleTime: 30_000,
  });
  const fetchCompanyScores = useServerFn(listCompanyScores);
  const { data: companyDirectory } = useQuery({
    queryKey: ["company-scores"],
    queryFn: () => fetchCompanyScores(),
    enabled: Boolean(companyGroupSlug || companyWatchRoute),
    staleTime: 5 * 60_000,
  });
  const currentWorkspace = companyWorkspaces.find(
    (workspace) => workspace.slug === companyGroupSlug,
  );
  const joinedCompanyIds = new Set(companyWorkspaces.map((workspace) => workspace.company_id));
  const suggestedGroups = (companyDirectory?.companies ?? [])
    .filter(
      (company) =>
        company.company_id &&
        company.slug &&
        company.slug !== companyGroupSlug &&
        company.company_id !== currentWorkspace?.company_id &&
        !joinedCompanyIds.has(company.company_id),
    )
    .sort((a, b) => Number(b.story_count ?? 0) - Number(a.story_count ?? 0))
    .slice(0, 6);
  const popularEmployers = (companyDirectory?.companies ?? [])
    .filter((company) => company.slug && company.company_id)
    .sort((a, b) => Number(b.story_count ?? 0) - Number(a.story_count ?? 0))
    .slice(0, 5);
  const standaloneDesktopRoute = [
    "/auth",
    "/post",
    "/support",
    "/billing",
    "/profile",
    "/my-contributions",
    "/settings",
    "/onboarding",
    "/company/setup",
    "/verify-email",
    "/forgot-password",
  ].includes(pathname);
  const splitChromeRoute = [
    "/billing",
    "/profile",
    "/my-contributions",
    "/settings",
    "/support",
  ].includes(pathname);
  const authRoute = ["/auth", "/verify-email", "/forgot-password"].includes(pathname);
  const fullscreenRoute = [
    "/auth",
    "/onboarding",
    "/company/setup",
    "/download",
    "/verify-email",
    "/forgot-password",
  ].includes(pathname);
  const directConversationRoute = /^\/messages\/[^/]+$/.test(pathname);
  const headerBack =
    (nested && (!standaloneDesktopRoute || pathname === "/support" || pathname === "/settings")) ||
    pathname === "/billing" ||
    pathname === "/profile" ||
    pathname === "/my-contributions" ||
    pathname === "/post";
  const headerBackFallback =
    pathname === "/billing" || pathname === "/my-contributions"
      ? "/profile"
      : pathname.startsWith("/companies/")
        ? "/companies"
        : "/";

  useEffect(() => {
    if (!needsEmailVerification || pathname === "/verify-email" || pathname === "/auth") return;
    void navigate({ to: "/verify-email", replace: true });
  }, [needsEmailVerification, pathname, navigate]);

  useEffect(() => {
    if (
      !user ||
      needsEmailVerification ||
      accountProfileLoading ||
      (!accountProfileFetchedAfterMount && !pendingCompanySignup) ||
      pathname === "/company/setup" ||
      pathname === "/auth"
    )
      return;
    if (companySetupRequired) {
      void navigate({ to: "/company/setup", replace: true });
    }
  }, [
    user,
    needsEmailVerification,
    accountProfileLoading,
    accountProfileFetchedAfterMount,
    pendingCompanySignup,
    companySetupRequired,
    pathname,
    navigate,
  ]);

  useEffect(() => {
    if (previousPathname.current === pathname) return;
    closeNotifications();
    previousPathname.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (onMessagesRoute) {
      setMessagesOpen(true);
      if (routeConversationId) rememberConversation(routeConversationId);
    } else {
      setMessagesOpen(false);
      closeMessagePanel();
      returnPathRef.current = pathname;
    }
    setUserMenuOpen(false);
  }, [pathname, routeConversationId, onMessagesRoute]);

  useEffect(() => {
    if (pathname !== "/" || !focusFeedSearchAfterNavigation.current) return;
    const frame = window.requestAnimationFrame(() => {
      const input = getFeedSearchInput();
      if (!input) return;
      input.scrollIntoView({ behavior: "smooth", block: "center" });
      input.focus({ preventScroll: true });
      focusFeedSearchAfterNavigation.current = false;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pathname, getFeedSearchInput]);

  useEffect(() => {
    const resetFeedSearch = () => setFeedSearchText("");
    window.addEventListener("candid:feed-search-reset", resetFeedSearch);
    return () => window.removeEventListener("candid:feed-search-reset", resetFeedSearch);
  }, []);

  useEffect(() => {
    if (pathname === "/") {
      window.dispatchEvent(new CustomEvent("candid:feed-search", { detail: feedSearchText }));
    }
  }, [pathname]);

  const userInitials =
    user?.displayName
      ?.split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") ||
    user?.email?.slice(0, 2).toUpperCase() ||
    "U";

  const closeMechanicEgg = useCallback(() => setMechanicEggOpen(false), []);
  useEffect(
    () => () => {
      if (brandTapTimer.current !== null) window.clearTimeout(brandTapTimer.current);
    },
    [],
  );

  function handleBrandTap(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (brandTapTimer.current !== null) {
      window.clearTimeout(brandTapTimer.current);
      brandTapTimer.current = null;
      setMechanicEggOpen(true);
      return;
    }
    brandTapTimer.current = window.setTimeout(() => {
      brandTapTimer.current = null;
      void navigate({ to: "/" });
    }, 320);
  }

  function focusFeedSearch() {
    if (pathname !== "/") {
      focusFeedSearchAfterNavigation.current = true;
      void navigate({ to: "/" });
      return;
    }
    const input = getFeedSearchInput();
    if (!input) return;
    input.scrollIntoView({ behavior: "smooth", block: "center" });
    input.focus({ preventScroll: true });
  }

  function handleLeave() {
    if (canLock && prefs.sessionMemory === "lock") return requestLock();
    if (canLock && prefs.sessionMemory === "signout") return void signOut();
    setRememberChoice(false);
    setConfirmSignOut(true);
  }

  function closeMessages() {
    setMessagesOpen(false);
    closeMessagePanel();
    if (onMessagesRoute) void navigate({ to: returnPathRef.current });
  }

  function selectConversation(conversationId: string) {
    if (window.matchMedia("(min-width: 1280px)").matches) openMessagePanel(conversationId);
    else void navigate({ to: "/messages/$id", params: { id: conversationId } });
  }

  function closeConversation() {
    if (selectedConversationId) closeMessagePanel();
    else void navigate({ to: "/messages" });
  }

  function openMessages() {
    // Messages always begins with the inbox. A thread only opens after a user
    // chooses it from that list, so the button never unexpectedly resumes a chat.
    closeMessagePanel();
    if (routeConversationId || !window.matchMedia("(min-width: 768px)").matches) {
      void navigate({ to: "/messages" });
      return;
    }
    setMessagesOpen(true);
  }

  function toggleMessages() {
    if (routeConversationId || selectedConversationId) {
      openMessages();
      return;
    }
    if (messagesVisible) closeMessages();
    else openMessages();
  }

  const showDock = dockRoots.includes(pathname) && !standaloneDesktopRoute;

  if (user && accountProfile?.investigationHold) {
    return (
      <main className="fixed inset-0 z-[100] flex min-h-dvh items-center justify-center overflow-hidden bg-background px-5 py-8 text-foreground">
        <div className="pointer-events-none absolute -top-64 left-1/2 size-[34rem] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-72 -right-48 size-[32rem] rounded-full bg-verified/10 blur-3xl" />
        <section className="relative w-full max-w-xl text-center">
          <div className="mx-auto mb-8 flex size-16 items-center justify-center rounded-[1.4rem] border border-primary/25 bg-primary/10 text-primary shadow-lg shadow-primary/10">
            <ShieldAlert className="size-8" strokeWidth={1.7} />
          </div>
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-primary">
            Candid account review
          </p>
          <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
            Access is paused for now.
          </h1>
          <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-muted-foreground sm:text-lg">
            Your account is under investigation. You can’t use Candid while the review is in
            progress.
          </p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="mt-9 inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-7 font-semibold text-primary-foreground shadow-[0_12px_34px_hsl(var(--primary)/0.22)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <LogOut className="size-4" />
            Sign out
          </button>
          <div className="mt-12 flex items-center justify-center gap-2 text-sm font-semibold text-foreground/80">
            <Flame className="size-4 text-primary" /> Candid
          </div>
        </section>
      </main>
    );
  }

  if (
    user &&
    (accountProfileLoading || (!accountProfileFetchedAfterMount && !accountProfileError)) &&
    pathname !== "/company/setup" &&
    pathname !== "/auth"
  ) {
    return <AccountCheckScreen state="checking" />;
  }

  if (
    user &&
    !needsEmailVerification &&
    companySetupRequired &&
    pathname !== "/company/setup" &&
    pathname !== "/auth"
  ) {
    return (
      <AccountCheckScreen
        state="opening"
        title="Your company space is almost ready."
        description="Your account is confirmed. We’re preparing the company workspace so you can finish setting it up."
      />
    );
  }

  if (user && accountProfileError && pathname !== "/company/setup" && pathname !== "/auth") {
    return (
      <AccountCheckScreen
        state="error"
        title="We couldn’t verify your account."
        description="Your account details are safe. Try the secure check again to continue."
        onRetry={() => void refetchAccountProfile()}
      />
    );
  }

  if (needsEmailVerification && pathname !== "/verify-email" && pathname !== "/auth") {
    return (
      <main className="flex min-h-dvh w-full items-center justify-center bg-background px-6 text-foreground">
        <Loader2 className="mr-3 size-5 animate-spin text-primary" />
        <span className="text-sm text-muted-foreground">Taking you to email verification…</span>
      </main>
    );
  }

  return (
    <div className="min-h-dvh bg-background md:pb-6">
      <SplashScreen />
      <MechanicEasterEgg open={mechanicEggOpen} onClose={closeMechanicEgg} />
      <RouteProgress />
      <NotificationBanners />
      <NotificationsOverlay />
      <BadgeClaimModal />
      {fullscreenRoute ||
      messagesInboxRoute ||
      notificationsOpen ||
      messagePanelOpen ||
      (pathname === "/billing" && !isMobile) ? null : (
        <SupportChat
          raised={dockRoots.includes(pathname)}
          mobileVisible={
            !notificationsOpen &&
            (pathname === "/" || pathname === "/profile" || pathname === "/settings")
          }
        />
      )}
      <header
        data-split-chrome={splitChromeRoute ? "true" : undefined}
        className={cn(
          "sticky top-0 z-[80] border-b border-border bg-background",
          authRoute && "hidden",
          fullscreenRoute && "max-md:hidden",
          messagesInboxRoute && "max-md:hidden",
          directConversationRoute && "max-md:hidden",
        )}
      >
        <div
          className={cn(
            "app-shell relative flex h-16 items-center gap-3 xl:h-[70px]",
            companySetupRoute && "max-md:hidden",
          )}
        >
          <button
            type="button"
            onClick={handleBrandTap}
            aria-label="Candid home"
            className="hidden shrink-0 items-center gap-2 md:flex"
          >
            <CandidBrand />
          </button>
          {companyProfileRoute ? (
            <div className="flex min-w-0 items-center gap-2 md:hidden">
              <BackButton compact label="All companies" />
              <span className="truncate font-display text-base font-semibold tracking-tight">
                Company
              </span>
            </div>
          ) : headerBack ? (
            <div className="flex min-w-0 items-center gap-2 md:hidden">
              <BackButton compact label={nestedTitle(pathname)} fallback={headerBackFallback} />
              <span className="truncate font-display text-base font-semibold tracking-tight">
                {nestedTitle(pathname)}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleBrandTap}
              aria-label="Candid home"
              className="flex items-center gap-2 md:hidden"
            >
              <CandidBrand />
            </button>
          )}
          {headerBack ? (
            <div className="ml-2 hidden min-w-0 items-center gap-2 border-l border-border pl-3 md:flex">
              <BackButton compact label={nestedTitle(pathname)} fallback={headerBackFallback} />
              <span className="truncate text-xs font-medium text-muted-foreground">
                {nestedTitle(pathname)}
              </span>
            </div>
          ) : null}

          {pathname === "/" || companyGroupSlug ? (
            <>
              {companyWorkspaces.length ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="Switch workspace"
                      className="ml-6 hidden h-9 w-[200px] shrink-0 items-center gap-2 rounded-[0.3rem] border border-border bg-card px-3 text-xs text-muted-foreground transition hover:border-primary/40 hover:text-foreground xl:flex"
                    >
                      {currentWorkspace ? (
                        <Building2 className="size-4 shrink-0 text-primary" />
                      ) : (
                        <Globe2 className="size-4 shrink-0 text-primary" />
                      )}
                      <span className="min-w-0 flex-1 truncate text-left">
                        {currentWorkspace?.name ?? "Community"}
                      </span>
                      <ChevronDown className="size-4 shrink-0" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-64 rounded-[0.3rem] p-1.5">
                    <DropdownMenuLabel className="px-3 py-2 text-xs text-muted-foreground">
                      Switch workspace
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link to="/" className="min-h-10 cursor-pointer rounded-[0.3rem]">
                        <Globe2 className="size-4 text-primary" />
                        <span className="flex-1">Community</span>
                        {!currentWorkspace ? (
                          <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
                        ) : null}
                      </Link>
                    </DropdownMenuItem>
                    {companyWorkspaces.map((workspace) => (
                      <DropdownMenuItem key={workspace.company_id} asChild>
                        <Link
                          to="/company-groups/$slug"
                          params={{ slug: workspace.slug }}
                          className="min-h-10 cursor-pointer rounded-[0.3rem]"
                        >
                          <Building2 className="size-4 text-primary" />
                          <span className="flex-1 truncate">{workspace.name}</span>
                          {currentWorkspace?.company_id === workspace.company_id ? (
                            <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
                          ) : null}
                        </Link>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              <div className="relative ml-auto hidden h-9 w-[min(430px,30vw)] min-w-0 shrink items-center gap-2 rounded-[0.3rem] border border-border bg-card px-3 text-xs text-muted-foreground transition focus-within:border-primary/60 xl:flex">
                <Search className="size-4 shrink-0" />
                <input
                  id="top-feed-search"
                  type="search"
                  value={feedSearchText}
                  onChange={(event) => {
                    const value = event.target.value;
                    setFeedSearchText(value);
                    window.dispatchEvent(new CustomEvent("candid:feed-search", { detail: value }));
                  }}
                  placeholder="Search stories, companies, topics…"
                  aria-label="Search stories, companies, and topics in the feed"
                  className="h-full min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground"
                />
              </div>
            </>
          ) : null}

          <div className="ml-auto flex items-center gap-1 sm:gap-2 xl:gap-3">
            <button
              type="button"
              onClick={toggleMessages}
              aria-label="Toggle messages"
              className={cn(
                "relative inline-flex size-9 items-center justify-center rounded-[0.3rem] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground",
                messagesVisible && "bg-secondary text-foreground",
              )}
            >
              <MessagesSquare className="size-4" />
              {(messageState?.unread ?? 0) > 0 ? <Count value={messageState!.unread} /> : null}
            </button>
            <button
              type="button"
              onClick={focusFeedSearch}
              aria-label="Search Candid"
              className={cn(
                "inline-flex size-9 items-center justify-center rounded-[0.3rem] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground",
                pathname === "/" && "xl:hidden",
              )}
            >
              <Search className="size-4" />
            </button>
            {user ? (
              <Link
                to="/billing"
                aria-label="Membership"
                title="Membership"
                className={cn(
                  "inline-flex size-9 items-center justify-center rounded-[0.3rem] text-muted-foreground transition-colors hover:bg-secondary hover:text-primary",
                  pathname.startsWith("/billing") && "bg-secondary text-primary",
                  pathname === "/" && "xl:hidden",
                )}
              >
                <Gem className="size-4" />
              </Link>
            ) : null}
            <button
              type="button"
              onClick={toggleNotifications}
              aria-label="Toggle notifications"
              className="relative inline-flex size-9 items-center justify-center rounded-[0.3rem] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <Bell className="size-4" />
              {unread > 0 ? <Count value={unread} /> : null}
            </button>
            <ThemeToggle />
            <Button
              asChild
              size="sm"
              className="glow-primary hidden sm:inline-flex xl:h-9 xl:rounded-[0.3rem] xl:px-4 xl:text-xs"
            >
              <Link to="/post">
                <PenLine className="size-4" /> Post a story
              </Link>
            </Button>
            {user ? (
              <DropdownMenu open={userMenuOpen} onOpenChange={setUserMenuOpen}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Open account menu"
                    aria-expanded={userMenuOpen}
                    className="hidden rounded-[0.3rem] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring xl:block"
                  >
                    <ProfileAvatar
                      photoUrl={accountProfile?.photoUrl}
                      initials={userInitials}
                      className="size-9 rounded-[0.3rem] border border-border"
                    />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  sideOffset={8}
                  className={cn(
                    "z-[120] w-56 rounded-[0.3rem] p-1.5 text-xs shadow-2xl",
                    splitChromeRoute && "dark",
                  )}
                >
                  <DropdownMenuItem
                    asChild
                    className="min-h-9 cursor-pointer rounded-[0.3rem] px-3"
                  >
                    <Link to="/profile">
                      <UserRound className="size-4" /> Profile
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    asChild
                    className="min-h-9 cursor-pointer rounded-[0.3rem] px-3"
                  >
                    <Link to="/settings">
                      <Settings className="size-4" /> Settings
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    asChild
                    className="min-h-9 cursor-pointer rounded-[0.3rem] px-3"
                  >
                    <Link to="/billing">
                      <Wallet className="size-4" /> Billing &amp; packages
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    asChild
                    className="min-h-9 cursor-pointer rounded-[0.3rem] px-3"
                  >
                    <a href="/downloads/candid.apk" download="candid.apk">
                      <Smartphone className="size-4" /> Download Candid for Android
                    </a>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={handleLeave}
                    className="min-h-9 cursor-pointer rounded-[0.3rem] px-3 text-destructive focus:text-destructive"
                  >
                    <LogOut className="size-4" /> Log out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {!user ? (
              <Button asChild variant="ghost" size="sm">
                <Link to="/auth">Sign in</Link>
              </Button>
            ) : null}
          </div>
        </div>
        {companySetupRoute ? (
          <div className="ml-auto flex h-16 items-center justify-end gap-2 px-4 md:hidden">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => {
                setRememberChoice(false);
                setConfirmSignOut(true);
              }}
              aria-label="Sign out"
              title="Sign out"
              className="inline-flex size-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        ) : null}
      </header>

      <div
        className={cn(
          "relative",
          !fullscreenRoute &&
            pathname !== "/post" &&
            pathname !== "/profile" &&
            !pathname.startsWith("/u/") &&
            !pathname.startsWith("/stories/") &&
            (directConversationRoute
              ? "w-full md:app-shell"
              : pathname === "/my-contributions"
                ? "w-full"
                : pathname === "/"
                  ? "w-full"
                  : "app-shell"),
        )}
      >
        <aside
          className={cn(
            "fixed bottom-0 left-0 z-30 hidden w-72 flex-col border-r border-border bg-card/95 px-4 pb-4 pt-6 shadow-sm backdrop-blur md:flex xl:w-[228px] xl:px-4 xl:pb-4 xl:pt-7",
            "top-16 xl:top-[70px]",
            standaloneDesktopRoute && "md:hidden",
            companyProfileRoute && "md:hidden",
          )}
        >
          {storyId ? (
            <nav
              className="min-h-0 flex-1 space-y-6 overflow-y-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              aria-label="Story context navigation"
            >
              <div className="px-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
                  Story workspace
                </p>
                <p className="mt-2 line-clamp-2 font-display text-sm font-semibold text-foreground">
                  {storyContext?.story?.title || "Story details"}
                </p>
                <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                  Explore the employer and join the conversation.
                </p>
              </div>

              <div className="space-y-1">
                <a
                  href="#story-top"
                  className="flex min-h-10 items-center gap-2 rounded-xl bg-primary/10 px-3 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
                >
                  <BookOpen className="size-4" /> Story overview
                </a>
                <a
                  href="#story-comments"
                  className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <MessageSquareText className="size-4" />
                  Join the discussion
                  {typeof storyContext?.story?.comment_count === "number" ? (
                    <span className="ml-auto rounded-full bg-secondary px-2 py-0.5 text-[10px]">
                      {storyContext.story.comment_count}
                    </span>
                  ) : null}
                </a>
              </div>

              {storyContext?.story ? (
                <>
                  {storyContext.story.company_name ? (
                    <div className="rounded-2xl border border-border/80 bg-secondary/30 p-3.5">
                      <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                        Employer
                      </p>
                      {storyContext.story.company_slug ? (
                        <Link
                          to="/companies/$slug"
                          params={{ slug: storyContext.story.company_slug }}
                          className="flex items-center gap-2 text-sm font-semibold text-foreground transition-colors hover:text-primary"
                        >
                          <Building2 className="size-4 shrink-0 text-primary" />
                          <span className="min-w-0 truncate">{storyContext.story.company_name}</span>
                          {storyContext.story.company_verified ? <CompanyVerifiedBadge /> : null}
                        </Link>
                      ) : (
                        <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                          <Building2 className="size-4 shrink-0 text-primary" />
                          <span className="truncate">{storyContext.story.company_name}</span>
                        </p>
                      )}
                      <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
                        {[storyContext.story.industry, storyContext.story.county].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  ) : null}

                  {storyContext.story.reasons?.length ? (
                    <div>
                      <p className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                        Story themes
                      </p>
                      <div className="flex flex-wrap gap-1.5 px-1">
                        {storyContext.story.reasons.slice(0, 5).map((reason) => (
                          <span
                            key={reason}
                            className="rounded-full border border-primary/20 bg-primary/[.06] px-2.5 py-1 text-[10px] text-primary"
                          >
                            {reason}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </>
              ) : storyContextError ? (
                <div className="border-y border-border/70 px-2 py-4">
                  <p className="text-xs font-medium text-foreground">Story context unavailable</p>
                  <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                    Return to the story to refresh its details.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 px-1" aria-label="Loading story context">
                  <div className="h-20 animate-pulse rounded-2xl bg-secondary/60" />
                  <div className="h-12 animate-pulse rounded-xl bg-secondary/60" />
                </div>
              )}

              <Link
                to="/"
                className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <Compass className="size-4" /> Browse all stories
              </Link>
            </nav>
          ) : profileUsername ? (
            <nav
              className="min-h-0 flex-1 space-y-6 overflow-y-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              aria-label="Member profile navigation"
            >
              <div className="px-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
                  Member profile
                </p>
                <p className="mt-2 font-display text-base font-semibold text-foreground">
                  @{profileContext?.username || profileUsername}
                </p>
                <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                  {profileContext?.official
                    ? "Official Candid account"
                    : profileContext?.role_label || "Workplace voice on Candid"}
                </p>
              </div>

              {profileContext ? (
                <div className="rounded-2xl border border-border/80 bg-secondary/35 p-3.5">
                  <div className="flex items-center gap-3">
                    <ProfileAvatar
                      photoUrl={profileContext.photo_url}
                      initials={profileContext.username.slice(0, 2)}
                      className="size-11 shrink-0 border border-border"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1 truncate text-sm font-semibold">
                        @{profileContext.username}
                        {profileContext.verified ? (
                          <MembershipBadge
                            tier={profileContext.membership_tier}
                            official={profileContext.official}
                            className="size-4"
                          />
                        ) : null}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {profileContext.county || "Kenya"}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-3 divide-x divide-border/70 border-t border-border/70 pt-3 text-center">
                    <div className="px-1">
                      <p className="text-sm font-semibold">{Number(profileContext.followers ?? 0).toLocaleString()}</p>
                      <p className="mt-0.5 text-[9px] uppercase tracking-wide text-muted-foreground">Followers</p>
                    </div>
                    <div className="px-1">
                      <p className="text-sm font-semibold">{Number(profileContext.contributions?.stories ?? 0).toLocaleString()}</p>
                      <p className="mt-0.5 text-[9px] uppercase tracking-wide text-muted-foreground">Stories</p>
                    </div>
                    <div className="px-1">
                      <p className="text-sm font-semibold">{Number(profileContext.contributions?.comments ?? 0).toLocaleString()}</p>
                      <p className="mt-0.5 text-[9px] uppercase tracking-wide text-muted-foreground">Comments</p>
                    </div>
                  </div>
                </div>
              ) : profileContextError ? (
                <div className="border-y border-border/70 px-2 py-4">
                  <p className="text-xs font-medium text-foreground">Profile context unavailable</p>
                  <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                    Try reloading the profile to refresh its details.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 px-1" aria-label="Loading profile context">
                  <div className="h-20 animate-pulse rounded-2xl bg-secondary/60" />
                  <div className="h-12 animate-pulse rounded-xl bg-secondary/60" />
                </div>
              )}

              <div className="space-y-1">
                <a
                  href="#profile-header"
                  className="flex min-h-10 items-center gap-2 rounded-xl bg-primary/10 px-3 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
                >
                  <UserRound className="size-4" /> Profile overview
                </a>
                <a
                  href="#profile-about"
                  className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <Globe2 className="size-4" /> About & connections
                </a>
                <a
                  href="#profile-stories"
                  className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <BookOpen className="size-4" /> Story activity
                  {profileContext?.contributions?.stories ? (
                    <span className="ml-auto rounded-full bg-secondary px-2 py-0.5 text-[10px]">
                      {Number(profileContext.contributions.stories).toLocaleString()}
                    </span>
                  ) : null}
                </a>
              </div>

              {profileContext?.isSelf ? (
                <div className="space-y-1 border-t border-border/70 pt-4">
                  <p className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Your account
                  </p>
                  <Link
                    to="/profile"
                    className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  >
                    <PenLine className="size-4" /> Edit profile
                  </Link>
                  <Link
                    to="/my-contributions"
                    className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  >
                    <MessagesSquare className="size-4" /> Manage contributions
                  </Link>
                </div>
              ) : null}

              <Link
                to="/"
                className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <Compass className="size-4" /> Browse the feed
              </Link>
            </nav>
          ) : companyWatchRoute ? (
            <nav
              className="min-h-0 flex-1 space-y-5 overflow-y-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              aria-label="Company radar navigation"
            >
              <div className="px-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Your workspace
                </p>
                <p className="mt-2 font-display text-sm font-semibold text-foreground">
                  Company radar
                </p>
                <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                  Private employer updates, all in one place.
                </p>
              </div>
              <div className="space-y-1">
                <Link
                  to="/companies/watched"
                  aria-current="page"
                  className="flex min-h-9 items-center gap-2 rounded-[0.3rem] bg-primary/10 px-2 text-xs font-medium text-primary"
                >
                  <Radar className="size-4" /> Your radar{" "}
                  <span className="ml-auto size-1.5 rounded-full bg-primary" />
                </Link>
                <Link
                  to="/companies"
                  className="flex min-h-9 items-center gap-2 rounded-[0.3rem] px-2 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <Building2 className="size-4" /> Company directory
                </Link>
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between px-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Popular employers
                  </p>
                  <BarChart3 className="size-3.5 text-primary" />
                </div>
                <div className="space-y-1">
                  {popularEmployers.map((company) => (
                    <Link
                      key={company.company_id}
                      to="/companies/$slug"
                      params={{ slug: company.slug! }}
                      className="group flex min-h-11 items-center gap-2 rounded-[0.3rem] px-2 py-1 transition-colors hover:bg-secondary"
                    >
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-[0.3rem] bg-secondary text-[10px] font-semibold text-primary">
                        {company.name?.slice(0, 1) ?? "C"}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium text-foreground group-hover:text-primary">
                          {company.name}
                        </span>
                        <span className="block truncate text-[10px] text-muted-foreground">
                          {company.industry || "Employer"} ·{" "}
                          {Number(company.story_count ?? 0).toLocaleString()} stories
                        </span>
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Your communities
                </p>
                <div className="space-y-1">
                  {companyWorkspaces.length ? (
                    companyWorkspaces.slice(0, 4).map((workspace) => (
                      <Link
                        key={workspace.company_id}
                        to="/company-groups/$slug"
                        params={{ slug: workspace.slug }}
                        className="flex min-h-8 items-center gap-2 rounded-[0.3rem] px-2 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                      >
                        <Hash className="size-3.5 text-primary" />
                        <span className="truncate">#{workspace.slug}</span>
                      </Link>
                    ))
                  ) : (
                    <Link
                      to="/companies"
                      className="flex min-h-8 items-center gap-2 rounded-[0.3rem] px-2 text-[11px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                    >
                      <Compass className="size-3.5 text-primary" /> Find a company community
                    </Link>
                  )}
                </div>
              </div>
              <div className="rounded-[0.3rem] border border-border/70 bg-secondary/30 p-3">
                <div className="flex items-center gap-2 text-[11px] font-semibold text-foreground">
                  <EyeOff className="size-3.5 text-primary" /> Radar is private
                </div>
                <p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">
                  Employers cannot see who tracks them. Alerts come only to you.
                </p>
              </div>
            </nav>
          ) : companyGroupSlug ? (
            <nav
              className="min-h-0 flex-1 space-y-6 overflow-y-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              aria-label="Company communities"
            >
              <div className="px-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Community space
                </p>
                <p className="mt-2 truncate font-display text-sm font-semibold text-foreground">
                  #{companyGroupSlug}
                </p>
                <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                  Workplace stories and conversations
                </p>
              </div>
              <div>
                <p className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Your groups
                </p>
                <div className="space-y-1">
                  {companyWorkspaces.length ? (
                    companyWorkspaces.slice(0, 5).map((workspace) => (
                      <Link
                        key={workspace.company_id}
                        to="/company-groups/$slug"
                        params={{ slug: workspace.slug }}
                        aria-current={workspace.slug === companyGroupSlug ? "page" : undefined}
                        className={cn(
                          "group flex min-h-9 items-center gap-2 rounded-[0.3rem] px-2 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground",
                          workspace.slug === companyGroupSlug &&
                            "bg-primary/10 font-medium text-primary",
                        )}
                      >
                        <Hash className="size-3.5 shrink-0" />
                        <span className="truncate">{workspace.name}</span>
                      </Link>
                    ))
                  ) : (
                    <div className="rounded-[0.3rem] bg-secondary/40 px-2.5 py-2 text-[11px] leading-4 text-muted-foreground">
                      Join a company group to keep it here.
                    </div>
                  )}
                </div>
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between px-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Explore groups
                  </p>
                  <Compass className="size-3.5 text-primary" />
                </div>
                <div className="space-y-1">
                  {suggestedGroups.map((company) => (
                    <Link
                      key={company.company_id}
                      to="/company-groups/$slug"
                      params={{ slug: company.slug! }}
                      className="group flex min-h-12 items-center gap-2 rounded-[0.3rem] px-2 py-1.5 transition-colors hover:bg-secondary"
                    >
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-[0.3rem] bg-primary/10 text-[10px] font-semibold text-primary">
                        {company.name?.slice(0, 1) ?? "#"}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium text-foreground group-hover:text-primary">
                          #{company.slug}
                        </span>
                        <span className="block truncate text-[10px] text-muted-foreground">
                          {company.industry || "Company group"} ·{" "}
                          {Number(company.story_count ?? 0).toLocaleString()} stories
                        </span>
                      </span>
                    </Link>
                  ))}
                </div>
                <Link
                  to="/companies"
                  className="mt-2 flex min-h-9 items-center gap-2 rounded-[0.3rem] px-2 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
                >
                  <Building2 className="size-3.5" /> Browse company directory
                </Link>
              </div>
            </nav>
          ) : (
            <nav className="space-y-7" aria-label="Main navigation">
              <div>
                <p className="mb-2 px-3 text-sm font-semibold uppercase text-muted-foreground xl:mb-2 xl:px-3 xl:text-[10px] xl:tracking-[0.12em]">
                  Workspace
                </p>
                <div className="space-y-1">
                  {primaryNav.map((item) => (
                    <SidebarLink
                      key={item.to}
                      item={item}
                      active={
                        item.to === "/companies"
                          ? pathname.startsWith(item.to)
                          : pathname === item.to
                      }
                    />
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 px-3 text-xs font-semibold uppercase text-muted-foreground xl:mb-2 xl:px-3 xl:text-[10px] xl:tracking-[0.12em]">
                  Explore
                </p>
                <div className="space-y-1">
                  {exploreNav.map((item) => (
                    <SidebarLink key={item.to} item={item} active={pathname === item.to} />
                  ))}
                </div>
              </div>
            </nav>
          )}
          <div className="my-5 border-t border-border xl:my-7" />
          <div className="mt-auto space-y-3">
            <Link
              to="/support"
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground xl:min-h-9 xl:gap-2 xl:rounded-[0.3rem] xl:px-2 xl:text-sm",
                pathname === "/support" && "bg-secondary text-foreground",
              )}
            >
              <Headset className="size-5" />
              Help &amp; support
            </Link>
            {user ? (
              <div className="relative xl:hidden">
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((current) => !current)}
                  aria-expanded={userMenuOpen}
                  className="flex w-full items-center gap-3 rounded-2xl border border-border bg-secondary/45 p-2.5 text-left transition-colors hover:bg-secondary xl:rounded-none xl:border-x-0 xl:border-b-0 xl:border-t xl:bg-transparent xl:px-0 xl:pt-5 xl:hover:bg-transparent"
                >
                  <ProfileAvatar
                    photoUrl={accountProfile?.photoUrl}
                    initials={userInitials}
                    className="size-10 shrink-0 rounded-xl xl:size-12 xl:rounded-full"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-foreground xl:text-base">
                      {user.displayName || user.email || "My account"}
                    </div>
                    <div className="text-xs text-muted-foreground">Member account</div>
                  </div>
                  <ChevronDown
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground transition-transform",
                      userMenuOpen && "rotate-180",
                    )}
                  />
                </button>
                {userMenuOpen ? (
                  <div className="absolute bottom-full left-0 z-10 mb-2 w-full rounded-xl border border-border bg-popover p-1.5 text-sm shadow-2xl">
                    <a
                      href="/downloads/candid.apk"
                      download="candid.apk"
                      onClick={() => setUserMenuOpen(false)}
                      className="mb-1 flex w-full items-center gap-2 rounded-lg bg-primary px-3 py-2.5 text-left font-semibold text-primary-foreground shadow-[0_0_24px_hsl(var(--primary)/0.35)] transition hover:brightness-105"
                    >
                      <Smartphone className="size-4" /> Download Candid for Android
                    </a>
                    <Link
                      to="/profile"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-foreground hover:bg-secondary"
                    >
                      <UserRound className="size-4" /> Profile
                    </Link>
                    <Link
                      to="/settings"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-foreground hover:bg-secondary"
                    >
                      <Settings className="size-4" /> Settings
                    </Link>
                    <Link
                      to="/billing"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-foreground hover:bg-secondary"
                    >
                      <Wallet className="size-4" /> Billing &amp; packages
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        handleLeave();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-foreground hover:bg-secondary"
                    >
                      <LogOut className="size-4" /> Log out
                    </button>
                  </div>
                ) : null}
              </div>
            ) : (
              <Button asChild variant="outline" className="w-full justify-start">
                <Link to="/auth">Sign in</Link>
              </Button>
            )}
          </div>
        </aside>
        <main
          className={cn(
            "min-w-0",
            !standaloneDesktopRoute && "md:pb-10 md:pl-80 xl:pl-[250px]",
            companyProfileRoute && "md:pl-72",
            fullscreenRoute ||
              messagesInboxRoute ||
              pathname === "/post" ||
              pathname === "/company/setup" ||
              pathname === "/profile" ||
              pathname === "/settings" ||
              pathname === "/support" ||
              directConversationRoute
              ? "p-0 md:pb-0"
              : /^\/(companies|stories|u)\/[^/]+/.test(pathname)
                ? "pt-0 md:pt-6"
                : pathname === "/"
                  ? "pt-0 xl:pt-8"
                  : "pt-6",
            !fullscreenRoute &&
              pathname !== "/support" &&
              !messagesInboxRoute &&
              !directConversationRoute &&
              (showDock ? "pb-10" : "pb-10"),
            directConversationRoute &&
              "h-dvh overflow-hidden md:h-[calc(100dvh-4rem)] xl:h-auto xl:overflow-visible",
            standaloneDesktopRoute &&
              cn(
                "md:fixed md:inset-x-0 md:bottom-0 md:z-[90] md:overflow-y-auto md:bg-background md:p-0",
                authRoute ? "md:top-0 xl:top-0" : "md:top-16 xl:top-[70px]",
              ),
            pathname === "/onboarding" && "lg:overflow-hidden",
            pathname === "/profile" && "md:overflow-hidden",
            pathname === "/my-contributions" && "md:overflow-hidden",
          )}
        >
          <BiometricGate>{children}</BiometricGate>
        </main>

        {pathname === "/" ? (
          <footer className="border-t border-border px-4 py-6 text-center text-sm text-muted-foreground md:ml-80 xl:ml-[390px]">
            © 2026 Lusaa Limited. All rights reserved. v1.1
          </footer>
        ) : null}
      </div>
      <RightWorkspace
        open={messagePanelOpen}
        title="Messages"
        desktopOnly={Boolean(routeConversationId)}
        onClose={closeMessages}
      >
        <MessagesInbox onSelectConversation={selectConversation} />
      </RightWorkspace>
      <RightWorkspace
        open={messagePanelOpen && Boolean(activeConversationId)}
        title="Conversation"
        adjacent
        desktopOnly={Boolean(routeConversationId)}
        bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-4"
        onClose={closeConversation}
      >
        <MessagesThread id={decodeURIComponent(activeConversationId ?? "")} inSidebar />
      </RightWorkspace>
      {showDock ? (
        <MobileDock
          signedIn={Boolean(user)}
          userInitials={userInitials}
          photoUrl={accountProfile?.photoUrl}
          onLeave={handleLeave}
        />
      ) : null}
      <InstallBanner />
      <CallCenter />

      {isMobile ? (
        <Drawer open={confirmSignOut} onOpenChange={setConfirmSignOut}>
          <DrawerContent className="rounded-t-3xl px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <DrawerHeader className="text-left">
              <DrawerTitle>{canLock ? "Leaving for now?" : "Sign out of Candid?"}</DrawerTitle>
              <DrawerDescription>{canLock ? "" : ""}</DrawerDescription>
            </DrawerHeader>
            {canLock ? (
              <label className="flex items-start gap-2 px-4 py-2 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-[var(--primary)]"
                  checked={rememberChoice}
                  onChange={(event) => setRememberChoice(event.target.checked)}
                />
                Remember me.
              </label>
            ) : null}
            <div className="mt-2 flex flex-col gap-2">
              {canLock ? (
                <Button
                  className="min-h-12 w-full"
                  onClick={() => {
                    setConfirmSignOut(false);
                    if (rememberChoice) setPreference("sessionMemory", "lock");
                    requestLock();
                  }}
                >
                  Keep me signed in — just lock
                </Button>
              ) : null}
              <Button
                variant={canLock ? "outline" : "destructive"}
                className="min-h-12 w-full"
                onClick={() => {
                  setConfirmSignOut(false);
                  if (canLock && rememberChoice) setPreference("sessionMemory", "signout");
                  void signOut();
                }}
              >
                Sign out
              </Button>
              <Button
                variant="ghost"
                className="min-h-12 w-full"
                onClick={() => setConfirmSignOut(false)}
              >
                Stay here
              </Button>
            </div>
          </DrawerContent>
        </Drawer>
      ) : (
        <AlertDialog open={confirmSignOut} onOpenChange={setConfirmSignOut}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {canLock ? "Leaving for now?" : "Sign out of Candid?"}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {canLock
                  ? "You can stay signed in on this device and just lock Candid behind your fingerprint or face, or sign out completely."
                  : "You will need to sign in again to post stories, comment or vote."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {canLock ? (
              <label className="flex items-start gap-2 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-[var(--primary)]"
                  checked={rememberChoice}
                  onChange={(event) => setRememberChoice(event.target.checked)}
                />
                Remember what I choose and stop asking.
              </label>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel>Stay here</AlertDialogCancel>
              {canLock ? (
                <AlertDialogAction
                  onClick={() => {
                    setConfirmSignOut(false);
                    if (rememberChoice) setPreference("sessionMemory", "lock");
                    requestLock();
                  }}
                >
                  Keep me signed in — just lock
                </AlertDialogAction>
              ) : null}
              <AlertDialogAction
                className={canLock ? "bg-secondary text-foreground hover:bg-secondary/80" : ""}
                onClick={() => {
                  setConfirmSignOut(false);
                  if (canLock && rememberChoice) setPreference("sessionMemory", "signout");
                  void signOut();
                }}
              >
                Sign out
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

function CandidBrand() {
  return (
    <span className="inline-flex shrink-0 items-center gap-2" aria-hidden="true">
      <img src="/candid-logo-mark.png" alt="" className="h-9 w-8 object-contain" />
      <span className="font-display text-lg font-semibold tracking-tight text-foreground">
        Candi<span className="text-primary">d</span>
      </span>
    </span>
  );
}

function Count({ value }: { value: number }) {
  return (
    <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground">
      {value > 9 ? "9+" : value}
    </span>
  );
}
function SidebarLink({
  item,
  active,
}: {
  item: (typeof primaryNav)[number] | (typeof exploreNav)[number];
  active: boolean;
}) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex min-h-12 items-center gap-3 rounded-xl px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground xl:min-h-11 xl:gap-2 xl:rounded-[0.3rem] xl:px-2 xl:py-1 xl:text-sm",
        active && "bg-primary/10 text-primary shadow-none ring-0",
      )}
    >
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors xl:size-6 xl:rounded-none xl:bg-transparent",
          active
            ? "bg-primary text-primary-foreground xl:bg-transparent xl:text-primary"
            : "bg-secondary/70 text-muted-foreground group-hover:text-foreground xl:bg-transparent",
        )}
      >
        <Icon className="size-5 xl:size-4" />
      </span>
      <span className="truncate">{item.label}</span>
      {active ? <span className="ml-auto hidden size-2 rounded-full bg-primary xl:block" /> : null}
    </Link>
  );
}
function RightWorkspace({
  open,
  title,
  onClose,
  children,
  adjacent = false,
  desktopOnly = false,
  bodyClassName,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  adjacent?: boolean;
  desktopOnly?: boolean;
  bodyClassName?: string;
}) {
  if (!open) return null;
  return (
    <aside
      style={adjacent ? { right: "32rem" } : undefined}
      className={cn(
        "fixed inset-y-0 right-0 z-[90] hidden w-[32rem] animate-[desktop-drawer-in_220ms_cubic-bezier(0.16,1,0.3,1)] overflow-hidden border-l border-border bg-background md:flex md:flex-col",
        desktopOnly && "md:hidden xl:flex",
      )}
    >
      <header className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label={`Close ${title}`}>
          <X className="size-4" />
        </Button>
      </header>
      <div data-messages-scroll className={cn("min-h-0 flex-1 overflow-y-auto p-5", bodyClassName)}>
        {children}
      </div>
    </aside>
  );
}
