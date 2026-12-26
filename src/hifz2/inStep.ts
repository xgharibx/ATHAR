/** What the pages of «الحفظ والتسميع» have read of its data is read again when it came from another device, and forgotten when another account takes its place. */
import type { QueryClient } from "@tanstack/react-query";
import { onAccountStorageOwner } from "@/lib/accountStorageScope";
import { onArrival } from "./travel";

/** The mushaf, the listener and a lesson that is going on are not the person's data. */
const STAYS = new Set(["quran", "ear", "muyassar", "lesson", "doors", "habits"]);

export function keepHifzInStep(client: QueryClient): void {
  onArrival(() => void client.invalidateQueries({ predicate: ({ queryKey: [a, b] }) => a === "hifz2" && !STAYS.has(String(b)) }));
  onAccountStorageOwner(() => client.removeQueries({ predicate: ({ queryKey: [a, b] }) => a === "hifz2" && (b === "habits" || !STAYS.has(String(b))) }));
}
