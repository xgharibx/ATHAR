/**
 * The talks a person had with the first «أثر», before «اسأل أثر» took its place:
 * kept on this device, each account's own, to be read and removed
 * (athar2/OldTalks.tsx). Nothing is added to them any more.
 */
import Dexie, { type Table } from "dexie";
import { accountScopedDatabaseName, accountScopedLocalStorage, accountScopedStorageKey, getAccountStorageOwner, type AccountStorageOwner } from "@/lib/accountStorageScope";

export type CompanionMessage = { role: "user" | "assistant"; content: string };

export interface CompanionConversation {
  id: string;
  title: string;
  messages: CompanionMessage[];
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  pinnedAt?: number;
  topic?: string;
}

class CompanionDexie extends Dexie {
  conversations!: Table<CompanionConversation, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({ conversations: "id, updatedAt" });
    this.version(2).stores({ conversations: "id, updatedAt, pinned, pinnedAt" });
  }
}

const _dbs = new Map<string, CompanionDexie>();
function getDB(owner: AccountStorageOwner = getAccountStorageOwner()): CompanionDexie {
  const name = accountScopedDatabaseName("athar-companion-v1", owner);
  let db = _dbs.get(name);
  if (!db) {
    db = new CompanionDexie(name);
    _dbs.set(name, db);
  }
  return db;
}

/** Copy local-first conversation history into an account without deleting the source. */
export async function copyConversationsBetweenOwners(
  sourceOwner: AccountStorageOwner,
  targetOwner: AccountStorageOwner,
): Promise<void> {
  if (sourceOwner === targetOwner) return;
  const [source, target] = await Promise.all([
    getDB(sourceOwner).conversations.toArray(),
    getDB(targetOwner).conversations.toArray(),
  ]);
  const merged = new Map(source.map((conversation) => [conversation.id, conversation]));
  for (const conversation of target) {
    const current = merged.get(conversation.id);
    if (!current || conversation.updatedAt >= current.updatedAt) merged.set(conversation.id, conversation);
  }
  await getDB(targetOwner).conversations.bulkPut([...merged.values()]);
}

export async function listConversations(owner: AccountStorageOwner = getAccountStorageOwner()): Promise<CompanionConversation[]> {
  try {
    return await getDB(owner).conversations.orderBy("updatedAt").reverse().toArray();
  } catch {
    return [];
  }
}

export async function deleteConversation(id: string): Promise<void> {
  try {
    await getDB().conversations.delete(id);
  } catch { /* ignore */ }
}

export async function clearAllConversations(): Promise<void> {
  try {
    await getDB().conversations.clear();
  } catch { /* ignore */ }
}

/* ─── Local "pins" — saved assistant replies, separate from Favorites ─ */

const PIN_KEY = "noor_companion_pins_v1";

export type PinnedReply = { id: string; text: string; savedAt: number };

export function listPins(owner: AccountStorageOwner = getAccountStorageOwner()): PinnedReply[] {
  try {
    const raw = localStorage.getItem(accountScopedStorageKey(PIN_KEY, owner));
    const arr = raw ? (JSON.parse(raw) as PinnedReply[]) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function removePin(id: string): void {
  try {
    const arr = listPins().filter((p) => p.id !== id);
    accountScopedLocalStorage.setItem(PIN_KEY, JSON.stringify(arr));
  } catch { /* ignore */ }
}
