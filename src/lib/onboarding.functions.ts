import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  canSelfSwitchMembership,
  DEFAULT_MEMBERSHIP,
  getEffectiveMembershipTier,
} from "./membership";
import {
  requireFirebaseAuth,
  requireOnboardingFirebaseAuth,
  requireVerifiedFirebaseAuth,
} from "@/integrations/firebase/auth-middleware";
import { isOfficialCandidEmail } from "./official-account";

const socialSchema = z
  .object({
    x: z.string().max(200).nullable().default(null),
    instagram: z.string().max(200).nullable().default(null),
    linkedin: z.string().max(200).nullable().default(null),
    tiktok: z.string().max(200).nullable().default(null),
    website: z.string().max(200).nullable().default(null),
  })
  .default({ x: null, instagram: null, linkedin: null, tiktok: null, website: null });

/** Current signed-in user's profile + whether onboarding is still required. */
export const getOnboardingState = createServerFn({ method: "POST" })
  .middleware([requireOnboardingFirebaseAuth])
  .handler(async ({ context }) => {
    const { readProfile } = await import("./onboarding.server");
    let profile = await readProfile(context.userId);
    const userEmail = context.claims.email?.trim().toLowerCase();
    const isVerifiedOfficial =
      context.claims["email_verified"] === true && isOfficialCandidEmail(userEmail);
    if (
      isVerifiedOfficial &&
      (profile?.account_type !== "official" ||
        profile.username !== "candid" ||
        profile.verified !== true ||
        profile.subscription_tier !== "premium" ||
        profile.subscription_source !== "complimentary")
    ) {
      const { claimOfficialCandidAccount } = await import("./onboarding.server");
      await claimOfficialCandidAccount(context.userId, userEmail!);
      profile = await readProfile(context.userId);
    }
    const companyProfile = (profile as (typeof profile & { company_profile?: { name?: string; country?: string; location?: string; industry?: string; website?: string; representative_name?: string; role_title?: string; logo_url?: string | null; cover_url?: string | null } }) | null)?.company_profile;
    const hasCompanySetupValue = (value: string | undefined) => typeof value === "string" && value.trim().length > 0;
    const companyOnboardingComplete = profile?.account_type !== "company" || Boolean(
      hasCompanySetupValue(companyProfile?.name) && hasCompanySetupValue(companyProfile?.country) &&
      hasCompanySetupValue(companyProfile?.location) && hasCompanySetupValue(companyProfile?.industry) &&
      hasCompanySetupValue(companyProfile?.representative_name) &&
      hasCompanySetupValue(companyProfile?.role_title),
    );
    const companyApplication = profile?.account_type === "company"
      ? await (await import("./company-groups.server")).getMyCompanyAccountApplication(context.userId)
      : null;
    return {
      needsOnboarding: !profile?.username,
      canClaimOfficialAccount: Boolean(
        isVerifiedOfficial,
      ),
      username: profile?.username ?? null,
      photoUrl: profile?.photo_url ?? null,
      coverUrl: profile?.cover_url ?? null,
      pinnedStoryIds: Array.isArray(profile?.pinned_story_ids) ? profile.pinned_story_ids : [],
      companyIds: await (await import("./company-groups.server")).readMyCompanyWorkHistory(context.userId),
      usernameChangedAt: profile?.username_changed_at ?? null,
      socials: profile?.socials ?? null,
      accountType: profile?.account_type ?? "unknown",
      companyOnboardingComplete,
      companyReviewStatus: companyApplication?.status ?? null,
      companyProfile: profile?.account_type === "company" ? {
        name: companyProfile?.name ?? "",
        country: companyProfile?.country ?? "Kenya",
        location: companyProfile?.location ?? "",
        industry: companyProfile?.industry ?? "",
        website: companyProfile?.website ?? "",
        representativeName: companyProfile?.representative_name ?? "",
        roleTitle: companyProfile?.role_title ?? "",
        logoUrl: companyProfile?.logo_url ?? null,
        coverUrl: companyProfile?.cover_url ?? null,
      } : null,
      investigationHold: (() => {
        const hold = profile?.investigation_hold;
        return hold === true || (typeof hold === "object" && hold?.active === true);
      })(),
      membership: {
        tier: getEffectiveMembershipTier(profile),
        assignedTier: profile?.subscription_tier ?? DEFAULT_MEMBERSHIP.subscription_tier,
        status: profile?.subscription_status ?? DEFAULT_MEMBERSHIP.subscription_status,
        source:
          profile?.subscription_source ??
          (profile?.subscription_tier && profile.subscription_tier !== "basic"
            ? "manual"
            : "default"),
        provider: profile?.subscription_provider ?? null,
        startedAt: profile?.subscription_started_at ?? null,
        periodEndsAt: profile?.subscription_period_ends_at ?? null,
        version: profile?.subscription_version ?? 0,
        switchUnlocked: canSelfSwitchMembership(profile),
      },
    };
  });

