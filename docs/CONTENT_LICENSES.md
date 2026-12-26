# Content and Asset Licence Register

Every piece of content and every asset in Athar that Athar did not create, with where it comes from, the terms it is used under, and whether those terms have been confirmed. Software packages are covered separately by the generated `third-party-licenses.txt` published with the app.

**Status**

- **Confirmed**: the licence is recorded in this repository or stated by the source.
- **To confirm**: the source is known, but its terms for use in an app have not been checked and recorded.
- **Unresolved**: no licence could be established. Replace the asset or obtain written permission before the next store release.

Update this file in the same pull request as any change to bundled content.

## Bundled in the app


The screens of the Quran section and «السماع» show no source lines; every source and licence below is listed for users in the privacy policy, under «مصادر المحتوى وتراخيصه» (`public/privacy.html#sources`, and `#sources-en`).

| Asset | Location | Source | Terms | Status |
|---|---|---|---|---|
| Quran text (Uthmani script), website only | `data/website/data/quran.json` (served at `/data/quran.json` for the companion's server function; not in the app) | Not recorded | The text must be reproduced exactly; most publishers also require attribution | To confirm, or retire once the server function reads the Tanzil text |
| Quran text for the whole app (Tanzil Uthmani 1.1) | `public/data/quran2/tanzil-uthmani.txt` | Tanzil Project (tanzil.net), fetched by `tools/scripts/quran2/fetch-tanzil.mjs` | CC BY 3.0: verbatim copies only, the source named with a link to tanzil.net, and the copyright block kept in the file | Confirmed; the file is unchanged (a test rebuilds every line from the parsed words), and the credit is shown in the section |
| Quran metadata for «القرآن الكريم» (Tanzil 1.0) | `public/data/quran2/tanzil-meta.json` | Tanzil Project | CC BY 3.0, with attribution | Confirmed; the notice travels in the file and the credit is shown in the section |
| English translation | `public/data/quran-en-sahih.json` | Saheeh International | Copyrighted translation | To confirm: permission for redistribution in an app |
| Tafsir al-Muyassar | `public/data/tafseer-muyassar.json` | Retrieved through alquran.cloud (`tools/scripts/download-tafseer.mjs`); work of the King Fahd Complex | Publisher's terms | To confirm |
| Hadith collections (nine books, Nawawi, Qudsi) | `public/data/hadith/*.json` | `fawazahmed0/hadith-api` (`tools/scripts/import-hadith.mjs`) | That project's licence | To confirm: record the licence stated in that repository |
| Hadith gradings | `public/data/hadith/dorar-takhrij-bundled.json` | Dorar hadith encyclopedia (dorar.net) | Dorar's terms of use | To confirm |
| Hadith explanations | `public/data/hadith/sharh/*.json` | HadeethEnc (hadeethenc.com) | HadeethEnc's terms of use | To confirm |
| Ibn al-Qayyim excerpts | `public/data/sources/ibn-qayyim-wikisource.txt` and derived data | Arabic Wikisource | CC BY-SA 4.0: attribution, and the excerpts stay under the same licence | Confirmed; attribution must remain visible in the app |
| Quran font (Uthmanic Hafs) | `public/fonts/quran/hafs/` | King Fahd Complex for the Printing of the Holy Quran | Publisher's font licence | To confirm |
| Brand font subset (Noto Naskh Arabic) | `public/fonts/intro/` | Google Fonts | SIL Open Font License 1.1 (`OFL.txt` alongside) | Confirmed |
| Adhan recording (Ahmad al-Nafees) | `public/sounds/prayer-alerts/`, `android/app/src/main/res/raw/` | `Kiwifu/adhan-mp3` | The collection is described as free for Islamic apps but carries no licence file | Unresolved |
| Bird sounds | `public/sounds/reminders/birds.mp3` | Not recorded | None recorded | Unresolved |
| Pulse animation | `src/styles/homePulse.css` (drawn in CSS) | Created for Athar | Owned by Athar | Confirmed |
| Expected pronunciation of every word for the tajweed check (with the tafkhim / tarqiq of its ر, ل and ا) | `public/data/quran2/tajweed/*.json.gz` | Computed with quran-transcript 0.6.4's phonetizer (`tools/quran2/tajweed/pieces.py`) from its Uthmani text | MIT (quran-transcript); the Quran text itself is reproduced exactly | Confirmed |
| Every word of the Quran by its sounds, for the listener of «الحفظ والتسميع» (sounds only; the words shown are Tanzil's) | `public/data/hifz2/words.bin.gz` | Computed from the row above by `tools/scripts/hifz2/words.mjs` | As the row above | Confirmed |
| Places of the Quran that are like each other and yet part, for «المفترقات» in «الحفظ والتسميع» (word numbers only) | `public/data/hifz2/twins.txt` | Worked out by `tools/scripts/hifz2/twins.mjs` from the Tanzil text and the row above; no list of similar ayahs by anyone else was used | As the row above | Confirmed |
| How often people who recite rightly are heard to say one sound as another (counts only, no recordings) | `public/data/hifz2/voices.txt` | Counted by Athar over 11,476 words from `RetaSy/quranic_audio_dataset` (CC BY 4.0), `obadx/qdat_bench` (Apache-2.0), `sobolev210/quran-recitation-errors` (MIT) and ten recitations served by Quran.com | As those sets; the table is Athar's own | Confirmed |
| Where Sheikh al-Husary stops for the student in his teaching recitation (word numbers only, no sound) | `public/data/hifz2/breaths.txt` | Worked out by `tools/scripts/hifz2/breaths.mjs` from the word times of four recitations served by Quran.com, and from the silences measured in his own | As «Word timings and recitation audio» below | To confirm |
| Three sayings of early teachers, for the lesson of «الحفظ والتسميع» | `src/hifz2/lesson/sayings.json` | «جمال القراء وكمال الإقراء» of as-Sakhawi (d. 643 AH) and «أبجد العلوم» of Siddiq Hasan Khan (d. 1307 AH), as al-Maktaba al-Shamela has them, cut out by `tools/scripts/hifz2/sayings.mjs` | Old works, no longer in copyright | Confirmed |
| Recorded inputs of the listener's tests (the model's numbers for parts of three recitations; no sound) | `tests/fixtures/hifz2/` | `nurlingo/quran-recitation-events` on Hugging Face | CC BY 4.0: credited in the folder's README | Confirmed |
| Tajweed rule engine | `src/quran2/tajweed/imam.ts` | Port of `imam.py` from HisnLabs Tajweed v2 | Apache-2.0: notice kept in the source and credited in the app | Confirmed |
| The models of «أفق»'s garden: the bostan, the rise behind it with its mosque, the trees that grow on it, the palm, the pomegranate and the cypress | `src/assets/garden/` | Modelled in code for Athar and rendered by its own tool (`tools/garden-models`): no photograph, no bought or copied model; the mosque is of no real place | Owned by Athar | Confirmed |
| Madina page border and vine ornaments | `public/data/quran2/ornament/` | Drawn for Athar | Owned by Athar | Confirmed |
| Printed-page layout bundled for «مصحف المدينة» (the line of each word on the 15-line Madani page) | `public/data/quran2/madina-layout.json.gz` | Line numbers from Quran.com API v4 (`word_fields=line_number`), stored with the app so the page opens offline; the words themselves are Tanzil's | Provider's terms | To confirm (as the fetched layout below) |
| The page on which a sheikh marks a recitation he was sent (`www.athark.org/ard/`, website only): each page's words, their lines and their glyph codes, a small file for each | built into `dist/ard/pages/` by `tools/scripts/hifz2/ard.mjs` from the Tanzil text and the row above | As those two; the letters come from the King Fahd Complex's fonts, which the browser fetches from Quran.com (below) | As those two: every file names Tanzil, and so does the page, with a link | To confirm (as the layout) |
| «السماع» catalogue (reciters, recitations, surah lists; no audio) | `public/data/listen/catalog.json` | mp3quran.net API, QuranicAudio, Internet Archive (archive.org) | Providers' terms; the audio is streamed from them, not bundled | To confirm |
| Numbers and titles of 6,213 published fatwas, for «اسأل أثر» to search (not in the app; the fatwas themselves are not copied) | `data/ask/fatwas-eg.txt` | Dar al-Ifta al-Misriyya, from the page list it publishes for search engines (`dar-alifta.org/ar/sitemap.xml`), by `tools/scripts/refresh-athar2-fatwas.mjs` | Facts with a link to the house's page. A letter asking for its blessing is still to be sent | To confirm |
| Search index of the Quran, al-Muyassar, the hadith books and their explanations, for «اسأل أثر» | Made by `tools/scripts/build-athar2-library.mjs` | The app's own files listed above | Word numbers only: no text is copied into it, and the texts are read from the files above, unchanged | Confirmed |
| Interface and reading fonts (IBM Plex Sans Arabic, Amiri, Amiri Quran, Cairo, Tajawal, Scheherazade New, Noto Naskh Arabic, Reem Kufi) | Bundled from npm `@fontsource*` | SIL Open Font License 1.1 | Confirmed |
| Logo, app icon, splash artwork | `public/logo.svg`, `public/icons/`, native projects | Created for Athar | Owned by Athar | To confirm: if a designer made them, hold a written assignment of rights |

## Fetched while the app runs

Nothing in this table is redistributed by Athar; the app requests it from the provider. Each provider's terms still apply.

| Content | Provider | Terms to respect | Status |
|---|---|---|---|
| Recitation audio | EveryAyah | Provider's terms | To confirm |
| Word-by-word data and translations | Quran.com / Quran Foundation | Developer terms, including limits on caching | To confirm against the current terms |
| Tafsir editions | `spa5k/tafsir_api` through jsDelivr | That project's licence and the publishers' terms | To confirm |
| Similar-verses data | `Waqar144/Quran_Mutashabihat_Data` through jsDelivr | That project's licence | To confirm |
| Morphology for «القرآن الكريم» (roots, lemmas, grammar of every word) | Quranic Arabic Corpus 0.4 (corpus.quran.com), Arabic edition `mustafa0x/quran-morphology` at commit 8f38b39, through jsDelivr | GNU GPL 3.0: credit with a link to corpus.quran.com; not redistributed by Athar | Confirmed; credited with a link wherever it is shown |
| Word timings and recitation audio for «القرآن الكريم» (and for «الحفظ والتسميع»: on Android the seconds of a recording that it plays with the phone locked are kept in the app's cache, 80 MB at most, `PocketSound.java`) | Quran.com / QuranicAudio (`api.qurancdn.com`, `download.quranicaudio.com`) | Provider's terms | To confirm |
| Seven Arabic tafsirs for «القرآن الكريم» | Quran.com API v4 | Provider's and publishers' terms | To confirm |
| Translations of the meanings for «القرآن الكريم» (18 languages) | Quran.com API v4 | Provider's and translators' terms | To confirm |
| Word-by-word meanings for «القرآن الكريم» (8 languages) | Quran.com API v4 (`words=true&language=`) | Provider's terms | To confirm |
| Printed-page layout for «القرآن الكريم» (the line of each word on the 15-line Madani page) | Quran.com API v4 (`word_fields=line_number`); only line numbers are used, the words are Tanzil's | Provider's terms | To confirm |
| «مصحف المدينة» page fonts for «القرآن الكريم» (QCF V2, one font per page) and their glyph codes | King Fahd Complex for the Printing of the Holy Quran fonts, served by Quran.com (`static.qurancdn.com`, `code_v2`). Not in the repository or inside the apps: the iPhone and Android apps fetch all 604 (about 93 MB) in the background after they open (`src/quran2/data/madinaAutoDownload.ts`), and the website fetches each page's font as it is read; either way they are kept on the device | The Complex's and the provider's terms | To confirm |
| «مصحف المدينة» tajweed colour fonts (QCF V4: COLRv1, or OpenType-SVG on Apple devices) | King Fahd Complex fonts served by the Quran Foundation (`verses.quran.foundation`), same glyph codes as V2; fetched as data and kept on the device | The Complex's and the provider's terms (the provider asks for credit and allows use as an integral part of an app) | To confirm |
| The tafkhim / tarqiq head of the same model | `public/data/quran2/tajweed/tafkheem.onnxpatch` (8.6 KB), its weights read from `model.safetensors` at the same revision (`tools/quran2/tajweed/tafkheem_patch.py`) and appended to the model on the device | Apache-2.0 (as the model) | Confirmed |
| The tajweed model (HisnLabs Tajweed v2, int8 ONNX) | Hugging Face `Hisnlabs/tajweed-v2` at revision b3b0503d, downloaded once and checked against its SHA-256 | Apache-2.0 (base encoder tarteel-ai/whisper-base-ar-quran, Apache-2.0; teacher labels obadx/muaalem-model-v3_2, MIT) | Confirmed; credited where the engine is offered |
| ONNX Runtime for Android (1.31.1), for the listener of «الحفظ والتسميع» | Maven Central, `com.microsoft.onnxruntime:onnxruntime-android`; its usage reports to Microsoft are taken out of the manifest and turned off in the code | MIT | Confirmed |
| ONNX Runtime Web's WebAssembly (1.31.1) | jsDelivr (npm `onnxruntime-web`), downloaded once and checked against its SHA-256 | MIT | Confirmed |
| Tafsirs given to «اسأل عن الآية» (the AI answers from them) | Quran.com API v4, fetched by the Athar server for the asked ayah | Provider's and publishers' terms | To confirm |
| Prayer times | AlAdhan | Provider's terms | To confirm |
| Nearby mosques | OpenStreetMap through Overpass | ODbL: credit "© OpenStreetMap contributors" where the data is shown | Confirmed; credit is shown on the mosques screen |
| Hadith lookups for the assistant | Dorar (dorar.net) | Dorar's terms of use | To confirm |
| Pages of the tafsirs, the four schools' books, the seerah, gradings of hadith and fatwas, for «اسأل أثر» (`supabase/functions/athar2/shamela.ts`) | al-Maktaba al-Shamela, through its public service for AI assistants (`mcp.shamela.ws`) | Its terms of 19 September 2026: free, read only, for lawful research, reading and citation; a page is opened before it is cited; its limits are not to be passed; rights in modern books stay with their owners. «اسأل أثر» shows short passages with the book, the volume and page, and a link | Confirmed for testing; write to them before V2 opens to everyone, because of the number of people |
| Fatwas read in full for «اسأل أثر» (`supabase/functions/athar2/fatwas.ts`) | Dar al-Ifta al-Misriyya (`dar-alifta.org`) | The house's robots.txt lets automated readers open these pages (read 23 December 2026). A short part is shown, with the number, date, mufti and a link | To confirm by letter |
| Today's price of gold, for the zakat sum in «اسأل أثر» (`supabase/functions/athar2/prices.ts`) | `gold-api.com` | Free, and allowed in apps by its terms | Confirmed |
| Exchange rates, for the same sum | `exchangerate-api.com` (open access) | Free, commercial use allowed, with a link "Rates By Exchange Rate API" where they are used | Confirmed; the link must be shown where the sum is shown |
| Assistant web sources | The sites in `supabase/functions/companion/sources.ts` | Short excerpts with a link to the source page | Confirmed practice; excerpts are limited in length and always linked |
| «السماع» recitations, night prayers of the two Harams, tawasheeh | mp3quran.net, QuranicAudio, Internet Archive (archive.org), streamed from their sources (and saved on the device when the user downloads them) | Providers' terms | To confirm |
| Video and radio | YouTube, Qurango, RadioJar | Played through the providers' own players and streams | Confirmed practice |
| Language model | OpenAI (GPT-6 Luna) | OpenAI API terms and usage policies | Confirmed; described in the privacy policy |

## Open items

1. Record the publisher and edition of the Quran text.
2. Confirm redistribution terms for the Saheeh International translation, or fetch it from a licensed provider instead of bundling it.
3. Replace the adhan recording and the bird sound with recordings that carry a clear licence, or obtain written permission.
4. Record the licence of each data project named above, with the revision that was imported.
5. Confirm ownership of the logo and artwork in writing.
