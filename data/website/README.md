# Files only the website serves

Copied into the site at deploy (`.github/workflows/deploy-pages.yml`), not into
the app.

- `data/quran.json`: the Quran text that «اسأل أثر»'s server function
  (`supabase/functions/companion/evidence.ts`) reads from
  `https://www.athark.org/data/quran.json` to check the ayahs it quotes. The
  app itself reads Tanzil's text (`public/data/quran2/`), and the server will
  move to it at its next deploy; until then this file stays on the site, so
  the server keeps working.
