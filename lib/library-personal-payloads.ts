export type LibraryLanguage = "en" | "hy" | "fr" | "ru";
export type ShelfEntry = { book_id: string; status: string; liked: boolean };
export type LibraryProfile = { language: LibraryLanguage; avatar: string };

export function isLibraryLanguage(value: unknown): value is LibraryLanguage {
  return value === "en" || value === "hy" || value === "fr" || value === "ru";
}

export function isLibraryProfile(value: unknown): value is LibraryProfile {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return isLibraryLanguage(row.language) && typeof row.avatar === "string" && row.avatar.length > 0;
}

export function isShelfEntry(value: unknown): value is ShelfEntry {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.book_id === "string" && row.book_id.length > 0 && row.book_id.length <= 100
    && (row.status === "" || row.status === "later" || row.status === "reading" || row.status === "read")
    && typeof row.liked === "boolean";
}

export function isShelfList(value: unknown): value is ShelfEntry[] {
  return Array.isArray(value) && value.every(isShelfEntry);
}

export function confirmsShelfChange(value: unknown, bookId: string, change: Partial<Pick<ShelfEntry, "status" | "liked">>): value is ShelfEntry {
  return isShelfEntry(value) && value.book_id === bookId
    && (change.status === undefined || value.status === change.status)
    && (change.liked === undefined || value.liked === change.liked);
}
