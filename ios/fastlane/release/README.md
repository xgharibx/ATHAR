# Active App Store upload set

Fastlane reads the listing and screenshots from this release directory. Arabic (Saudi Arabia) is the sole active listing localization. English files are retained as an archive and are not uploaded. The active metadata also includes the app categories, copyright, and review contact/notes.

## Screenshots

- Ten iPhone 6.9-inch pictures: `1320 × 2868` JPEG.
- Ten iPad 13-inch pictures: `2064 × 2752` JPEG.
- Two Apple Watch (Series 10) pictures: `416 × 496` JPEG, the prayers and tasbeeh screens captured on a watchOS simulator by the «Apple Watch screenshots» workflow (run of 2026-12-09). They must stay in this folder: the upload deletes every picture set of the language before it uploads, so a set that is not here is lost from the listing.
- Order: cover, Madina mushaf, adhkar and the garden, memorising and reciting, «اسأل أثر», listening, the Quran's miracles, the courses, prayer times, everything in two designs.
- They are designed pictures, not plain screenshots. The screens in them are captures of the 1.2.169 website at phone and iPad sizes, with sample data. The device frames, status bars, garden and headlines are drawn around them. They were not taken on an iPhone or iPad.
- The earlier English pictures are kept in `archive/screenshots-en-US`, outside the uploaded folder. Every language folder inside `screenshots/` is uploaded, whatever the `languages` setting says, and a folder for a language the listing does not have adds that language to it, with no description.

Review these images before uploading. The metadata workflow uploads the listing text and screenshots only; it does not upload a build or submit the app for review. It runs by itself on any push to `main` that changes this folder, and Apple accepts it only for a version that can still be edited (not one waiting for review or in review).

## Checks required before App Review

- Core features and Ask Athar are available without sign-in. Optional cloud sync and account deletion require account access through an email magic link. App Review notes explain the no-sign-in path; check the iOS build for any unexpected account gate before submission. Do not commit credentials here.
- The screens in the pictures come from the website. Compare them with the iOS TestFlight build before submission, and replace any picture that does not accurately represent the iOS app.
- App Review requires a working phone contact in App Store Connect. The phone number is intentionally entered manually and is not stored in this repository.


## Support URL

The bilingual support page is `https://www.athark.org/support.html`; it uses the confirmed support email and links to the privacy policy. The App Store metadata points to this page.
