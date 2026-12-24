/**
 * Leave to send a question out of the phone, asked before the first one. Athar
 * asks on its own: beside OpenAI, the words to look for go to al-Shamela. Each
 * account answers for itself, and Settings takes the leave back.
 */
import { accountScopedLocalStorage } from "@/lib/accountStorageScope";

const KEY = "athar2_consent_v1", HEARING = "athar2_hearing_v1";
const may = (key: string): boolean => { try { return accountScopedLocalStorage.getItem(key) === "granted"; } catch { return false; } };
const allow = (key: string): void => { try { accountScopedLocalStorage.setItem(key, "granted"); } catch { /* asked again next time */ } };
export const mayAsk = (): boolean => may(KEY);
export const allowAsking = (): void => allow(KEY);
/** Leave to be heard: who writes down what is said differs from one device to another, and is told before the first word. */
export const mayHear = (): boolean => may(HEARING);
export const allowHearing = (): void => allow(HEARING);
export function withdrawAsking(): void { try { accountScopedLocalStorage.removeItem(KEY); accountScopedLocalStorage.removeItem(HEARING); } catch { /* nothing was kept */ } }
