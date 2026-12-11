import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion } from "motion/react";
import type { User } from "firebase/auth";
import { EmailAuthProvider, linkWithCredential } from "firebase/auth";
import { ChevronRight, Fingerprint, EyeOff, Gem, RotateCcw, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { PrivacySettings } from "@/components/site/privacy-settings";
import { AccountDataExport } from "@/components/site/account-data-export";
import { AccountLifecycleSettings } from "@/components/site/account-lifecycle-settings";
import { useAuth } from "@/hooks/useAuth";
import { notify } from "@/lib/notifications-store";
import { setPreference, usePreferences } from "@/lib/preferences";
import {
  clearCredentials,
  getCredentials,
  hasCredentialFor,
  isPlatformAuthenticatorAvailable,
  registerBiometric,
} from "@/lib/biometrics";
import { cn } from "@/lib/utils";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { claimOfficialCandidAccount, getOnboardingState } from "@/lib/onboarding.functions";
import { ProfilePhotoPicker } from "@/components/site/profile-photo";
import { SplitVisualPanel } from "@/components/site/split-visual-panel";
import { getMyFeedPreferences, updateFeedPreference } from "@/lib/social.functions";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings | Candid" },
      { name: "description", content: "Manage your Candid account, privacy and preferences." },
      { property: "og:title", content: "Settings | Candid" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { user } = useAuth();
  const prefs = usePreferences();
  const queryClient = useQueryClient();
  const [bioAvailable, setBioAvailable] = useState(false);
  const [enrolled, setEnrolled] = useState(false);
  const [notInterestedOpen, setNotInterestedOpen] = useState(false);
  const [claimingCandid, setClaimingCandid] = useState(false);
  const fetchProfile = useServerFn(getOnboardingState);
  const claimCandidAccount = useServerFn(claimOfficialCandidAccount);
  const readFeedPreferences = useServerFn(getMyFeedPreferences);
  const changeFeedPreference = useServerFn(updateFeedPreference);
  const profile = useQuery({
    queryKey: ["onboarding-state", user?.uid ?? null],
    queryFn: () => fetchProfile(),
    enabled: Boolean(user),
  });
  const feedPreferences = useQuery({
    queryKey: ["feed-preferences", user?.uid ?? null],
    queryFn: () => readFeedPreferences(),
    enabled: Boolean(user),
  });

  async function restoreFeedItem(item: NonNullable<typeof feedPreferences.data>[number]) {
    if (!user) return;
    try {
      const items = await changeFeedPreference({
        data: { kind: item.kind, target_id: item.target_id, hidden: false },
      });
      queryClient.setQueryData(["feed-preferences", user.uid], items);
      void queryClient.invalidateQueries({ queryKey: ["story-pages", user.uid] });
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Could not restore this feed content.");
    }
  }

  useEffect(() => {
    void isPlatformAuthenticatorAvailable().then(setBioAvailable);
    setEnrolled(user ? hasCredentialFor(user.uid) : false);
  }, [user]);

  async function toggleBiometric(next: boolean) {
    if (!user) return;
    if (!next) {
      clearCredentials();
      setEnrolled(false);
      setPreference("biometricUnlock", false);
      return;
    }
    try {
      await registerBiometric(user.uid, user.email ?? "Candid user");
      setEnrolled(true);
      setPreference("biometricUnlock", true);
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Could not enable biometric unlock");
    }
  }

  const notInterestedContent = (
    <>
      {feedPreferences.isLoading ? (
        <p className="p-4 text-sm text-muted-foreground">Loading preferences…</p>
      ) : feedPreferences.data?.length ? (
        <ul className="divide-y divide-border/70">
          {feedPreferences.data.map((item) => (
            <li
              key={`${item.kind}:${item.target_id}`}
              className="flex items-center gap-3 px-4 py-3"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                <EyeOff className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{item.label}</span>
                <span className="block text-xs text-muted-foreground">
                  {item.kind === "story"
                    ? "Hidden post"
                    : item.kind === "author"
                      ? "Muted account"
                      : "Muted employer"}
                </span>
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void restoreFeedItem(item)}
              >
                <RotateCcw className="size-4" /> Show again
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <section className="flex flex-col items-center px-6 py-12 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">
            <EyeOff className="size-5" />
          </span>
          <h3 className="mt-4 text-sm font-semibold">Nothing hidden right now</h3>
          <p className="mt-1 max-w-xs text-sm text-muted-foreground">
            Posts, accounts and employers you hide will appear here so you can restore them anytime.
          </p>
        </section>
      )}
    </>
  );

  return (
    <div className="split-page-root settings-page">
      <div className="split-page-grid">
        <div className="settings-visual-panel">
          <SplitVisualPanel
            eyebrow="Your space, your rules"
            title="Set Candid up the way you work."
            description="Your privacy, appearance, notifications and account access live here."
            titleLevel={1}
          />
        </div>

        <section className="split-page-content min-h-0 px-4 pb-16 pt-3 sm:px-10 md:h-full md:px-8 md:pb-10 md:pt-8 lg:px-10 xl:px-12 xl:pt-6">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="settings-content relative mx-auto w-full max-w-4xl space-y-5 md:space-y-5 xl:max-w-[1120px] xl:space-y-5 xl:[&_p]:text-xs xl:[&_p]:leading-5 xl:[&_span]:text-xs xl:[&_button]:text-xs xl:[&_label]:text-xs xl:[&_h2]:text-sm xl:[&_h3]:text-xs xl:[&_.rounded-xl]:rounded-[0.3rem] xl:[&_.rounded-2xl]:rounded-[0.3rem] xl:[&_.rounded-3xl]:rounded-[0.3rem] xl:[&_.rounded-lg]:rounded-[0.3rem] xl:[&_.p-4]:p-3 xl:[&_.px-4]:px-3 xl:[&_.py-4]:py-3 xl:[&_.py-12]:py-6"
          >
            <header className="hidden border-b border-border pb-4 xl:block">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">
                Account
              </p>
              <h1 className="mt-1 font-display text-xl font-semibold tracking-tight">Settings</h1>
              <p className="mt-1 text-xs text-muted-foreground">
                Manage your account, privacy, and preferences.
              </p>
            </header>
            {user ? (
              <Link
                to="/billing"
                aria-label="Membership"
                title="Membership"
                className="absolute right-0 top-0 hidden size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-primary transition-colors hover:bg-primary/10 md:inline-flex xl:hidden"
              >
                <Gem className="size-5" />
              </Link>
            ) : null}

            {user ? (
              <>
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, ease: "easeOut", delay: 0.05 }}
                  className="overflow-hidden rounded-3xl border border-border/50 bg-card/40 md:hidden"
                >
                  <div className="flex items-center gap-4 p-4">
                    <ProfilePhotoPicker
                      avatarOnly
                      photoUrl={profile.data?.photoUrl}
                      initials={(
                        profile.data?.username?.[0] ??
                        user.email?.[0] ??
                        "U"
                      ).toUpperCase()}
                      avatarClassName="size-16 border border-border"
                      onSaved={(photoUrl) => {
                        queryClient.setQueryData(
                          ["onboarding-state", user.uid],
                          (previous: unknown) =>
                            previous && typeof previous === "object"
                              ? { ...previous, photoUrl }
                              : previous,
                        );
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-[15px] font-semibold tracking-tight">
                        {profile.data?.username
                          ? `@${profile.data.username}`
                          : user.displayName || "Your account"}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">{user.email}</p>
                    </div>
                    <AccountLifecycleSettings />
                  </div>
                  <div className="grid grid-cols-2 divide-x divide-border/50 border-t border-border/50">
                    <Link
                      to="/profile"
                      className="flex items-center justify-center gap-2 py-3 text-sm font-medium text-muted-foreground transition-colors active:bg-secondary/60"
                    >
                      <UserRound className="size-4" /> Profile
                    </Link>
                    <Link
                      to="/billing"
                      className="flex items-center justify-center gap-2 py-3 text-sm font-medium text-muted-foreground transition-colors active:bg-secondary/60"
                    >
                      <Gem className="size-4" /> Membership
                    </Link>
                  </div>
                </motion.div>
                <div className="hidden md:block">
                  <SettingsGroup title="Your profile">
                    <div className="flex items-center justify-between gap-4 p-4">
                      <ProfilePhotoPicker
                        compact
                        photoUrl={profile.data?.photoUrl}
                        initials={(
                          profile.data?.username?.[0] ??
                          user.email?.[0] ??
                          "U"
                        ).toUpperCase()}
                        onSaved={(photoUrl) => {
                          queryClient.setQueryData(
                            ["onboarding-state", user.uid],
                            (previous: unknown) =>
                              previous && typeof previous === "object"
                                ? { ...previous, photoUrl }
                                : previous,
                          );
                        }}
                      />
                      <AccountLifecycleSettings />
                    </div>
                  </SettingsGroup>
                </div>
              </>
            ) : null}

            {profile.data?.canClaimOfficialAccount && profile.data?.accountType !== "official" ? (
              <SettingsGroup title="Official Candid account">
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-medium">Use this login for @candid</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      This verified account will become Candid’s official profile.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="shrink-0 rounded-xl"
                    disabled={claimingCandid}
                    onClick={() => {
                      if (!user) return;
                      const userId = user.uid;
                      setClaimingCandid(true);
                      void claimCandidAccount({ data: undefined })
                        .then(async () => {
                          await queryClient.invalidateQueries({
                            queryKey: ["onboarding-state", userId],
                          });
                          notify.success("This login is now the official @candid account.");
                        })
                        .catch((error: unknown) => {
                          notify.error(
                            error instanceof Error
                              ? error.message
                              : "Could not link the official Candid account.",
                          );
                        })
                        .finally(() => setClaimingCandid(false));
                    }}
                  >
                    {claimingCandid ? "Linking account…" : "Make this @candid"}
                  </Button>
                </div>
              </SettingsGroup>
            ) : null}

            <div className="space-y-5">
              <nav aria-label="Settings sections" className="hidden md:block">
                <div className="flex flex-wrap gap-2 border-b border-border pb-2">
                  <a
                    href="#security"
                    className="inline-flex min-h-9 items-center rounded-[0.3rem] border border-border/70 px-3 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:bg-secondary/60 hover:text-foreground"
                  >
                    Security
                  </a>
                  <a
                    href="#privacy"
                    className="inline-flex min-h-9 items-center rounded-[0.3rem] border border-border/70 px-3 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:bg-secondary/60 hover:text-foreground"
                  >
                    Privacy
                  </a>
                </div>
              </nav>
              <div className="w-full space-y-8 xl:space-y-5">
                <div id="security">
                  <div className="mt-4 xl:mt-0">
                    <SettingsGroup title="Security & access">
                      <ToggleRow
                        icon={<Fingerprint className="size-4" />}
                        title="Fingerprint / face unlock"
                        description={
                          !user
                            ? "Sign in first to set up biometric unlock."
                            : bioAvailable
                              ? "Unlock Candid on this device without typing your password."
                              : "This device has no browser supported biometric sensor."
                        }
                        checked={prefs.biometricUnlock && enrolled}
                        disabled={!user || !bioAvailable}
                        onCheckedChange={(next) => void toggleBiometric(next)}
                      />
                      {enrolled ? (
                        <p className="px-4 pb-3 text-xs text-muted-foreground">
                          Registered: {getCredentials()[0]?.label}
                        </p>
                      ) : null}
                    </SettingsGroup>
                  </div>
                  <div className="mt-4 xl:mt-3">
                    <SignInMethods user={user} />
                  </div>
                </div>

                <div id="privacy">
                  <h2 className="px-1.5 pb-0.5 pt-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground md:hidden">
                    Privacy &amp; data
                  </h2>
                  <div className="space-y-3 md:space-y-0">
                    <div className="md:hidden">
                      <div className="overflow-hidden rounded-2xl border border-border/50 bg-card/40">
                        <button
                          type="button"
                          onClick={() => setNotInterestedOpen(true)}
                          className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors active:bg-secondary/60"
                        >
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary/70 text-muted-foreground">
                            <EyeOff className="size-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium">Not interested</span>
                            <span className="mt-0.5 block text-xs text-muted-foreground">
                              Restore hidden posts and muted accounts
                            </span>
                          </span>
                          <ChevronRight className="size-4 text-muted-foreground" />
                        </button>
                      </div>
                      <Drawer open={notInterestedOpen} onOpenChange={setNotInterestedOpen}>
                        <DrawerContent className="h-[85dvh] max-h-[85dvh] rounded-t-3xl md:hidden">
                          <DrawerHeader className="shrink-0 text-left">
                            <DrawerTitle>Not interested</DrawerTitle>
                            <DrawerDescription>
                              Restore posts, accounts or employers you hid.
                            </DrawerDescription>
                          </DrawerHeader>
                          <div className="min-h-0 flex-1 overflow-y-auto pb-[max(2rem,env(safe-area-inset-bottom))]">
                            {notInterestedContent}
                          </div>
                        </DrawerContent>
                      </Drawer>
                    </div>
                    <div className="hidden md:block">
                      <SettingsGroup title="Not interested">{notInterestedContent}</SettingsGroup>
                    </div>
                    <PrivacySettings />
                    <AccountDataExport />
                  </div>
                </div>

                <Button asChild variant="outline" className="hidden w-full md:inline-flex">
                  <Link to="/profile">View profile</Link>
                </Button>
              </div>
            </div>
          </motion.div>
        </section>
      </div>
    </div>
  );
}

function SignInMethods({ user }: { user: User | null }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [passwordLinked, setPasswordLinked] = useState(() =>
    Boolean(
      user?.providerData.some((provider) => provider.providerId === EmailAuthProvider.PROVIDER_ID),
    ),
  );
  const accountEmail = user?.email ?? null;

  useEffect(() => {
    setPasswordLinked(
      Boolean(
        user?.providerData.some(
          (provider) => provider.providerId === EmailAuthProvider.PROVIDER_ID,
        ),
      ),
    );
  }, [user]);

  // Keep the password setup available to legacy accounts without a password;
  // accounts already using email/password do not need a redundant settings panel.
  if (!user || passwordLinked) return null;

  async function addPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !accountEmail || password.length < 8) return;
    setBusy(true);
    try {
      const credential = EmailAuthProvider.credential(accountEmail, password);
      const result = await linkWithCredential(user, credential);
      if (
        !result.user.providerData.some((item) => item.providerId === EmailAuthProvider.PROVIDER_ID)
      ) {
        throw new Error("Could not enable email and password sign-in for this account.");
      }
      setPasswordLinked(true);
      setPassword("");
    } catch (error) {
      notify.error(signInMethodError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsGroup title="Sign-in methods">
      {!user ? (
        <p className="p-4 text-sm text-muted-foreground">
          Sign in to manage email and password access.
        </p>
      ) : (
        <div className="space-y-4 p-4 xl:space-y-3 xl:p-3">
          <p className="text-sm text-muted-foreground">
            Add a password to sign in with your email address.
          </p>
          <div>
            <p className="text-sm font-medium">Email and password</p>
            {passwordLinked ? (
              <p className="mt-1 text-xs text-muted-foreground">Connected to this account</p>
            ) : accountEmail ? (
              <form onSubmit={addPassword} className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Create a password (8+ characters)"
                  aria-label="Create a password"
                  className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring xl:h-8 xl:rounded-[0.3rem] xl:text-xs"
                />
                <Button type="submit" variant="outline" size="sm" disabled={busy}>
                  Add password
                </Button>
              </form>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">
                This account has no email address. Contact Candid support to update it before
                setting a password.
              </p>
            )}
          </div>
        </div>
      )}
    </SettingsGroup>
  );
}

function signInMethodErrorCode(error: unknown) {
  return error && typeof error === "object" && "code" in error
    ? String((error as { code?: unknown }).code ?? "")
    : "";
}

function signInMethodError(error: unknown) {
  const code = signInMethodErrorCode(error);
  if (code === "auth/credential-already-in-use" || code === "auth/email-already-in-use") {
    return "That sign-in method belongs to another Candid account. Sign in to the account you want to keep; accounts are not merged automatically.";
  }
  if (code === "auth/provider-already-linked") return "This sign-in method is already connected.";
  if (code === "auth/requires-recent-login") {
    return "For security, sign out and sign back in before changing sign-in methods.";
  }
  return error instanceof Error ? error.message : "Could not update sign-in methods.";
}

function SettingsGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5 xl:space-y-1.5">
      <h3 className="px-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground xl:px-1 xl:text-[10px] xl:tracking-[0.12em]">
        {title}
      </h3>
      <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/50 bg-card/40 md:divide-border md:rounded-lg md:border md:border-border md:bg-card xl:rounded-[0.3rem] xl:border-border xl:bg-card/70">
        {children}
      </div>
    </section>
  );
}

function Row({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex w-full min-w-0 items-center gap-3 p-4 md:p-4 xl:gap-2 xl:p-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary/70 text-muted-foreground md:rounded-lg md:bg-secondary xl:size-8 xl:rounded-[0.3rem]">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium xl:text-xs">{title}</p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}

function ToggleRow({
  checked,
  onCheckedChange,
  disabled,
  ...row
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      className={cn(
        "flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-secondary/40 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent xl:rounded-[0.3rem] xl:p-0",
      )}
      disabled={disabled}
      aria-pressed={checked}
      onClick={() => onCheckedChange(!checked)}
    >
      <Row {...row}>
        <Switch checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
      </Row>
    </button>
  );
}

function ActionRow({
  actionLabel,
  onClick,
  destructive,
  ...row
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel: string;
  destructive?: boolean;
  onClick: () => void;
}) {
  return (
    <Row {...row}>
      <Button
        size="sm"
        variant="outline"
        className={cn(destructive && "text-destructive")}
        onClick={onClick}
      >
        {actionLabel}
      </Button>
    </Row>
  );
}
