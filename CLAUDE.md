# أثر (Athar): notes for working on this repository

An Arabic-first Islamic companion app: prayer times and adhan, adhkar,
tasbeeh, the Quran (reader, Madina mushaf, memorising, recitation check,
tafsir), listening and radio, hadith, the Quran's miracles, an AI companion
(«اسأل أثر»), stories, duas, tracking, reminders. One React codebase ships as
the website (www.athark.org, GitHub Pages) and as iOS and Android apps
(Capacitor 8), with native widgets, an Apple Watch app and a Wear OS tile.

## Stack

- React 19, TypeScript (`npx tsc -b`), Vite 8, Tailwind 4, zustand (persisted
  stores), @tanstack/react-query, Capacitor 8.
- Tests: Vitest (`npx vitest run`, ~340 files). Many tests read source files
  and assert on them; jsdom tests start with `// @vitest-environment jsdom`.
- Lint: `npm run lint` (0 errors expected; ~120 warnings are known).
- Full check: `npm run verify`.
- Chromium and Playwright are preinstalled in the cloud sessions: never run
  `playwright install`.

## Layout

- `src/App.tsx`: routes. `src/main.tsx`: start-up. `src/lib/packedData.ts`
  is imported first (iPhone data unpacking).
- `src/pages/`: most sections. `src/quran2/`: the Quran section (data,
  pages, reader, home, tajweed engine; see `docs/QURAN_V2*.md`).
  `src/hifz2/`: «الحفظ والتسميع» at `/quran/hifz` (its listener on Android
  is Java: `Ear*.java`, `Pocket*.java`, `org/athark/ear/`). `src/ard/`: the
  sheikh's page, a small site of its own at `/ard`, built by
  `tools/scripts/hifz2/ard.mjs` when the website is deployed.
- `src/components/ufuq/`: the «أفق» design. Three designs exist: classic,
  the new classic home, and «أفق» (`prefs.designMode`).
- `src/store/noorStore.ts`: the main persisted store (`noor_store_v1`).
  `src/quran2/store.ts`: the Quran's (`athar_quran2_v1`).
- `public/data/`: bundled data (hadith ~70 MB, Tanzil Quran text, tafsir,
  adhkar, video lists). `data/website/`: files only the website serves.
- `ios/App/`: the app, widgets (`AtharWidgets`), the Watch app
  (`AtharWatch`), Swift plugins. `android/`: the app, widgets, Wear OS
  (`wear/`), Java plugins.
- `supabase/functions/`: server functions (companion, leaderboard, khatma).
- `tools/scripts/`: build, release and data scripts.

## Rules that matter

- Arabic UI, right to left. Test at 360–430 px wide.
- Never change religious text (Quran, hadith wording); sources and licences
  are tracked in `docs/CONTENT_LICENSES.md`. The app reads one Quran text:
  Tanzil Uthmani (`public/data/quran2/`).
- Native-only behaviour goes through `Capacitor.isNativePlatform()` or
  `getPlatform()`. The website must keep working without it.
- Native builds run `tools/scripts/prepare-native-web.mjs ios|android` after
  `npm run build` and before `cap sync`. It leaves out web-only files and the
  sounds Android carries in `res/raw`, and packs iPhone data files as `.gz`.
- The Madina page fonts (604, about 93 MB) are not in the apps: phones fetch
  them after first open (`src/quran2/data/madinaAutoDownload.ts`).
- Back is one thing: the phone's button, the swipe and the arrows all go
  through `src/lib/backStack.ts` (what is open closes first) and
  `src/lib/appHistory.ts` (tabs, links up, sessions). Never `navigate(-1)` or
  `history.*` in a screen (a test checks this). While something is open the
  iPhone's edge swipe is the app's own (`src/lib/backSwipe.ts`), and a browser's
  back is sent back once that has closed (`closesFirst`). On phones:
  `tools/scripts/back-check/` (`back-check.yml`).
