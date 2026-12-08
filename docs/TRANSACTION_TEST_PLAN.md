# Lottery Genius 2.6.0 — Transaction Test Plan

This is a release-gate checklist for the isolated `release/2.6.0-result-processing` branch. Use a fresh browser profile and disposable test data only. Do not test against a user's live records.

## Test setup

1. Open the beta build in a fresh browser profile (or clear only the beta origin's site data).
2. Confirm the footer reports 2.6.0 and the app opens without a storage error.
3. Record the browser/device, date, and test build commit SHA.
4. Use a fixed synthetic draw date and synthetic serials. Do not use a real prize claim or real ticket purchase.

## A. Result create / read / update / delete

- [ ] Create a Dear 1 PM result with all required fields and exact list sizes: 10 second, 10 third, 10 fourth, 100 fifth.
- [ ] Confirm the result appears once in Saved draw results and remains after reload.
- [ ] Edit the result's draw name and one prize number; confirm one result remains for that draw and the edited values persist after reload.
- [ ] Try saving a second result for the same lottery + date + draw time; confirm duplicate protection blocks it.
- [ ] Save another result for the same date but a different Dear draw time; confirm it is allowed.
- [ ] Save a Sikkim 6 PM result; confirm its draw time is 6 PM and it is distinct from Dear draws.
- [ ] Delete one result; confirm it disappears after reload, saved purchases/tickets remain, and alerts belonging to that exact draw are removed.
- [ ] Confirm deleting one draw does not delete alerts or results belonging to another draw.


### Additional purchase and result lifecycle checks

- [ ] Attempt to save a purchase with the selected quantity set to 5 but fewer than 5 ticket-entry rows present; confirm it is rejected before any purchase or ticket record is written.
- [ ] Edit an existing draw result without changing its draw identity; confirm exactly one result remains and its IndexedDB record ID and original created-at timestamp are preserved.
- [ ] Confirm the edited result receives a refreshed updated-at timestamp and winning-alert reconciliation uses that latest verification time.
- [ ] Edit a result to a different draw identity; confirm alerts for the old draw are removed and only eligible alerts for the new draw can be created.

## B. Prize matching and financial totals

Use distinct synthetic tickets so each precedence case can be isolated.

- [ ] 1st prize requires prefix + alphabet + all five main digits.
- [ ] 2nd prize matches the full five-digit main number regardless of prefix/alphabet.
- [ ] 3rd, 4th and 5th prizes match only the final four digits.
- [ ] When a ticket matches multiple prize tiers, only the highest tier is counted.
- [ ] Consolation uses the explicit consolation number; legacy records without it fall back to the first-prize main number.
- [ ] Leading zeroes remain intact in all 5-digit and 4-digit entries.
- [ ] Dashboard totals, history totals, net position and ROI agree with a hand-calculated test ledger.

## C. Winning-alert safeguards

- [ ] Only 1st- and 2nd-prize matches can create alerts.
- [ ] A ticket purchase timestamp later than the draw time cannot create an alert.
- [ ] A result saved before the draw time cannot create an alert.
- [ ] Importing or saving a historical draw cannot create a new alert.
- [ ] Editing a result reconciles alerts for that draw without duplicates and preserves read/unread state for unchanged alert keys.
- [ ] Deleting a result removes alerts for that draw only.

## D. Backup / restore integrity

- [ ] Export a local JSON backup containing purchases, tickets, results and alerts.
- [ ] Confirm the downloaded JSON parses and includes app name, schema version, export timestamp and records.
- [ ] Add a disposable record, then restore the backup after confirmation.
- [ ] Confirm the restored record count and each record type match the pre-export snapshot exactly.
- [ ] Reload the app and confirm restored data persists.
- [ ] Attempt to restore malformed JSON and an incompatible schema version; confirm restore is rejected and current records remain unchanged.
- [ ] Repeat with Google Drive only if OAuth is configured for the test account; verify latest-backup restore does not mutate data on a failed download/validation.
- [ ] If the Google app-data folder contains unrelated files or older non-JSON files, confirm Restore latest backup selects the newest `lottery-genius-backup-*.json` file only.

## E. Device acceptance

- [ ] Android Chrome: camera action opens camera capture.
- [ ] Android Chrome: Photos / Files action opens the picker.
- [ ] OCR fills fields but never saves automatically; missing/incorrect values can be edited manually.
- [ ] App reload/offline shell works after one successful online load.
- [ ] No console errors during create, edit, duplicate, delete, export or restore.

## Release decision

Do not label 2.6.0 release-ready until every applicable checkbox above is completed and the tester records the actual outcome. A JavaScript syntax pass or isolated logic test is not evidence of a full IndexedDB/browser transaction pass.


## Additional backup validation regression cases

- [ ] A backup with duplicate record IDs is rejected before current data is touched.
- [ ] A backup containing an unsupported record type is rejected before current data is touched.
- [ ] A backup containing a missing, zero, negative, fractional or unsafe-integer ID is rejected before current data is touched.
- [ ] A valid backup containing all supported record types restores successfully and preserves IDs.
- [ ] If restore is interrupted by a storage/transaction failure, verify the previous local records remain intact and no partial replacement is visible.


## Automated checks

The branch includes focused Node.js regression tests for prize matching and backup-envelope validation. GitHub Actions is configured to run these checks on branch pushes and pull requests. A successful CI run does not replace the browser/IndexedDB and Android acceptance checks above.


### Automated IndexedDB transaction coverage

The branch's Node test suite runs the persistence helpers against the in-memory IndexedDB API implementation supplied by fake-indexeddb. It verifies successful commits and forced aborts for purchase creation/edit, result edit, and backup restore, plus targeted delete behavior. These tests do not replace the manual Chrome/Android acceptance steps below.


### Chromium browser smoke test (automated)

GitHub Actions runs \`tests/browser.e2e.cjs\` in headless Chromium against the actual local app files using synthetic data. The current smoke flow verifies:
- [ ] App opens and browser IndexedDB initializes.
- [ ] Five-ticket purchase can be entered and saved; dashboard totals update.
- [ ] Complete dummy result can be entered and saved; the matching screen shows the expected 1st-prize ticket.
- [ ] History renders the purchase.
- [ ] Deleting the purchase removes its tickets from browser IndexedDB while preserving the result record.

The CI job records this automated run. It does not yet cover purchase/result editing, backup workflows, Google Drive, OCR, mobile camera/gallery or offline acceptance.


### Latest automated browser evidence

GitHub Actions run \`47914549048\` passed on 8 December 2026: 33/33 logic/IndexedDB tests, Chromium browser smoke test, and app syntax check. The browser flow verified purchase create/edit/delete, complete manual result entry and matching, history rendering, and result deletion. It uses synthetic data in a disposable browser context. Result editing through the UI, backup/restore, Google Drive, OCR, Android camera/gallery, and offline/service-worker acceptance remain outstanding.


### Local backup UI acceptance evidence

The latest successful Chromium CI run \`47914989168\` exercised local JSON export, verified the backup envelope and record types, deleted a dummy purchase, restored the downloaded backup through the file input, and confirmed that a malformed backup with duplicate IDs is rejected without clearing restored data. This does not cover Google Drive OAuth or network round-trip.


### Mocked Google Drive integration evidence

The Chromium suite now also stubs the Google Identity Services token client and intercepts Drive HTTP endpoints. CI verifies Bearer-token use, multipart backup upload payload, filtering unrelated/wrong-MIME files, selecting the latest eligible backup, and restoring/validating records into IndexedDB. Latest successful run: \`47915300227\`. This is not a real Google OAuth or real Drive-account acceptance test.


### Offline app-shell evidence

The first Chromium browser scenario now waits for service-worker activation, reloads to acquire a controller, then switches the browser context offline and reloads the app. The cached app shell and purchase workspace remain accessible. Latest successful CI run: \`47915524395\`. This is headless Chromium evidence, not Android device acceptance.


### Result-edit UI evidence

The Chromium suite now edits an existing saved result through the UI, waits for the asynchronous edit form to load its existing values, changes the draw name, saves, and verifies the new value persists with the same IndexedDB result ID. Successful CI run: \`47915773138\`.


### OCR parser regression coverage

The logic suite covers a standalone fifth-prize crop with no visible heading (100 four-digit values), exclusion of the printed ₹10,000 payout from 2nd-prize winning numbers, leading-zero preservation, OCR O-to-zero normalization, and duplicate token removal. Successful CI run \`47916593377\`: 36/36 logic/IndexedDB tests and 2/2 Chromium scenarios. These are synthetic OCR-text tests, not real-photo recognition accuracy tests.


### OCR date validation

OCR date metadata is now checked against actual calendar dates. Impossible dates and invalid leap days are rejected for manual correction; valid leap days are accepted. CI run \`47916863911\`: 37/37 logic/IndexedDB tests and 2/2 Chromium browser scenarios passed.


### OCR completeness and save-safety regression evidence

GitHub Actions run **47917679709** passed with 41/41 logic/IndexedDB tests, 3/3 Chromium browser integration scenarios, and the app JavaScript syntax check. Automated checks now verify that:
- [ ] The first-prize serial and consolation value are each present and correctly formatted.
- [ ] 2nd, 3rd, 4th and 5th prize sections contain exactly 10, 10, 10 and 100 values respectively.
- [ ] Missing, extra, malformed and duplicate values are reported rather than silently accepted or collapsed.
- [ ] Invalid calendar dates and draw times inconsistent with Dear/Sikkim schedules are flagged.
- [ ] The live completeness panel updates as values and draw metadata are edited.
- [ ] OCR completion never saves a result automatically; the user must review and explicitly submit.
- [ ] An incomplete or duplicate-containing result is blocked from saving, with no result record written.

The automated browser scenario uses synthetic manual form data to exercise the same validation path. Actual Tesseract recognition accuracy on real result posters, tilted/low-light images, and Android camera/gallery/Files workflows remains a manual device-acceptance item and has not been claimed as passed.


### Real-poster OCR row reconstruction checks

Run **47922677709** passed with 44/44 logic/IndexedDB tests, 3/3 Chromium browser tests, and app syntax validation. New synthetic OCR transcript fixtures model the three supplied poster layouts and verify complete fixed-width prize rows (five 5-digit values for 2nd prize, five 4-digit values for 3rd/4th prize per line), leading zeroes, duplicate retention, and rejection of incomplete rows. These tests validate parsing/reconstruction only; original-image Tesseract.js accuracy and Android camera/gallery behavior remain manual acceptance items.


### First-prize serial, draw metadata and orientation checks

GitHub Actions run **47923614329** passed with 46/46 logic/IndexedDB tests, 3/3 Chromium browser tests, and JavaScript syntax validation. New tests verify first-prize serial, date, draw number and official time parsing for all three supplied poster header patterns, plus header-quality scoring. The image pipeline now evaluates 0°, 90°, 180° and 270° orientations and runs multiple OCR modes on dedicated serial and metadata crops. This is not proof of real-image OCR accuracy; perspective correction and Android device acceptance remain outstanding.


### Result-image preprocessing and quality regression

Run **47924651581** passed: 46/46 logic/IndexedDB tests, 4/4 Chromium browser tests, and JavaScript syntax validation. New browser-level synthetic canvas checks verify fine rotation canvas geometry and low-light/low-detail warnings. The scan evaluates 0°/90°/180°/270° and then -4°/-2°/0°/+2°/+4° fine deskew candidates; only the selected header text is used. Quality is measured from original pixels before enhancement. Tests do not establish Tesseract accuracy on real photos. Full perspective/keystone correction remains unimplemented pending a dependable corner detector; Android camera/gallery acceptance remains required.


### Manual poster perspective correction

Run **47925585545** passed: 46/46 logic/IndexedDB tests, 5/5 Chromium browser tests, and JavaScript syntax validation. The new browser test rectifies a synthetic trapezoidal poster and checks output dimensions/content, plus rejection of incomplete and crossed corner selections. The result-photo panel now offers optional manual TL → TR → BR → BL corner selection and projective warp before OCR. The normal OCR path remains available. These synthetic tests do not establish Tesseract recognition accuracy on real poster photos or Android devices; manual device acceptance remains required.


### Real poster OCR spot check (non-CI, 8 December 2026)

Three user-supplied upright AVIF posters (Dear 1 PM, Dear 8 PM, Sikkim 6 PM) were checked with local Tesseract 5.5.0, not the app's Tesseract.js runtime. All three first-prize serials were read correctly; OCR identified the expected 10/10/10/100 prize-list sizes. One fifth-prize digit error remained (Dear 8 PM printed 7922 read as 1922). On Sikkim, full-page OCR initially confused three first-column values (1145/1194/1197), while the enlarged fifth-prize crop read them correctly. Treat OCR as draft-only and require visual verification of every digit. This is not Android/device acceptance or end-to-end app validation; no records were saved. Detailed findings are in RESULT_PROCESSING_AUDIT.md.


### OCR browser integration (CI pending)

Added a mocked Tesseract-worker Chromium test for the real result-photo scan orchestration. It supplies a complete header and 2nd–4th prize sections but only 99 fifth-prize values, then asserts the form is populated as an editable draft, completeness reports 99/100, and no result is auto-saved. This is a deterministic integration test, not OCR accuracy validation. Tesseract.js CDN URL is pinned to 5.1.1. Commit 815aa5870acfebfe5cf6c6991d944a960b489278; no matching Actions run was available at documentation time, so execution is pending. Android device acceptance remains outstanding.


### OCR review-only integration and mobile input assertions — CI pending

The mocked Chromium test now generates a valid 1200×1600 synthetic PNG, verifies the scan form shows 99/100 fifth-prize values as review-required, and confirms IndexedDB contains no saved result after OCR. It also checks camera input `accept=image/*` with `capture=environment` and gallery input `accept=image/*` without a capture hint. Latest commit a8c7850bdf2cef422e1ca319548a39acf2a1e066 has no returned GitHub Actions run or combined status, so these additions remain CI-pending. This does not test Android permissions/device launch or real Tesseract recognition.


### Mobile viewport camera/gallery simulation — PASS

GitHub Actions run **47928797579** passed: 46/46 logic/IndexedDB tests, 7/7 Chromium browser tests, and app syntax check. New mobile-emulation test uses 390 × 844 viewport, deviceScaleFactor 2, touch enabled; verifies no horizontal overflow, camera/gallery buttons visible, button-to-input routing, and gallery image selection status. The run also confirms mocked OCR incomplete 99/100 draft remains unsaved. This is Playwright Chromium mobile emulation, not real Android hardware acceptance. Camera permission prompts, OEM picker intents, EXIF rotation, real Tesseract.js recognition, and device performance remain unverified. No safe isolated HTTPS preview is configured; production Pages must not be overwritten.


### Result-save button gating regression — PASS

GitHub Actions run **48014786274** passed: 47/47 logic/IndexedDB tests, 7/7 Chromium browser tests, and app syntax check. Automated browser assertions confirm:
- [ ] Save starts disabled when the result form opens.
- [ ] Missing required numbers keep Save disabled.
- [ ] Completing all required fields with valid, non-duplicate values enables Save.
- [ ] Adding a duplicate immediately disables Save again.
- [ ] Direct submit-event attempts still hit the independent save-handler validation; incomplete/duplicate data is not written to IndexedDB.

The automated assertions above passed in CI. Remaining manual acceptance: open the isolated preview on Android, confirm the disabled appearance is visually clear, and verify it becomes enabled only after all required fields are completed. No production deployment has been made.


### Sikkim composite-poster prize-row OCR regression — PASS in CI; real-device OCR pending

Regression fixtures now cover OCR output where a prize label is merged into the left edge of a five-number row, including 5-digit 2nd-prize rows and 4-digit 3rd/4th-prize rows. Additional coverage verifies separately tokenised values, leading zeroes, and preservation of duplicate OCR readings for explicit review.

GitHub Actions run **48060220581** passed:
- 49/49 logic and IndexedDB tests.
- 7/7 Chromium browser integration tests.
- App JavaScript syntax check.

A local native Tesseract 5.5.0 diagnostic of the user-supplied Sikkim 6 PM poster returned the expected counts for 2nd–5th prize sections (10, 10, 10 and 100). This diagnostic is not equivalent to the app's Tesseract.js 5.1.1 worker or Android gallery workflow. Re-test the same original image through Photos/Files on the Android preview when available; compare each extracted number visually and do not save until every field is verified. No production deployment has been made.
