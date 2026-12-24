type Row = Record<string, unknown>;
const row = (value: unknown): value is Row => value !== null && typeof value === "object" && !Array.isArray(value);
const isRole = (value: unknown): value is "student" | "lecturer" | "admin" =>
  value === "student" || value === "lecturer" || value === "admin";
const isGroup = (value: unknown, role: unknown) => role === "student"
  ? typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
  : value === null;

export type PendingInvitation = {
  email: string; role: "student" | "lecturer" | "admin"; student_group_id: string | null; group_name: string | null;
};

export function isPendingInvitationList(value: unknown): value is PendingInvitation[] {
  return Array.isArray(value) && value.every(item => row(item) && typeof item.email === "string" && item.email.length > 0
    && isRole(item.role) && isGroup(item.student_group_id, item.role)
    && (item.group_name === null || typeof item.group_name === "string"));
}

export function isInvitationApproval(value: unknown): value is { role: PendingInvitation["role"]; student_group_id: string | null; activated_at: string | null } {
  return row(value) && isRole(value.role) && isGroup(value.student_group_id, value.role)
    && (value.activated_at === null || (typeof value.activated_at === "string" && value.activated_at.length > 0));
}

const acceptedMessages = new Set([
  "Invitation sent.",
  "Invitation email sent.",
  "Account recovery email sent. The recipient can set a password and finish JARVIS activation.",
]);

export function invitationAcceptedMessage(value: unknown) {
  return row(value) && typeof value.message === "string" && acceptedMessages.has(value.message) ? value.message : null;
}
