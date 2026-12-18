import "server-only";
import { one } from "@/lib/server/db";

export type Memory = { token: string; reference: string; title: string; subtitle: string; created_at: string };

/** A voice plaque's memory page, unless its order was cancelled. Tokens are ten letters and digits. */
export function findMemory(token: string) {
  if (!/^[a-zA-Z0-9]{10}$/.test(token)) return null;
  return (
    one<Memory>(
      "SELECT m.token,m.reference,m.title,m.subtitle,m.created_at FROM memories m JOIN requests r ON r.id=m.reference WHERE m.token=? AND r.status<>'cancelled'",
      token,
    ) ?? null
  );
}
