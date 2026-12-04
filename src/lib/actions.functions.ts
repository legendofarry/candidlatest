import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  requireFirebaseAuth,
  requireVerifiedFirebaseAuth,
  requireCommunityContributionAuth,
} from "@/integrations/firebase/auth-middleware";
import {
  generateId,
  queryFirst,
  type CompanyRecord,
  type ProfileRecord,
  type StoryRecord,
} from "./firebase-data.server";
import { getFirestoreDb } from "./firebase.server";
import { accountsBlockEachOther } from "./block.server";
import {
  getUserParticipatingCompanyIds,
  userParticipatedWithCompany,
} from "./company-participation.server";
import { FieldValue } from "./firestore-rest.server";
import { getEffectiveMembershipTier } from "./membership";
import { consumeMembershipQuota, getUserMembershipEntitlements } from "./membership.server";
import { isValidMapCoordinates } from "./map-location";
import { parseMapCoordinates } from "./map-location";
import {
  getCloudinaryEvidenceConfig,
  isAllowedEvidenceFormat,
  verifyCloudinaryUploadResponse,
} from "./cloudinary-evidence.server";

function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

function randomHandle() {
  const adjectives = ["Quiet", "Frank", "Steady", "Wary", "Bold", "Patient"];
  const roles = ["Analyst", "Agent", "Driver", "Teller", "Engineer", "Officer", "Clerk"];
  return `Anon ${adjectives[Math.floor(Math.random() * adjectives.length)]} ${
    roles[Math.floor(Math.random() * roles.length)]
  }`;
}

function validateEmployerName(value: string) {
  const name = value.trim();
  if (name.length < 2 || /^(n\/?a|none|unknown|not applicable|confidential)$/i.test(name)) {
    throw new Error("Enter the employer's name. Do not use N/A or a placeholder.");
  }
}

/** Ensures the signed-in user has a public-facing profile handle. */
export const ensureProfile = createServerFn({ method: "POST" })
  .middleware([requireFirebaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ county: z.string().max(60).nullable().default(null) }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const db = context.db ?? getFirestoreDb();
    const existing = await queryFirst<ProfileRecord>("profiles", "id", context.userId);
    if (existing) return existing;

    const created: ProfileRecord = {
      id: context.userId,
      handle: randomHandle(),
      county: data.county,
      banned: false,
      created_at: new Date().toISOString(),
      role_label: null,
    };
    await db.collection("profiles").doc(context.userId).set(created);
    return created;
  });

export const findOrCreateCompany = createServerFn({ method: "POST" })
  .middleware([requireFirebaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().min(2).max(120),
        industry: z.string().max(80).nullable().default(null),
        county: z.string().max(60).nullable().default(null),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = context.db ?? getFirestoreDb();
    const clientCompany = (company: CompanyRecord) => ({
      id: company.id,
      slug: company.slug,
      name: company.name,
      industry: company.industry,
      county: company.county,
      verified: company.verified,
      aliases: company.aliases ?? [],
    });
    validateEmployerName(data.name);
    const { findKnownKenyanEmployer } = await import("./kenyan-employers");
    const knownEmployer = findKnownKenyanEmployer(data.name);
    const companyName = knownEmployer?.name ?? data.name.trim();
    const companyIndustry = knownEmployer?.industry ?? data.industry;
    const slug = slugify(companyName);
    if (!slug) throw new Error("Enter a valid employer name.");

    const { normalizeCompanyName } = await import("./company-match");
    const normalized = normalizeCompanyName(companyName);
    const indexId = slugify(normalized);
    const [slugMatch, indexSnap] = await Promise.all([
      queryFirst<CompanyRecord>("companies", "slug", slug),
      indexId ? db.collection("company_name_index").doc(indexId).get() : Promise.resolve(null),
    ]);
    const indexedCompanyId = indexSnap?.data()?.["company_id"];
    const indexedCompany =
      typeof indexedCompanyId === "string"
        ? await db.collection("companies").doc(indexedCompanyId).get()
        : null;
    const exact =
      slugMatch ??
      (indexedCompany?.exists
        ? ({ ...(indexedCompany.data() as CompanyRecord), id: indexedCompany.id } as CompanyRecord)
        : null);
    if (exact) {
      // Remember this alternate spelling so future matches resolve here.
      const originalAliases = exact.aliases ?? [];
      const aliases = new Set(originalAliases);
      const addCanonicalAlias = ![exact.name, ...aliases].some(
        (n) => n.toLowerCase() === companyName.toLowerCase(),
      );
      if (addCanonicalAlias) {
        aliases.add(companyName);
      }
      const patch: Partial<CompanyRecord> = {};
      if (knownEmployer && exact.is_public !== true) patch.is_public = true;
      if (knownEmployer && !exact.industry) patch.industry = companyIndustry;
      if (addCanonicalAlias) patch.aliases = [...aliases];
      if (Object.keys(patch).length) {
        await db.collection("companies").doc(exact.id).update(patch);
        Object.assign(exact, patch);
      }
      if (indexId) {
        const indexRef = db.collection("company_name_index").doc(indexId);
        try {
          await indexRef.create({
            company_id: exact.id,
            normalized_name: normalized,
            created_at: new Date().toISOString(),
          });
        } catch {
          /* another alias/index may already exist */
        }
      }
      return clientCompany(exact);
    }

    if (!indexId) throw new Error("Enter a valid employer name.");
    const indexRef = db.collection("company_name_index").doc(indexId);
    try {
      await indexRef.create({
        normalized_name: normalized,
        company_id: null,
        created_at: new Date().toISOString(),
      });
    } catch {
      const racedIndex = await indexRef.get();
      const racedCompanyId = (racedIndex.data() as { company_id?: string | null } | undefined)
        ?.company_id;
      if (racedCompanyId) {
        const racedCompany = await db.collection("companies").doc(racedCompanyId).get();
        if (racedCompany.exists) {
          const racedRecord = {
            ...(racedCompany.data() as CompanyRecord),
            id: racedCompany.id,
          };
          const knownPatch: Partial<CompanyRecord> = {};
          if (knownEmployer && racedRecord.is_public !== true) knownPatch.is_public = true;
          if (knownEmployer && !racedRecord.industry) knownPatch.industry = companyIndustry;
          if (Object.keys(knownPatch).length) {
            await racedCompany.ref.update(knownPatch);
            Object.assign(racedRecord, knownPatch);
          }
          return clientCompany(racedRecord);
        }
      }
      throw new Error("This employer is being added already. Try selecting it again in a moment.");
    }

    const created: CompanyRecord = {
      id: generateId(),
      slug,
      name: companyName,
      industry: companyIndustry,
      county: data.county,
      is_public: Boolean(knownEmployer),
      verified: false,
      created_at: new Date().toISOString(),
      aliases: [],
    };
    try {
      const batch = db.batch();
      batch.create(db.collection("companies").doc(created.id), created);
      batch.update(indexRef, { company_id: created.id });
      await batch.commit();
    } catch (error) {
      try {
        await indexRef.delete();
      } catch {
        /* retain any index that now points at a live company */
      }
      throw error;
    }

    if (!knownEmployer) {
      try {
        const { researchCompany } = await import("./ai.server");
        const profile = await researchCompany({
          name: created.name,
          industry: created.industry,
          county: created.county,
        });
        if (profile) {
          await db
            .collection("company_ai_profiles")
            .doc(created.id)
            .set({
              company_id: created.id,
              ...profile,
              generated_at: new Date().toISOString(),
              locked: false,
            });
        }
      } catch (error) {
        console.error("[findOrCreateCompany] research failed", error);
      }
    }

    return clientCompany(created);
  });

