/** Athar's answer, in the server's own words (supabase/functions/athar2). */
export type { Ayah, Hadith } from "../../supabase/functions/athar2/library";
export type { Fatwa } from "../../supabase/functions/athar2/fatwas";
export type { Page } from "../../supabase/functions/athar2/shamela";
export type { Item, Step } from "../../supabase/functions/athar2/tools";
export type { Mark } from "../../supabase/functions/athar2/reader";
export type { Piece, Row } from "../../supabase/functions/athar2/weigh";
export type { ErrorCode, Line } from "../../supabase/functions/athar2/server";
/** The person's own record, as it was sent: what a sentence about their days stands on. */
export type Own = { kind: "record"; id: "my_day"; name: string; text: string };
