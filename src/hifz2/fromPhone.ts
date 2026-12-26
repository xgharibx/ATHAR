/**
 * How a page reads what this section keeps on the phone: at once, connected or not, and again each time it is come back
 * to. What it showed stays on it meanwhile (`keepPreviousData`): a page that forgot it while another one lay over it
 * would be made anew, and with it would go its place, its choices, and the sound that is there for «اسمع نفسك».
 */
import { keepPreviousData } from "@tanstack/react-query";

export const fromPhone = { staleTime: 0, gcTime: 0, networkMode: "always", placeholderData: keepPreviousData } as const;
