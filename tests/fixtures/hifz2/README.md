# Recorded inputs and answers of the listener (V2 of «الحفظ والتسميع»)

`ear.bin.gz` holds what the listener's model gave for the first 40 to 46 seconds of three recitations: for each
20 ms its log-probabilities (rounded to a sixteenth) and how loud it was, and the same again for the moments that
were heard a second time. There is no sound in it. `ear.expected.txt` holds what the listener told and remembered, word
after word as it was said (`walk`: the word, the frame, and how it stands), and when each word came back on the page
(`shown`).

Two listeners must give exactly these answers: the TypeScript one (`src/hifz2/ear`, tested by
`tests/hifz2Ear.test.ts`) and the Java one of the Android app (`android/app/src/main/java/org/athark/ear`, tested by
`ListenerTest.java`). When a rule is changed on purpose, change it in both, and record the answers again:
`RECORD_EAR=1 npx vitest run tests/hifz2Ear.test.ts` writes them down anew.

The recitations (`test-027`, `train-036`, `train-089`) are from **nurlingo/quran-recitation-events**,
https://huggingface.co/datasets/nurlingo/quran-recitation-events, licensed CC BY 4.0
(https://creativecommons.org/licenses/by/4.0/). Changed: only the model's numbers are kept, for a part of each.