export const checkUsername = createServerFn({ method: "POST" })
  .middleware([requireFirebaseAuth])
  .validator((input: unknown) => z.object({ username: z.string().max(40) }).parse(input))
  .handler(async ({ data, context }) => {
    const { checkUsernameAvailability } = await import("./onboarding.server");
    return checkUsernameAvailability(data.username, context.userId);
  });

export const getUsernameSuggestions = createServerFn({ method: "POST" })
  .middleware([requireFirebaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        seed: z.string().max(40).default("candid"),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    const { suggestUsernames } = await import("./onboarding.server");
    return { suggestions: suggestUsernames(data.seed, 5) };
  });

export const completeOnboarding = createServerFn({ method: "POST" })
  .middleware([requireVerifiedFirebaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        username: z.string().max(40),
        socials: socialSchema,
        accountType: z.enum(["individual", "company"]).optional(),
        companyIds: z.array(z.string().min(1).max(120)).max(20).default([]),
        joinGroupIds: z.array(z.string().min(1).max(120)).max(20).default([]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { claimUsername } = await import("./onboarding.server");
    return claimUsername(context.userId, data.username, data.socials, {
      ...(data.accountType ? { accountType: data.accountType } : {}),
      companyIds: data.companyIds,
      joinGroupIds: data.joinGroupIds,
    });
  });

/** One-time, verified-email action that links the owner's login to @candid. */
export const claimOfficialCandidAccount = createServerFn({ method: "POST" })
  .middleware([requireVerifiedFirebaseAuth])
  .handler(async ({ context }) => {
    const email = String(context.claims.email ?? "");
    if (context.claims["email_verified"] !== true) {
      throw new Error("Verify the official Candid email before linking this account.");
    }
    const { claimOfficialCandidAccount: claim } = await import("./onboarding.server");
    return claim(context.userId, email);
  });

export const saveMyProfilePhoto = createServerFn({ method: "POST" })
  .middleware([requireFirebaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        photoUrl: z.string().min(1).max(2048),
        kind: z.enum(["avatar", "cover"]).default("avatar"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { saveProfilePhoto } = await import("./onboarding.server");
    return saveProfilePhoto(context.userId, data.photoUrl, data.kind);
  });

export const updateMyUsername = createServerFn({ method: "POST" })
  .middleware([requireFirebaseAuth])
  .validator((input: unknown) => z.object({ username: z.string().max(40) }).parse(input))
  .handler(async ({ data, context }) => {
    const { changeUsername } = await import("./onboarding.server");
    return changeUsername(context.userId, data.username);
  });

/**
 * Lets someone whose account type could never be classified tell us directly,
 * instead of being stuck as "unknown" forever.
 */
export const declareAccountType = createServerFn({ method: "POST" })
  .middleware([requireOnboardingFirebaseAuth])
  .validator((input: unknown) =>
    z.object({ accountType: z.enum(["individual", "company"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { setAccountType } = await import("./onboarding.server");
    return setAccountType(context.userId, data.accountType);
  });
