import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { getFirebaseAuth, getFirestoreDb } from "@/lib/firebase.server";
import { DEFAULT_MEMBERSHIP, getEffectiveMembershipTier } from "@/lib/membership";

const welcomedUsers = new Set<string>();

/** Authentication for account setup and profile reads before email verification. */
export const requireOnboardingFirebaseAuth = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const authHeader = getRequest()?.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) throw new Error("Unauthorized: No Firebase bearer token provided");
    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) throw new Error("Unauthorized: Empty Firebase bearer token");

    const decoded = await getFirebaseAuth().verifyIdToken(token);
    if (!decoded.uid || !decoded.email) throw new Error("Unauthorized: Firebase account is missing an email address");

    const db = getFirestoreDb();
    const profileSnap = await db.collection("profiles").doc(decoded.uid).get();
    const profile = profileSnap.data() as {
      banned?: boolean;
      account_status?: string;
      investigation_hold?: boolean | { active?: boolean } | null;
    } | undefined;
    if (profile?.banned) throw new Error("This account has been restricted.");
    if (["deletion_pending", "deactivated", "deletion_in_progress"].includes(profile?.account_status ?? "")) {
      throw new Error("ACCOUNT_UNAVAILABLE");
    }
    const hold = profile?.investigation_hold;
    if (hold === true || (typeof hold === "object" && hold?.active)) {
      throw new Error("ACCOUNT_INVESTIGATION_HOLD");
    }

    return next({ context: { db, userId: decoded.uid, claims: decoded } });
  },
);

export const requireFirebaseAuth = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const request = getRequest();
    const authHeader = request?.headers.get("authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      throw new Error("Unauthorized: No Firebase bearer token provided");
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      throw new Error("Unauthorized: Empty Firebase bearer token");
    }

    const decoded = await getFirebaseAuth().verifyIdToken(token);
    if (!decoded.uid) {
      throw new Error("Unauthorized: Firebase token missing uid");
    }
    if (!decoded.email || decoded["email_verified"] !== true) {
      throw new Error("Email verification required. Open /verify-email to continue.");
    }

    const db = getFirestoreDb();
    const profile = await db.collection("profiles").doc(decoded.uid).get();
    const profileData = profile.data() as
      | {
          username?: string | null;
          banned?: boolean;
          investigation_hold?: boolean | { active?: boolean } | null;
          subscription_tier?: string;
          subscription_status?: string;
          subscription_source?: string;
          subscription_version?: number;
          account_status?: string;
        }
      | undefined;
    if (profileData?.banned) {
      throw new Error("This account has been restricted.");
    }
    if (profileData?.account_status === "deletion_pending" || profileData?.account_status === "deactivated" || profileData?.account_status === "deletion_in_progress") {
      throw new Error("ACCOUNT_UNAVAILABLE");
    }
    const investigationHold = profileData?.investigation_hold;
    if (
      investigationHold === true ||
      (typeof investigationHold === "object" && investigationHold?.active)
    ) {
      throw new Error("ACCOUNT_INVESTIGATION_HOLD");
    }
    if (!profileData?.subscription_tier || !profileData.subscription_status) {
      await db
        .collection("profiles")
        .doc(decoded.uid)
        .set(
          {
            id: decoded.uid,
            subscription_tier:
              profileData?.subscription_tier || DEFAULT_MEMBERSHIP.subscription_tier,
            subscription_status:
              profileData?.subscription_status || DEFAULT_MEMBERSHIP.subscription_status,
            subscription_provider: DEFAULT_MEMBERSHIP.subscription_provider,
            subscription_started_at: DEFAULT_MEMBERSHIP.subscription_started_at,
            subscription_period_ends_at: DEFAULT_MEMBERSHIP.subscription_period_ends_at,
            subscription_source:
              profileData?.subscription_source ??
              (profileData?.subscription_tier && profileData.subscription_tier !== "basic"
                ? "manual"
                : DEFAULT_MEMBERSHIP.subscription_source),
            subscription_version: profileData?.subscription_version ?? 0,
          },
          { merge: true },
        );
    }

    if (profileData?.username && !welcomedUsers.has(decoded.uid)) {
      try {
        const { ensureWelcomeMessage } = await import("@/lib/messaging.server");
        await ensureWelcomeMessage(decoded.uid);
        welcomedUsers.add(decoded.uid);
      } catch (error) {
        console.error("[welcome message] delivery deferred", error);
      }
    }

    return next({
      context: {
        db,
        userId: decoded.uid,
        claims: decoded,
      },
    });
  },
);

/** Verifies a Firebase session when present, while allowing anonymous public reads. */
export const optionalFirebaseAuth = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const request = getRequest();
    const authHeader = request?.headers.get("authorization");
    let userId: string | null = null;
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice("Bearer ".length).trim();
      if (token) {
        const decoded = await getFirebaseAuth().verifyIdToken(token);
        userId = decoded.uid || null;
      }
    }
    return next({ context: { userId } });
  },
);

/** Explicit marker for actions that publish or endorse community content. */
export const requireVerifiedFirebaseAuth = createMiddleware({ type: "function" })
  .middleware([requireFirebaseAuth])
  .server(async ({ next, context }) => {
    if (!context.claims.email || context.claims["email_verified"] !== true) {
      throw new Error("Verify your email before contributing. Open /verify-email to continue.");
    }

    return next();
  });

/** Applies the free company-account read-only boundary to community contributions. */
export const requireCommunityContributionAuth = createMiddleware({ type: "function" })
  .middleware([requireVerifiedFirebaseAuth])
  .server(async ({ next, context }) => {
    const snapshot = await context.db.collection("profiles").doc(context.userId).get();
    const profile = snapshot.data() as {
      account_type?: string;
      company_account_id?: string | null;
      company_account_status?: string | null;
      subscription_tier?: string;
      subscription_status?: string;
      subscription_source?: string;
      subscription_period_ends_at?: string | null;
    } | undefined;
    if (profile?.account_type === "company") {
      const verificationSnap = await context.db.collection("account_verifications").doc(context.userId).get();
      const verification = verificationSnap.data() as {
        account_type?: string;
        company_id?: string | null;
        owner_verified?: boolean;
        approval_status?: string;
      } | undefined;
      const companyId = profile.company_account_id;
      const companySnap = companyId
        ? await context.db.collection("companies").doc(companyId).get()
        : null;
      if (
        profile.company_account_status !== "verified" ||
        verification?.account_type !== "company" ||
        verification.company_id !== companyId ||
        verification.owner_verified !== true ||
        verification.approval_status !== "approved" ||
        !companySnap?.exists ||
        companySnap.get("claimed_by") !== context.userId
      ) {
        throw new Error("Company accounts need an approved company directory claim before they can contribute. Visit /company/setup to claim a page.");
      }
    }
    if (
      profile?.account_type === "company" &&
      getEffectiveMembershipTier(profile as Parameters<typeof getEffectiveMembershipTier>[0]) === "basic"
    ) {
      throw new Error("Free company accounts can read public Candid pages. Premium is required to contribute.");
    }
    return next();
  });
