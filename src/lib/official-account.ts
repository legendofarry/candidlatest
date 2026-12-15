export const OFFICIAL_CANDID_EMAIL = "karimiarrison@gmail.com";

export function isOfficialCandidEmail(email: string | null | undefined) {
  return email?.trim().toLowerCase() === OFFICIAL_CANDID_EMAIL;
}
