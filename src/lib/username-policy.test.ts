import assert from "node:assert/strict";
import test from "node:test";
import { validateUsername } from "./username-policy.ts";

test("rejects usernames containing candid regardless of position or case", () => {
  for (const username of ["candid", "welovecandid", "briancandid", "CANDID_user", "candidate"]) {
    assert.deepEqual(validateUsername(username), {
      ok: false,
      reason: "Usernames cannot contain candid.",
    });
  }
});

test("allows usernames without candid and preserves other reserved-name checks", () => {
  assert.deepEqual(validateUsername("brightmember"), { ok: true, reason: null });
  assert.deepEqual(validateUsername("admin"), { ok: false, reason: "That username is reserved." });
});
