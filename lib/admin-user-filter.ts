import type { AdminUser } from "./workspace-payloads";

export type UserDirectoryFilters = { query: string; role: string; status: string; group: string };
const normalize = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

export function filterAdminUsers(users: AdminUser[], { query, role, status, group }: UserDirectoryFilters) {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  return users.filter(user => {
    if ((role !== "all" && user.role !== role) || (status !== "all" && user.status !== status)
      || (group && user.student_group_id !== group)) return false;
    if (!words.length) return true;
    const text = normalize([user.display_name, user.email, user.role, user.status].join(" "));
    return words.every(word => text.includes(word));
  });
}
