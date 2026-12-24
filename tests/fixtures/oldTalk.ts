import Dexie from "dexie";
import { accountScopedDatabaseName, type AccountStorageOwner } from "@/lib/accountStorageScope";
import type { CompanionConversation } from "@/lib/companionHistory";

/** Puts a talk of the first «أثر» on the device as version 1.2.154 wrote it: the app itself only reads them now. */
export async function writeOldTalk(owner: AccountStorageOwner, talk: Pick<CompanionConversation, "id" | "title" | "messages"> & { at?: number }): Promise<void> {
  const db = new Dexie(accountScopedDatabaseName("athar-companion-v1", owner));
  db.version(1).stores({ conversations: "id, updatedAt" });
  db.version(2).stores({ conversations: "id, updatedAt, pinned, pinnedAt" });
  const { at = Date.now(), ...rest } = talk;
  await db.table("conversations").put({ ...rest, createdAt: at, updatedAt: at });
  db.close();
}
