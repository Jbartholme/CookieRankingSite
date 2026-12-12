// Name rules shared by client and server.

// NFKD, strip diacritics, lowercase, trim, collapse internal whitespace.
// "  José   O'Neil " and "jose o'neil" are the same voter.
export function normalizeName(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/gu, " ");
}

// Trimmed display name (internal whitespace collapsed, case kept).
export function cleanDisplayName(raw: string): string {
  return raw.trim().replace(/\s+/gu, " ");
}

// 2 to 40 characters after cleaning, no control characters.
export function displayNameError(raw: string): string | null {
  const name = cleanDisplayName(raw);
  if (/\p{Cc}/u.test(raw)) return "Your name can't contain control characters.";
  const len = [...name].length;
  if (len < 2) return "Please enter at least 2 characters for your name.";
  if (len > 40) return "Please keep your name to 40 characters or fewer.";
  return null;
}

// Display order everywhere: A to Z, case-insensitive, base sensitivity.
export function byName<T extends { name: string }>(a: T, b: T): number {
  return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
}