- Pages stay alive beneath the one opened over them, and their effects run
  again on the way back (`src/components/KeptScreens.tsx`). So an effect never
  sets back what the person typed or picked (a test checks this), and what
  another page may have changed is read again: `src/hooks/useOnReturn.ts`.
  Elements are looked for with `src/lib/onGlass.ts`, not in the whole
  document. A page that plays, listens or measures is not kept:
  `ENDS_OUT_OF_SIGHT` in `src/lib/keptScreens.ts`. A page that replaces its own
  address as it goes on (the reader, the mushaf) is one screen: `GOES_ON` there.
- One page gives way to the next in `src/lib/screenMotion.ts`; the router waits
  for a page's code (`src/lib/screens.ts`), so a route's page is always
  `lazyWithPreload`, never `React.lazy` (a test checks this). The page that
  leaves is still seen: what a page needs of the look around it hangs on its own
  `.screen` (as `data-cards` does) and not on `<html>`, and no `style` of its
  boxes is changed (the browser would check all of it again). Something new that
  is `position: fixed` inside a page joins `FIXED` there (a test checks this).
- A page that waits for its data shows its shape (`src/components/ui/PageShape.tsx`),
  not a line of words. Numbers among Arabic words go through `<Num>` or
  `inDigits` (١٢٣ in every design). A search box has `enterKeyHint="search"` (a
  test checks this).
- What is pressed shows it: `src/styles/press.css` dims every control that has no
  `:active` look of its own; a class that gets one joins the list there. In the
  styles it is always `:is(:active, [data-pressed])`: Android gives `:active` only
  once the finger has left, so `src/lib/tapped.ts` marks what is under it (tests
  check both). A page's own back arrow carries `data-page-back`: in «أفق» the
  bar has one (a test checks this).
- What covers the page (a sheet, a full-screen view) says so with `useOnBody`;
  no `body:has(…)` in the styles.
- Pin GitHub Actions to full commit SHAs (a test checks this).

## Releasing (every user-facing change)

1. `node tools/scripts/bump-version.mjs` (patch, and build +1), then
   `--check`.
2. `CHANGELOG.md`: a new top section, `## x.y.z (build n)`.
   `docs/PLAY_WHATS_NEW_x.y.z.txt`: Arabic, at most 500 characters (a test
   checks the length).
3. PR (draft) using `.github/PULL_REQUEST_TEMPLATE.md` headings; checks:
   CI (typecheck, lint, tests, build), iOS build, Android validation,
   CodeQL. A Maven Central 429 in the Android job is an outside flake.
4. Merging to `main` deploys the website (Deploy GitHub Pages); confirm with
   `https://www.athark.org/version.json`.
5. TestFlight: dispatch `ios-build.yml` on `main` with `upload=true`.
6. Google Play: dispatch `android-release.yml` on `main` (track `internal`).
   It signs with the upload key secrets and uploads keyless through Workload
   Identity Federation (`PLAY_WIF_PROVIDER`, `PLAY_SERVICE_ACCOUNT`
   variables); see `docs/ANDROID_RELEASE_AR.md`. The same run builds the
   Wear OS app (`android/wear`, version code 900000 + the phone's) and sends
   it to the watch's track (`wear:qa` for internal); with `production` it
   also sends an APK to HUAWEI AppGallery (`tools/scripts/appgallery-upload.mjs`,
   secret `HUAWEI_SERVICE_ACCOUNT_JSON`). Wear OS Play screenshots:
   `wear-screenshots.yml`.

## Testing in a browser

Build (`npm run build`), serve `dist` with an SPA fallback, and drive it with
Playwright at phone size. Seed `localStorage`:

- `noor_store_v1`: onboarding done, `designMode`, theme.
- `athar:permissions-asked:v1 = ["notifications","location","exactAlarm"]`.
- `athar_design_switch_seen = "1"`.

To look like the iPhone app, set `window.CapacitorCustomPlatform = { name:
"ios", plugins: {} }` before load (native plugins then do nothing).
