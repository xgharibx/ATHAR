/** How the text is shown while reading for the tajweed: in sight, or hidden for whoever reads from memory. */
export type TasmeeMode = "shown" | "hidden";

export const readMode = (value: string | null): TasmeeMode => (value === "hidden" ? "hidden" : "shown");
