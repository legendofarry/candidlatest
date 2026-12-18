import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from "jose";
import { Firestore } from "./firestore-rest.server";

type ServiceAccountInput = {
  projectId: string;
  clientEmail: string;
  privateKey: string;
};

/**
 * Repair keys whose newlines were lost or escaped while travelling through env storage.
 * Handles single and multiply escaped "\\n" sequences as well as stray backslashes left
 * behind where line breaks used to be, by rebuilding the PEM body from base64 characters only.
 */
function normalizePrivateKey(key: string) {
  const unescaped = key.replace(/\\+r/g, "").replace(/\\+n/g, "\n").replace(/\r/g, "").trim();
  const match = /-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/.exec(unescaped);
  if (!match) return unescaped;
  const label = match[1]!;
  const body = (match[2] ?? "").replace(/[^A-Za-z0-9+/=]/g, "");
  const lines = body.match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----\n`;
}

function looksLikeKey(key: string | undefined): key is string {
  return Boolean(key && /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(normalizePrivateKey(key)));
}

/**
 * Parse the service-account JSON. When it was pasted with escaped quotes or mangled
 * escapes and is no longer valid JSON, pull out the fields we need directly.
 */
function readServiceAccountJson(raw: string): Record<string, string | undefined> {
  try {
    let parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "string") parsed = JSON.parse(parsed);
    if (parsed && typeof parsed === "object") return parsed as Record<string, string | undefined>;
  } catch {
    /* fall through to field extraction */
  }
  const field = (name: string) =>
    new RegExp(`\\\\*"${name}\\\\*"\\s*:\\s*\\\\*"([^"\\\\]+)\\\\*"`).exec(raw)?.[1];
  const privateKey =
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/.exec(raw)?.[0];
  return {
    project_id: field("project_id"),
    client_email: field("client_email"),
    private_key: privateKey,
  };
}

/** Read credentials from the service-account JSON, falling back to the individual variables. */
function parseServiceAccount(): ServiceAccountInput {
  const rawJson = process.env["FIREBASE_SERVICE_ACCOUNT_JSON"];
  if (rawJson) {
    const parsed = readServiceAccountJson(rawJson);
    const projectId =
      parsed["project_id"] ?? parsed["projectId"] ?? process.env["FIREBASE_PROJECT_ID"];
    const clientEmail = parsed["client_email"] ?? parsed["clientEmail"];
    const privateKey = parsed["private_key"] ?? parsed["privateKey"];
    if (projectId && clientEmail && looksLikeKey(privateKey)) {
      return { projectId, clientEmail, privateKey: normalizePrivateKey(privateKey) };
    }
  }

  const projectId = process.env["FIREBASE_PROJECT_ID"];
  const clientEmail = process.env["FIREBASE_CLIENT_EMAIL"];
  const privateKey = process.env["FIREBASE_PRIVATE_KEY"];
  if (!projectId || !clientEmail || !looksLikeKey(privateKey)) {
    throw new Error(
      "Missing Firebase admin credentials. Set FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY.",
    );
  }
  return { projectId, clientEmail, privateKey: normalizePrivateKey(privateKey) };
}

let db: Firestore | undefined;

export function getFirestoreDb() {
  db ??= new Firestore(parseServiceAccount());
  return db;
}

export async function createFirebaseCustomToken(uid: string) {
  const credentials = parseServiceAccount();
  const key = await importPKCS8(credentials.privateKey, "RS256");
  const issuedAt = Math.floor(Date.now() / 1000);
  return new SignJWT({ uid })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(credentials.clientEmail)
    .setSubject(credentials.clientEmail)
    .setAudience(
      "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
    )
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + 5 * 60)
    .sign(key);
}

let messagingToken: { value: string; expiresAt: number; projectId: string } | undefined;
let realtimeDatabaseToken: { value: string; expiresAt: number; projectId: string } | undefined;

/** OAuth credentials for trusted Realtime Database signaling writes. */
export async function getFirebaseRealtimeDatabaseCredentials() {
  const credentials = parseServiceAccount();
  if (
    realtimeDatabaseToken &&
    realtimeDatabaseToken.projectId === credentials.projectId &&
    realtimeDatabaseToken.expiresAt > Date.now() + 60_000
  ) {
    return { accessToken: realtimeDatabaseToken.value, projectId: credentials.projectId };
  }
  const key = await importPKCS8(credentials.privateKey, "RS256");
  const issuedAt = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({
    scope:
      "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/cloud-platform",
  })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(credentials.clientEmail)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + 3600)
    .sign(key);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) throw new Error("Could not authorize call signaling with Firebase.");
  const data = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) throw new Error("Firebase did not return a Realtime Database token.");
  realtimeDatabaseToken = {
    value: data.access_token,
    projectId: credentials.projectId,
    expiresAt: Date.now() + Number(data.expires_in ?? 3600) * 1000,
  };
  return { accessToken: data.access_token, projectId: credentials.projectId };
}

/** Mints a short-lived OAuth token for sending Firebase Cloud Messaging notifications. */
export async function getFirebaseMessagingCredentials() {
  const credentials = parseServiceAccount();
  if (
    messagingToken &&
    messagingToken.projectId === credentials.projectId &&
    messagingToken.expiresAt > Date.now() + 60_000
  ) {
    return { accessToken: messagingToken.value, projectId: credentials.projectId };
  }
  const key = await importPKCS8(credentials.privateKey, "RS256");
  const issuedAt = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({
    scope: "https://www.googleapis.com/auth/firebase.messaging",
  })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(credentials.clientEmail)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + 3600)
    .sign(key);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok)
    throw new Error(`Firebase messaging authorization failed (${response.status}).`);
  const result = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!result.access_token) throw new Error("Firebase did not return a messaging access token.");
  messagingToken = {
    value: result.access_token,
    projectId: credentials.projectId,
    expiresAt: Date.now() + Math.max(60, result.expires_in ?? 3600) * 1000,
  };
  return { accessToken: result.access_token, projectId: credentials.projectId };
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

/** Verifies Firebase Auth ID tokens against Google's public keys. */
export function getFirebaseAuth() {
  return {
    async verifyIdToken(token: string) {
      const { projectId } = parseServiceAccount();
      jwks ??= createRemoteJWKSet(
        new URL(
          "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
        ),
      );
      const { payload } = await jwtVerify(token, jwks, {
        issuer: `https://securetoken.google.com/${projectId}`,
        audience: projectId,
      });
      if (!payload.sub) throw new Error("Invalid token subject");
      return { ...payload, uid: payload.sub } as typeof payload & { uid: string; email?: string };
    },
  };
}
