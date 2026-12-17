/**
 * Builds a valid Box'Lit username base (3-20 chars, [a-z0-9_]) from an email
 * address. Callers append a numeric suffix when the base is already taken.
 */
export const usernameBaseFromEmail = (email: string): string => {
  const localPart = email.split("@")[0]?.toLowerCase() ?? "";
  const cleaned = localPart
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20);

  if (cleaned.length >= 3) return cleaned;

  const fallback = (cleaned ? `boxer_${cleaned}` : "boxer").slice(0, 20);
  return fallback.padEnd(3, "_");
};
