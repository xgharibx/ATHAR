/**
 * Whose voice may teach the lesson. Al-Husary's teaching recitation was made for it: he leaves
 * the learner time after each phrase. Another reciter's recording is cut at the same places,
 * by the timing of its words. These are the ones in which the app's own listener found the
 * phrases whole; in others a word was cut off, or had some of its neighbour with it.
 */
import { Q2_RECITERS } from "@/quran2/data/timings";

export const TEACHERS = [12, 9, 6, 7, 3, 161].map((id) => Q2_RECITERS.find((r) => r.id === id)!);