export const createStory = createServerFn({ method: "POST" })
  .middleware([requireCommunityContributionAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        title: z.string().min(8).max(160),
        body: z.string().min(60).max(6000),
        reasons: z.array(z.string().trim().min(2).max(60)).min(1).max(10),
        role_level: z.string().max(40).nullable().default(null),
        position: z.string().max(80).nullable().default(null),
        county: z.string().max(60).nullable().default(null),
        area: z.string().max(100).nullable().default(null),
        company_public: z.boolean().default(true),
        is_anonymous: z.boolean().default(false),
        share_to_feed: z.boolean().default(true),
        company_location_suggestion: z.string().url().max(500).nullable().default(null),
        tenure: z.string().max(40).nullable().default(null),
        industry: z.string().max(80).nullable().default(null),
        would_work_again: z.boolean().nullable().default(null),
        evidence: z
          .object({
            note: z.string().max(1000).nullable().default(null),
            upload: z
              .object({
                ticket_id: z.string().uuid(),
                public_id: z.string().min(1).max(220),
                version: z.number().int().positive(),
                signature: z.string().regex(/^[a-f0-9]{40,64}$/i),
                resource_type: z.literal("image"),
                type: z.literal("authenticated"),
                format: z.string().min(1).max(10),
                bytes: z
                  .number()
                  .int()
                  .positive()
                  .max(5 * 1024 * 1024),
              })
              .nullable()
              .default(null),
          })
          .nullable()
          .default(null),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = context.db ?? getFirestoreDb();
    const postingProfile = await queryFirst<ProfileRecord>("profiles", "id", context.userId);
    if (postingProfile?.account_type === "company") {
      throw new Error("Company accounts can publish official updates from their company community, not worker exit stories.");
    }
    const canChooseFeed = postingProfile ? ["premium", "gold"].includes(getEffectiveMembershipTier(postingProfile)) : false;
    if (!canChooseFeed && !data.share_to_feed) {
      throw new Error("Keeping a story out of the main feed is a Premium feature.");
    }
    const company = await queryFirst<CompanyRecord>("companies", "id", data.company_id);
    if (!company) throw new Error("Company not found");
    validateEmployerName(company.name);

    const evidenceNote = data.evidence?.note?.trim() || null;
    const uploadedEvidence = data.evidence?.upload ?? null;
    let evidenceTicket: Record<string, unknown> | null = null;
    let storyId: string = generateId();

    if (uploadedEvidence) {
      const { apiSecret } = getCloudinaryEvidenceConfig();
      const ticketRef = db
        .collection("employment_evidence_uploads")
        .doc(uploadedEvidence.ticket_id);
      const ticketSnapshot = await ticketRef.get();
      evidenceTicket = ticketSnapshot.data() ?? null;
      const ticketExpiresAt = evidenceTicket?.["expires_at"];

      if (
        !ticketSnapshot.exists ||
        evidenceTicket?.["user_id"] !== context.userId ||
        evidenceTicket?.["status"] !== "issued" ||
        typeof ticketExpiresAt !== "string" ||
        ticketExpiresAt <= new Date().toISOString() ||
        evidenceTicket?.["cloudinary_public_id"] !== uploadedEvidence.public_id ||
        evidenceTicket?.["expected_bytes"] !== uploadedEvidence.bytes ||
        evidenceTicket?.["expected_format"] !== uploadedEvidence.format ||
        uploadedEvidence.type !== "authenticated" ||
        uploadedEvidence.resource_type !== "image" ||
        !isAllowedEvidenceFormat(uploadedEvidence.format)
      ) {
        throw new Error(
          "That proof upload has expired or could not be verified. Please attach it again.",
        );
      }

      const validUploadResponse = await verifyCloudinaryUploadResponse({
        publicId: uploadedEvidence.public_id,
        version: uploadedEvidence.version,
        signature: uploadedEvidence.signature,
        apiSecret,
      });
      if (!validUploadResponse) {
        throw new Error("Cloudinary could not verify the proof file. Please upload it again.");
      }
      storyId = String(evidenceTicket["story_id"]);
    }

    const { screenStory } = await import("./ai.server");
    const screen = await screenStory({
      title: data.title.trim(),
      body: data.body.trim(),
      evidence: uploadedEvidence
        ? {
            publicId: uploadedEvidence.public_id,
            format: uploadedEvidence.format,
            bytes: uploadedEvidence.bytes,
          }
        : null,
      evidenceNote: data.evidence?.note?.trim() || null,
    });

    const hasEvidence = Boolean(evidenceNote || uploadedEvidence);
    const autoApproved = screen.decision === "auto_approved";
    const workplaceCoordinates = parseMapCoordinates(data.company_location_suggestion);
    const created: StoryRecord = {
      id: storyId,
      company_id: company.id,
      company_name: company.name,
      company_slug: company.slug,
      title: data.title.trim(),
      body: data.body.trim(),
      reasons: data.reasons,
      role_level: data.role_level,
      position: data.position?.trim() || null,
      county: data.county,
      area: data.area?.trim() || null,
      company_public: true,
      feed_visibility: canChooseFeed && !data.share_to_feed ? "company_only" : "feed",
      company_location_suggestion: data.company_location_suggestion,
      workplace_lat: workplaceCoordinates?.lat ?? null,
      workplace_lng: workplaceCoordinates?.lng ?? null,
      tenure: data.tenure,
      industry: data.industry ?? company.industry,
      would_work_again: data.would_work_again,
      author_id: context.userId,
      is_anonymous: data.is_anonymous,
      status: autoApproved ? "published" : "pending",
      moderation_note: autoApproved ? null : screen.summary,
      evidence_status: hasEvidence
        ? screen.evidence_assessment === "unavailable"
          ? "pending_review"
          : "reviewed"
        : null,
      upvotes: 0,
      metoo: 0,
      comment_count: 0,
      comment_count_scope: "top_level_v1",
      created_at: new Date().toISOString(),
    };

    const batch = db.batch();
    const storyRef = db.collection("stories").doc(storyId);
    if ((await storyRef.get()).exists) throw new Error("This story has already been submitted.");
    batch.set(storyRef, created);
    batch.set(db.collection("story_ai_reviews").doc(storyId), {
      id: storyId,
      story_id: storyId,
      decision: screen.decision,
      verdict: screen.verdict,
      confidence: screen.confidence,
      risk_level: screen.risk_level,
      risk_flags: screen.risk_flags,
      summary: screen.summary,
      concerns: screen.concerns,
      evidence_assessment: screen.evidence_assessment,
      evidence_summary: screen.evidence_summary,
      model: screen.model,
      automated: screen.decision === "auto_approved",
      owner_reviewed: false,
      reviewed_at: null,
      created_at: new Date().toISOString(),
    });

    if (hasEvidence && data.evidence) {
      batch.set(db.collection("employment_evidence").doc(storyId), {
        id: storyId,
        story_id: storyId,
        company_id: company.id,
        user_id: context.userId,
        note: evidenceNote,
        cloudinary_public_id: uploadedEvidence?.public_id ?? null,
        cloudinary_resource_type: uploadedEvidence?.resource_type ?? null,
        cloudinary_delivery_type: uploadedEvidence?.type ?? null,
        file_format: uploadedEvidence?.format ?? null,
        file_bytes: uploadedEvidence?.bytes ?? null,
        status: "pending_review",
        created_at: new Date().toISOString(),
      });
    }

    if (uploadedEvidence && evidenceTicket) {
      batch.update(db.collection("employment_evidence_uploads").doc(uploadedEvidence.ticket_id), {
        status: "linked",
        linked_at: new Date().toISOString(),
      });
    }
    await batch.commit();

    if (autoApproved) {
      try {
        const { pushServerNotification } = await import("./notifications.server");
        await pushServerNotification({
          userId: context.userId,
          kind: "success",
          title: "Your story is approved",
          description: "Your story is now visible on Candid.",
          link: `/stories/${encodeURIComponent(storyId)}`,
        });
      } catch (error) {
        console.error("Could not notify story author of automatic approval", error);
      }
    }

    // Tell the company's claimed account it was tagged in a new live story.
    if (created.status === "published") {
      try {
        const { recordCompanyWatchEvent } = await import("./company-watch.server");
        await recordCompanyWatchEvent({
          storyId: created.id,
          companyId: company.id,
          companyName: company.name,
          companySlug: company.slug,
          storyTitle: created.title,
          authorId: created.author_id,
          publishedAt: created.created_at,
        });
      } catch (error) {
        console.error("[createStory] company watch event could not be recorded", error);
      }
      try {
        const [{ pushServerNotification, resolveMentionedUserIds }, owners, actorSnap] =
          await Promise.all([
            import("./notifications.server"),
            db.collection("account_verifications").where("company_id", "==", company.id).get(),
            db.collection("profiles").doc(context.userId).get(),
          ]);
        const actorProfile = actorSnap.data() as
          { username?: string | null; photo_url?: string | null } | undefined;
        const actor = data.is_anonymous
          ? undefined
          : {
              id: context.userId,
              username: actorProfile?.username ?? null,
              photoUrl: actorProfile?.photo_url ?? null,
            };
        if (!owners.empty) {
          await Promise.all(
            owners.docs.map((doc) =>
              pushServerNotification({
                userId: doc.id,
                kind: "info",
                title: data.is_anonymous
                  ? `An anonymous member shared a story about ${company.name}`
                  : `${company.name} was tagged in a new story`,
                description: `“${created.title}”`,
                link: `/stories/${created.id}`,
                actor: actor ?? null,
                activityType: "mention",
              }),
            ),
          );
        }
        const mentioned = await resolveMentionedUserIds(created.body, context.userId);
        await Promise.all(
          mentioned.map((userId) =>
            pushServerNotification({
              userId,
              kind: "info",
              title: "You were mentioned in a story",
              description: `“${created.title}”`,
              link: `/stories/${created.id}`,
              actor: actor ?? null,
              activityType: "mention",
            }),
          ),
        );
      } catch (error) {
        console.error("[createStory] tagged account notification failed", error);
      }
    }

    return { ok: true as const, id: created.id, status: created.status };
  });

