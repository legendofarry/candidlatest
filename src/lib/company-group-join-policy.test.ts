import assert from "node:assert/strict";
import test from "node:test";
import { shouldAutoApproveGroupJoin } from "./company-group-join-policy.ts";

test("a group with no active moderator auto-approves join requests", () => {
  assert.equal(shouldAutoApproveGroupJoin([]), true);
  assert.equal(shouldAutoApproveGroupJoin([{ status: "active", role: "member" }]), true);
});

test("inactive moderator roles do not block self-join", () => {
  assert.equal(shouldAutoApproveGroupJoin([{ status: "left", role: "lead_moderator" }]), true);
  assert.equal(shouldAutoApproveGroupJoin([{ status: "removed", role: "moderator" }]), true);
});

test("an active group moderator keeps the approval flow", () => {
  assert.equal(shouldAutoApproveGroupJoin([{ status: "active", role: "moderator" }]), false);
  assert.equal(shouldAutoApproveGroupJoin([{ status: "active", role: "lead_moderator" }]), false);
});
