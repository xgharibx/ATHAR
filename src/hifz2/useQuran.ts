/** What every page of the section needs of the Quran: its words by sound, its text, its structure, and the printed pages. */
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { loadQuran2Meta } from "@/quran2/data/meta";
import { loadQuran2Text } from "@/quran2/data/text";
import { forever } from "@/quran2/hooks";
import { loadPages, loadSounds, type Quran } from "./words";

export function useQuran(): UseQueryResult<Quran> {
  return useQuery({
    queryKey: ["hifz2", "quran"],
    queryFn: async () => {
      const [q, meta, text, pages] = await Promise.all([loadSounds(), loadQuran2Meta(), loadQuran2Text(), loadPages()]);
      return { q, meta, text, pages };
    },
    ...forever,
  });
}