export const getStoryForEdit = createServerFn({ method: "POST" })
  .middleware([requireVerifiedFirebaseAuth])
  .inputValidator((input: unknown) => z.object({ story_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const story = await queryFirst<StoryRecord>("stories", "id", data.story_id);
    if (!story || story.author_id !== context.userId) {
      throw new Error("Story not found or you do not have permission to edit it.");
    }
    return {
      id: story.id,
      company_id: story.company_id,
      company_name: story.company_name ?? "",
      title: story.title,
      body: story.body,
      reasons: story.reasons ?? [],
      role_level: story.role_level,
      position: story.position ?? null,
      county: story.county,
      area: story.area ?? null,
      company_public: true,
      company_location_suggestion: story.company_location_suggestion ?? null,
      tenure: story.tenure,
      industry: story.industry,
      would_work_again: story.would_work_again,
      share_to_feed: story.feed_visibility !== "company_only",
    };
  });

export const updateStory = createServerFn({ method: "POST" })
  .middleware([requireCommunityContributionAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        story_id: z.string().uuid(),
        company_id: z.string().uuid(),
        title: z.string().min(8).max(160),
        body: z.string().min(60).max(6000),
        reasons: z.array(z.string().trim().min(2).max(60)).min(1).max(10),
        role_level: z.string().max(40).nullable().default(null),
        position: z.string().max(80).nullable().default(null),
        county: z.string().max(60).nullable().default(null),
        area: z.string().max(100).nullable().default(null),
        company_public: z.boolean().default(true),
        company_location_suggestion: z.string().url().max(500).nullable().default(null),
        tenure: z.string().max(40).nullable().default(null),
        industry: z.string().max(80).nullable().default(null),
        would_work_again: z.boolean().nullable().default(null),
        share_to_feed: z.boolean().default(true),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = context.db ?? getFirestoreDb();
    const postingProfile = await queryFirst<ProfileRecord>("profiles", "id", context.userId);
    if (postingProfile?.account_type === "company") {
      throw new Error("Company accounts can publish official updates from their company community, not worker exit stories.");
    }
    const canChooseFeed = postingProfile ? ["premium", "gold"].includes(getEffectiveMembershipTier(postingProfile)) : false;
    if (!canChooseFeed && !data.share_to_feed) {
      throw new Error("Keeping a story out of the main feed is a Premium feature.");
    }
    const storyRef = db.collection("stories").doc(data.story_id);
    const [storySnapshot, company] = await Promise.all([
      storyRef.get(),
      queryFirst<CompanyRecord>("companies", "id", data.company_id),
    ]);
    const story = storySnapshot.exists ? (storySnapshot.data() as StoryRecord) : null;
    if (!story || story.author_id !== context.userId) {
      throw new Error("Story not found or you do not have permission to edit it.");
    }
    if (!company) throw new Error("Company not found");
    validateEmployerName(company.name);

    const evidenceRef = db.collection("employment_evidence").doc(data.story_id);
    const evidenceSnapshot = await evidenceRef.get();
    const existingEvidence = evidenceSnapshot.exists
      ? (evidenceSnapshot.data() as Record<string, unknown>)
      : null;
    const evidencePublicId = existingEvidence?.["cloudinary_public_id"];
    const evidenceFormat = existingEvidence?.["file_format"];
    const evidenceBytes = existingEvidence?.["file_bytes"];

    const { screenStory } = await import("./ai.server");
    const screen = await screenStory({
      title: data.title.trim(),
      body: data.body.trim(),
      evidence:
        typeof evidencePublicId === "string" &&
        typeof evidenceFormat === "string" &&
        typeof evidenceBytes === "number"
          ? { publicId: evidencePublicId, format: evidenceFormat, bytes: evidenceBytes }
          : null,
      evidenceNote:
        typeof existingEvidence?.["note"] === "string" ? existingEvidence["note"] : null,
    });
    const now = new Date().toISOString();
    const workplaceCoordinates = parseMapCoordinates(data.company_location_suggestion);
    const updated = {
      company_id: company.id,
      company_name: company.name,
      company_slug: company.slug,
      title: data.title.trim(),
      body: data.body.trim(),
      reasons: data.reasons,
      role_level: data.role_level,
      position: data.position?.trim() || null,
      county: data.county,
      area: data.area?.trim() || null,
      company_public: true,
      feed_visibility: canChooseFeed && !data.share_to_feed ? "company_only" : "feed",
      company_location_suggestion: data.company_location_suggestion,
      workplace_lat: workplaceCoordinates?.lat ?? null,
      workplace_lng: workplaceCoordinates?.lng ?? null,
      tenure: data.tenure,
      industry: data.industry ?? company.industry,
      would_work_again: data.would_work_again,
      status: "pending" as const,
      moderation_note: screen.summary,
      evidence_status: existingEvidence
        ? screen.evidence_assessment === "unavailable" ||
          screen.evidence_assessment === "not_provided"
          ? "pending_review"
          : "reviewed"
        : null,
      updated_at: now,
    };
    const batch = db.batch();
    batch.update(storyRef, updated);
    batch.set(db.collection("story_ai_reviews").doc(data.story_id), {
      id: data.story_id,
      story_id: data.story_id,
      decision: screen.decision,
      verdict: screen.verdict,
      confidence: screen.confidence,
      risk_level: screen.risk_level,
      risk_flags: screen.risk_flags,
      summary: screen.summary,
      concerns: screen.concerns,
      evidence_assessment: screen.evidence_assessment,
      evidence_summary: screen.evidence_summary,
      model: screen.model,
      automated: false,
      owner_reviewed: false,
      reviewed_at: null,
      created_at: now,
    });
    if (evidenceSnapshot.exists) {
      batch.update(evidenceRef, {
        company_id: company.id,
        status: "pending_review",
      });
    }
    await batch.commit();

    return { ok: true as const, id: data.story_id, status: "pending" as const };
  });

/** Removes a member's story from public and company views while retaining its moderation record. */
export const deleteStory = createServerFn({ method: "POST" })
  .middleware([requireCommunityContributionAuth])
  .inputValidator((input: unknown) => z.object({ story_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.db ?? getFirestoreDb();
    const ref = db.collection("stories").doc(data.story_id);
    const profileRef = db.collection("profiles").doc(context.userId);
    await db.runTransaction(async (transaction) => {
      const [snapshot, profileSnapshot] = await Promise.all([
        transaction.get(ref),
        transaction.get(profileRef),
      ]);
      const story = snapshot.data() as Record<string, unknown> | undefined;
      if (!snapshot.exists || story?.["author_id"] !== context.userId) {
        throw new Error("Only the author can remove this story.");
      }
      if (story["status"] === "hidden" && story["author_deleted"] === true) return;
      transaction.update(ref, {
        status: "hidden",
        author_deleted: true,
        deleted_at: new Date().toISOString(),
      });
      const profile = profileSnapshot.data() as { pinned_story_ids?: unknown } | undefined;
      const pinnedIds = Array.isArray(profile?.pinned_story_ids)
        ? profile.pinned_story_ids.filter((id): id is string => typeof id === "string")
        : [];
      if (pinnedIds.includes(data.story_id)) {
        transaction.update(profileRef, {
          pinned_story_ids: pinnedIds.filter((id) => id !== data.story_id),
        });
      }
    });
    return { ok: true as const };
  });

export const castVote = createServerFn({ method: "POST" })
  .middleware([requireCommunityContributionAuth])
  .inputValidator((input: unknown) =>
    z.object({ story_id: z.string().uuid(), kind: z.enum(["up", "metoo"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = context.db ?? getFirestoreDb();
    const voteId = `${data.story_id}:${context.userId}:${data.kind}`;
    const voteRef = db.collection("votes").doc(voteId);
    const storyRef = db.collection("stories").doc(data.story_id);
    const field = data.kind === "up" ? "upvotes" : "metoo";
    const storyOwner = await storyRef.get();
    const ownerId = String(storyOwner.get("author_id") ?? "");
    if (ownerId && (await accountsBlockEachOther(context.userId, ownerId))) {
      throw new Error("This post is unavailable.");
    }
    return db.runTransaction(async (transaction) => {
      const [existing, storySnap] = await Promise.all([
        transaction.get(voteRef),
        transaction.get(storyRef),
      ]);
      if (!storySnap.exists || storySnap.get("status") !== "published") {
        throw new Error("This post is no longer available.");
      }
      const current = Math.max(0, Number(storySnap.get(field) ?? 0));
      if (existing.exists) {
        const count = Math.max(0, current - 1);
        transaction.delete(voteRef);
        transaction.update(storyRef, { [field]: count });
        return { voted: false, count };
      }
      const count = current + 1;
      transaction.create(voteRef, {
        id: voteId,
        story_id: data.story_id,
        user_id: context.userId,
        kind: data.kind,
        created_at: new Date().toISOString(),
      });
      transaction.update(storyRef, { [field]: count });
      return { voted: true, count };
    });
  });

export const addComment = createServerFn({ method: "POST" })
  .middleware([requireCommunityContributionAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        story_id: z.string().uuid(),
        parent_id: z.string().uuid().nullable().default(null),
        body: z.string().min(2).max(2000),
        is_anonymous: z.boolean().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = context.db ?? getFirestoreDb();
    const profile = await queryFirst<ProfileRecord>("profiles", "id", context.userId);
    const commentId = generateId();
    const storyRef = db.collection("stories").doc(data.story_id);
    const storySnap = await storyRef.get();
    const currentStory = storySnap.exists ? storySnap.data() : null;
    if (!currentStory || currentStory["status"] !== "published")
      throw new Error("Story not found.");
    const storyAuthorId = String(currentStory["author_id"] ?? "");
    if (storyAuthorId && (await accountsBlockEachOther(context.userId, storyAuthorId))) {
      throw new Error("This post is unavailable.");
    }
    const parentCommentSnap = data.parent_id
      ? await db.collection("comments").doc(data.parent_id).get()
      : null;
    const parentComment = parentCommentSnap?.exists ? parentCommentSnap.data() : null;
    if (
      data.parent_id &&
      (!parentComment ||
        parentComment["story_id"] !== data.story_id ||
        parentComment["status"] !== "published" ||
        parentComment["is_deleted"] === true)
    ) {
      throw new Error("That comment is no longer available to reply to.");
    }
    const parentAuthorId = String(parentComment?.["author_id"] ?? "");
    if (parentAuthorId && (await accountsBlockEachOther(context.userId, parentAuthorId))) {
      throw new Error("This comment is unavailable.");
    }

    const verificationSnap = await db.collection("account_verifications").doc(context.userId).get();
    const verification = verificationSnap.exists
      ? (verificationSnap.data() as {
          account_type?: string;
          company_id?: string | null;
          badge_status?: string;
          owner_verified?: boolean;
          approval_status?: string;
        })
      : null;
    const isOfficial =
      context.userId === "candid-official" ||
      Boolean(
        verification?.account_type === "official" ||
        (verification?.account_type === "company" &&
          verification.owner_verified === true &&
          verification.approval_status === "approved" &&
          verification.company_id &&
          verification.company_id === currentStory?.["company_id"]),
      );

    const commentRef = db.collection("comments").doc(commentId);
    const batch = db.batch();
    batch.create(commentRef, {
      id: commentId,
      ...data,
      author_id: context.userId,
      is_anonymous: data.is_anonymous,
      author_handle: data.is_anonymous ? "Anonymous member" : (profile?.handle ?? "Candid member"),
      author_username: data.is_anonymous ? null : (profile?.username ?? null),
      author_photo_url: data.is_anonymous ? null : (profile?.photo_url ?? null),
      author_membership_tier: getEffectiveMembershipTier(profile),
      author_verified: !data.is_anonymous && verification?.badge_status === "claimed",
      is_official: !data.is_anonymous && isOfficial,
      likes: 0,
      status: "published",
      created_at: new Date().toISOString(),
      is_deleted: false,
    });
    if (!data.parent_id) {
      batch.update(storyRef, { comment_count: FieldValue.increment(1) });
    }
    await batch.commit();

    // Notify the story author and the parent-comment author about new replies.
    try {
      const { pushServerNotification, resolveMentionedUserIds } =
        await import("./notifications.server");
      const authorName = data.is_anonymous
        ? "An anonymous member"
        : profile?.username
          ? `@${profile.username}`
          : "Someone";
      const actor = data.is_anonymous
        ? undefined
        : {
            id: context.userId,
            username: profile?.username ?? null,
            photoUrl: profile?.photo_url ?? null,
          };
      const storyTitle =
        typeof currentStory?.["title"] === "string" ? currentStory["title"] : "a story";
      const targets = new Map<
        string,
        { title: string; description: string; activityType: "comment" | "reply" }
      >();
      const storyAuthorId =
        typeof currentStory?.["author_id"] === "string" ? currentStory["author_id"] : null;
      const parentAuthorId =
        typeof parentComment?.["author_id"] === "string" ? parentComment["author_id"] : null;
      if (storyAuthorId && storyAuthorId !== context.userId) {
        targets.set(storyAuthorId, {
          title: `${authorName} ${data.parent_id ? "replied to" : "commented on"} your post`,
          description: `“${storyTitle}”`,
          activityType: data.parent_id ? "reply" : "comment",
        });
      }
      if (parentAuthorId && parentAuthorId !== context.userId) {
        targets.set(parentAuthorId, {
          title: `${authorName} replied to your comment`,
          description: `On “${storyTitle}”`,
          activityType: "reply",
        });
      }
      await Promise.all(
        [...targets].map(([userId, notification]) =>
          pushServerNotification({
            userId,
            kind: "info",
            title: notification.title,
            description: notification.description,
            link: `/stories/${data.story_id}?comment=${commentId}`,
            actor: actor ?? null,
            activityType: notification.activityType,
          }),
        ),
      );
      let mentioned: string[] = [];
      try {
        mentioned = await resolveMentionedUserIds(data.body, context.userId);
      } catch (error) {
        console.error("[addComment] mention lookup failed", error);
      }
      await Promise.all(
        mentioned
          .filter((userId) => !targets.has(userId))
          .map((userId) =>
            pushServerNotification({
              userId,
              kind: "info",
              title: `${authorName} mentioned you`,
              description: `In a comment on “${storyTitle}”`,
              link: `/stories/${data.story_id}?comment=${commentId}`,
              actor: actor ?? null,
              activityType: "mention",
            }),
          ),
      );
    } catch (error) {
      console.error("[addComment] comment notifications failed", error);
    }

    return { ok: true, id: commentId };
  });

/** Toggles a like on a comment or reply. */
export const likeComment = createServerFn({ method: "POST" })
  .middleware([requireCommunityContributionAuth])
  .inputValidator((input: unknown) => z.object({ comment_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.db ?? getFirestoreDb();
    const likeRef = db.collection("comment_likes").doc(`${data.comment_id}:${context.userId}`);
    const commentRef = db.collection("comments").doc(data.comment_id);
    const [likeSnap, commentSnap] = await Promise.all([likeRef.get(), commentRef.get()]);
    const comment = commentSnap.data() as
      { likes?: number; author_id?: string | null; story_id?: string; body?: string } | undefined;
    const current = Number(comment?.likes ?? 0);
    if (comment?.author_id && (await accountsBlockEachOther(context.userId, comment.author_id))) {
      throw new Error("This comment is unavailable.");
    }

    if (likeSnap.exists) {
      await likeRef.delete();
      await commentRef.update({ likes: Math.max(0, current - 1) });
      return { liked: false, likes: Math.max(0, current - 1) };
    }

    await likeRef.set({
      comment_id: data.comment_id,
      user_id: context.userId,
      created_at: new Date().toISOString(),
    });
    await commentRef.update({ likes: current + 1 });

    if (comment?.author_id && comment.author_id !== context.userId) {
      try {
        const [{ pushServerNotification }, actorSnap, storySnap] = await Promise.all([
          import("./notifications.server"),
          db.collection("profiles").doc(context.userId).get(),
          comment.story_id
            ? db.collection("stories").doc(comment.story_id).get()
            : Promise.resolve(null),
        ]);
        const actorProfile = actorSnap.data() as
          { username?: string | null; photo_url?: string | null } | undefined;
        const actorName = actorProfile?.username ? `@${actorProfile.username}` : "Someone";
        const story = storySnap?.data() as { title?: string } | undefined;
        await pushServerNotification({
          userId: comment.author_id,
          kind: "info",
          title: `${actorName} liked your comment`,
          description: story?.title ? `On “${story.title}”` : null,
          link: comment.story_id ? `/stories/${comment.story_id}?comment=${data.comment_id}` : null,
          actor: {
            id: context.userId,
            username: actorProfile?.username ?? null,
            photoUrl: actorProfile?.photo_url ?? null,
          },
          activityType: "comment_like",
        });
      } catch (error) {
        console.error("[likeComment] author notification failed", error);
      }
    }
    return { liked: true, likes: current + 1 };
  });

export const editComment = createServerFn({ method: "POST" })
  .middleware([requireCommunityContributionAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ comment_id: z.string().uuid(), body: z.string().trim().min(2).max(2000) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = context.db ?? getFirestoreDb();
    const ref = db.collection("comments").doc(data.comment_id);
    const snap = await ref.get();
    const comment = snap.data() as Record<string, unknown> | undefined;
    if (
      !snap.exists ||
      comment?.["author_id"] !== context.userId ||
      comment["status"] !== "published" ||
      comment["is_deleted"] === true
    ) {
      throw new Error("You can no longer edit this comment.");
    }
    await ref.update(
      { body: data.body, edited_at: new Date().toISOString() },
      snap.updateTime ? { updateTime: snap.updateTime } : undefined,
    );
    return { ok: true as const };
  });

export const deleteComment = createServerFn({ method: "POST" })
  .middleware([requireCommunityContributionAuth])
  .inputValidator((input: unknown) => z.object({ comment_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.db ?? getFirestoreDb();
    const ref = db.collection("comments").doc(data.comment_id);
    const snap = await ref.get();
    const comment = snap.data() as Record<string, unknown> | undefined;
    if (
      !snap.exists ||
      comment?.["author_id"] !== context.userId ||
      comment["status"] !== "published" ||
      comment["is_deleted"] === true
    ) {
      throw new Error("You can no longer delete this comment.");
    }
    const batch = db.batch();
    batch.update(
      ref,
      {
        body: "",
        is_deleted: true,
        counter_adjusted_on_delete: true,
        deleted_at: new Date().toISOString(),
      },
      snap.updateTime ? { updateTime: snap.updateTime } : undefined,
    );
    const storyId = typeof comment["story_id"] === "string" ? comment["story_id"] : "";
    if (storyId && !comment["parent_id"]) {
      batch.update(db.collection("stories").doc(storyId), {
        comment_count: FieldValue.increment(-1),
      });
    }
    await batch.commit();
    return { ok: true as const };
  });

export const updateStoryLocation = createServerFn({ method: "POST" })
  .middleware([requireCommunityContributionAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        story_id: z.string().uuid(),
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    if (!isValidMapCoordinates({ lat: data.lat, lng: data.lng })) {
      throw new Error("Enter a valid map location.");
    }
    const db = context.db ?? getFirestoreDb();
    const storyRef = db.collection("stories").doc(data.story_id);
    const snapshot = await storyRef.get();
    const story = snapshot.data() as Record<string, unknown> | undefined;
    if (!snapshot.exists || story?.["author_id"] !== context.userId) {
      throw new Error("Only the story author can update this location.");
    }
    await storyRef.update(
      {
        workplace_lat: data.lat,
        workplace_lng: data.lng,
        company_location_suggestion: `https://maps.google.com/?q=${data.lat},${data.lng}`,
        location_updated_at: new Date().toISOString(),
      },
      snapshot.updateTime ? { updateTime: snapshot.updateTime } : undefined,
    );
    return { ok: true as const, lat: data.lat, lng: data.lng };
  });

/** What the signed-in user has already done on this story (likes, votes, reports). */
export const getMyEngagement = createServerFn({ method: "POST" })
  .middleware([requireFirebaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        story_id: z.string().uuid(),
        comment_ids: z.array(z.string().uuid()).max(100).default([]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = context.db ?? getFirestoreDb();
    const commentIds = [...new Set(data.comment_ids)];
    const chunks: string[][] = [];
    for (let index = 0; index < commentIds.length; index += 30) {
      chunks.push(commentIds.slice(index, index + 30));
    }
    const reportTargets = [data.story_id, ...commentIds];
    const reportChunks: string[][] = [];
    for (let index = 0; index < reportTargets.length; index += 30) {
      reportChunks.push(reportTargets.slice(index, index + 30));
    }
    const [likes, votes, reports] = await Promise.all([
      Promise.all(
        chunks.map((ids) =>
          db
            .collection("comment_likes")
            .where("user_id", "==", context.userId)
            .where("comment_id", "in", ids)
            .get(),
        ),
      ),
      db
        .collection("votes")
        .where("user_id", "==", context.userId)
        .where("story_id", "==", data.story_id)
        .get(),
      Promise.all(
        reportChunks.map((ids) =>
          db
            .collection("reports")
            .where("reporter_id", "==", context.userId)
            .where("target_id", "in", ids)
            .get(),
        ),
      ),
    ]);

    return {
      likedCommentIds: likes.flatMap((page) =>
        page.docs.map((doc) => (doc.data() as { comment_id: string }).comment_id),
      ),
      votedKinds: votes.docs.map((doc) => (doc.data() as { kind: string }).kind),
      reportedTargetIds: reports.flatMap((page) =>
        page.docs.map((doc) => (doc.data() as { target_id: string }).target_id),
      ),
    };
  });

export const submitReport = createServerFn({ method: "POST" })
  .middleware([requireFirebaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        target_type: z.enum(["story", "comment"]),
        target_id: z.string().uuid(),
        reasons: z.array(z.string().min(2).max(80)).min(1).max(6).optional(),
        reason: z.string().min(2).max(80).optional(),
        detail: z.string().max(1000).nullable().default(null),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = context.db ?? getFirestoreDb();
    const reasons = data.reasons ?? (data.reason ? [data.reason] : []);
    if (reasons.length === 0) throw new Error("Select at least one reason");

    // Deterministic id keeps reporting to once per user per target.
    const reportId = `${data.target_type}:${data.target_id}:${context.userId}`;
    const existing = await db.collection("reports").doc(reportId).get();
    if (existing.exists) return { ok: true, alreadyReported: true };

    await db
      .collection("reports")
      .doc(reportId)
      .set({
        id: reportId,
        target_type: data.target_type,
        target_id: data.target_id,
        reasons,
        reason: reasons.join(", "),
        detail: data.detail,
        reporter_id: context.userId,
        status: "open",
        created_at: new Date().toISOString(),
      });
    return { ok: true, alreadyReported: false };
  });

export const rateCompany = createServerFn({ method: "POST" })
  .middleware([requireCommunityContributionAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        pay_on_time: z.number().min(1).max(5),
        compliance: z.number().min(1).max(5),
        respect: z.number().min(1).max(5),
        workload: z.number().min(1).max(5),
        growth: z.number().min(1).max(5),
        would_work_again: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = context.db ?? getFirestoreDb();
    if (!(await userParticipatedWithCompany(context.userId, data.company_id))) {
      throw new Error(
        "Share a story about this employer, or leave a comment that clearly describes your own work experience there, before rating it.",
      );
    }
    const ratingId = `${data.company_id}:${context.userId}`;
    await db
      .collection("company_ratings")
      .doc(ratingId)
      .set({
        id: ratingId,
        ...data,
        user_id: context.userId,
        created_at: new Date().toISOString(),
      });
    return { ok: true };
  });

export const submitSalary = createServerFn({ method: "POST" })
  .middleware([requireCommunityContributionAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        role_title: z.string().min(2).max(80),
        industry: z.string().max(80).nullable().default(null),
        county: z.string().max(60).nullable().default(null),
        min_kes: z.number().min(0).max(10_000_000),
        max_kes: z.number().min(0).max(10_000_000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = context.db ?? getFirestoreDb();
    if (!(await userParticipatedWithCompany(context.userId, data.company_id))) {
      throw new Error(
        "Share a story about this employer, or leave a comment that clearly describes your own work experience there, before adding a salary range.",
      );
    }
    const reports = db.collection("salary_reports");
    const salaryId = `${data.company_id}:${context.userId}`;
    if ((await reports.doc(salaryId).get()).exists) {
      throw new Error("You have already submitted a salary range for this company.");
    }
    const packageAccess = await getUserMembershipEntitlements(context.userId);
    const monthStart = `${new Date().toISOString().slice(0, 7)}-01T00:00:00.000Z`;
    const reportsThisMonth = await reports
      .where("user_id", "==", context.userId)
      .where("created_at", ">=", monthStart)
      .count();
    await consumeMembershipQuota(
      context.userId,
      "salary_reports",
      packageAccess.monthlySalaryReports,
      "month",
      reportsThisMonth,
    );
    await db.runTransaction(async (transaction) => {
      const existingForCompany = await transaction.get(reports.doc(salaryId));
      if (existingForCompany.exists) {
        throw new Error("You have already submitted a salary range for this company.");
      }
      transaction.create(reports.doc(salaryId), {
        id: salaryId,
        ...data,
        user_id: context.userId,
        created_at: new Date().toISOString(),
      });
    });
    return { ok: true };
  });

export const getMyParticipatingCompanyIds = createServerFn({ method: "GET" })
  .middleware([requireVerifiedFirebaseAuth])
  .handler(async ({ context }) => getUserParticipatingCompanyIds(context.userId));

export const getMySalaryCompanyIds = createServerFn({ method: "GET" })
  .middleware([requireVerifiedFirebaseAuth])
  .handler(async ({ context }) => {
    const db = context.db ?? getFirestoreDb();
    const snapshot = await db
      .collection("salary_reports")
      .where("user_id", "==", context.userId)
      .get();
    return [
      ...new Set(snapshot.docs.map((doc) => doc.get("company_id")).filter(Boolean)),
    ] as string[];
  });
