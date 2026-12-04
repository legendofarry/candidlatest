type GroupMembership = {
  status?: string;
  role?: string;
};

export function shouldAutoApproveGroupJoin(memberships: readonly GroupMembership[]) {
  return !memberships.some((membership) =>
    membership.status === "active" &&
    (membership.role === "moderator" || membership.role === "lead_moderator"),
  );
}
