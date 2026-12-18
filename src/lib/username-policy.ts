export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;

const RESERVED = new Set([
  "admin",
  "administrator",
  "support",
  "help",
  "owner",
  "official",
  "moderator",
  "mod",
  "staff",
  "team",
  "root",
  "system",
  "security",
  "api",
  "null",
  "undefined",
]);

export function normalizeUsername(raw: string) {
  return raw.trim().toLowerCase().replace(/\s+/g, "_");
}

export function validateUsername(raw: string): { ok: boolean; reason: string | null } {
  const value = normalizeUsername(raw);
  if (value.length < USERNAME_MIN) {
    return { ok: false, reason: `At least ${USERNAME_MIN} characters.` };
  }
  if (value.length > USERNAME_MAX) {
    return { ok: false, reason: `At most ${USERNAME_MAX} characters.` };
  }
  if (!/^[a-z0-9._]+$/.test(value)) {
    return { ok: false, reason: "Letters, numbers, dots and underscores only." };
  }
  if (!/^[a-z0-9]/.test(value)) {
    return { ok: false, reason: "Must start with a letter or number." };
  }
  if (/[._]{2,}/.test(value)) {
    return { ok: false, reason: "No repeated dots or underscores." };
  }
  if (/[._]$/.test(value)) {
    return { ok: false, reason: "Cannot end with a dot or underscore." };
  }
  if (value.includes("candid")) {
    return { ok: false, reason: "Usernames cannot contain candid." };
  }
  if (RESERVED.has(value)) {
    return { ok: false, reason: "That username is reserved." };
  }
  return { ok: true, reason: null };
}
