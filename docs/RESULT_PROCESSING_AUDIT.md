# Lottery Genius 2.6.0 — Result Processing Audit

Audit baseline: `main` at `53ecc8680053da68446c7b72c5c3c2cf7e1eee78` (footer reports 2.5.5).
Working branch: `release/2.6.0-result-processing`.
Production/default branch is unchanged.

## Existing architecture confirmed

- Mobile-first PWA; static HTML/CSS/JavaScript.
- IndexedDB database: `LotteryGenius`; object store: `records`; schema version 1.
- Ticket purchases and individual tickets are separate records.
- Draw results are stored as result records in the same object store.
- Backup/restore serializes the records array; changes must remain backward-compatible with schema version 1 unless a migration is deliberately designed.
- Dear Lottery has 1 PM and 8 PM draws; Sikkim has 6 PM draws.
- Result entry stores consolation number, draw number/name/date/time, prize number arrays, OCR text and verification timestamp. Winner-location capture is intentionally out of scope for this release.
- Existing matcher applies 1st > 2nd > 3rd > 4th > 5th prize precedence. Consolation is checked after those prize matches.
- Winning alerts are restricted to 1st and 2nd prizes.

## Findings that must be addressed before release

1. **OCR coverage is incomplete.** The current result OCR attempts to extract the first-prize serial and 2nd–5th prize number lists. It does not reliably extract draw date, draw time, draw name, draw number, seller/drawer details or consolation number.
2. **OCR parsing is fragile.** It assumes prize headings appear as recognizable text lines and processes the entire image in one Tesseract page-segmentation pass. Official result posters contain promotional panels and multiple draw advertisements; unrestricted text extraction can collect unrelated numbers.
3. **Consolation validation defect.** The current consolation-number validation regex is over-escaped in the JavaScript source. It needs correction and a regression test before result saving is trusted.
4. **Image-source UX.** The result file input accepts images and does not force camera capture, but it does not provide clearly labelled separate actions for taking a photo and choosing an existing image/file. Make both paths explicit and retain a manual-entry fallback.
5. **No OCR confidence/verification gate.** Extracted values are written into fields, but there is no structured indication of missing sections, expected number counts, or suspicious values. The user must remain the final verifier before saving.
6. **Metadata needs a stable structure.** Preserve existing fields and backup compatibility. Add seller/drawer details only as optional fields when they can be extracted or entered without confusing the draw identity.
7. **Regression protection is needed.** Test all three official poster layouts supplied as references: Dear 1 PM, Dear 8 PM and Sikkim 6 PM. Test prize precedence, consolation matching, leading zeroes, duplicate results, editing, backup/restore and old saved records.

## Official poster reference cases supplied by the user

- Dear Lottery (Nagaland), 1 PM, Wish Sunday, 06/12/2026; first-prize serial 82J 43628.
- Sikkim State Lottery, 6 PM, Empire Sunday, 06/12/2026; first-prize serial 82H 45956.
- Dear Lottery (Nagaland), 8 PM, Magic Sunday, 06/12/2026; first-prize serial 35D 39999.

The full number lists must be transcribed and compared against the supplied poster images during OCR acceptance testing. Do not treat OCR output as authoritative without visual verification.

## Implementation order for 2.6.0

1. Add explicit camera and gallery/files image selection while retaining manual entry.
2. Correct and test the consolation-number validation defect.
3. Replace broad full-image number harvesting with section-aware extraction and targeted image regions/passes.
4. Extract draw metadata (date, time, draw name/number, first-prize serial and consolation number) where confidence is sufficient; leave uncertain fields visibly unverified.
5. Extract 2nd–5th prize lists with leading zeroes preserved and expected-count checks.
6. Add a verification summary before save; never auto-save OCR output.
7. Run the three supplied poster cases plus matching/backup regression tests.
8. Update app cache/version labels and README only after tests pass.

## Non-goals

- Do not redesign the app or change the Lottery Genius name.
- Do not copy another lottery website's interface or features.
- Do not add prediction or guaranteed-winning claims.
- Do not alter the existing main branch or deployed 2.5.5 baseline during development.

## Development update — segmented OCR and location scope

- Winner-location capture has been removed from the 2.6.0 form and OCR workflow. It is not a release requirement.
- Result-photo OCR now processes three separate image bands: header, 2nd–4th prize area, and 5th-prize table. This is intended to reduce promotional-ad contamination.
- Header date parsing accepts both four-digit and two-digit years and normalizes two-digit years to 20xx.
- Service-worker shell cache advanced to v15 for the updated branch assets.
- JavaScript syntax checks passed for `app.js` and `sw.js`. No location UI/OCR references remain in `app.js`.

### Real poster image diagnostic (local Tesseract crop test)

The three supplied posters were processed using the same approximate header / prize / fifth-prize crop bands used by the branch implementation. This is a local OCR diagnostic, not yet a full Android browser end-to-end test.

- Dear 1 PM: header OCR found draw number 58 and date 07/12/26, but did not consistently read the complete first-prize serial. The fifth-prize crop yielded 98 distinct four-digit tokens in the raw OCR diagnostic.
- Dear 8 PM: the fifth-prize crop yielded 100 distinct four-digit tokens. Header OCR did not reliably recover all first-prize/header fields.
- Sikkim 6 PM: header OCR found draw number 62, date 07/12/26 and the first-prize serial in one pass. The fifth-prize crop yielded 101 distinct four-digit tokens, indicating a likely promotional/footer false positive or OCR duplication.

These raw token counts are diagnostic only; they are not a verified app extraction score. The form's exact-count validation must continue to block saving unless the user verifies and corrects all prize sections. First-prize serial, metadata and all prize numbers still require manual visual verification. Android camera/gallery behaviour, complete browser flow, prize matching, winning alerts and backup/restore regression tests remain outstanding.

## Follow-up OCR tuning — three supplied poster images

The three user-supplied poster images were located in the working runtime and tested with local Tesseract using the same region boundaries as the app, with multiple page-segmentation settings and scale factors. This is a useful image-level diagnostic, but it is not a substitute for running the exact Tesseract.js browser workflow on Android.

Changes made:
- Header and 2nd–4th prize regions now use a smaller enlargement factor, based on the best header serial recognition observed in the three samples.
- The 5th-prize region uses a larger enlargement factor.
- The 5th-prize grid is OCR'd twice (page segmentation modes 6 and 11). If either pass returns exactly 100 four-digit tokens, the mode-11 pass is preferred when it also has an exact count. Otherwise, the closest count is shown and the normal save validation still blocks incomplete/over-count data.
- A parser defect where draw-number output referenced an undeclared variable was fixed. Draw number is now explicitly extracted from a labelled DRAW NO / DRAW NUMBER line.

Local Tesseract diagnostic at the tuned image scale:
- Header serial: all three sample serials were recoverable in at least one tested scale/segmentation combination: 99A 25246, 79B 76692, and 97B 99983.
- Fifth-prize table: the mode-11 pass returned 100 four-digit tokens for each of the three posters. This count alone does not prove every token is correct; manual visual verification remains mandatory.
- The 2nd–4th prize area is not yet consistently perfect. Some 3rd/4th values were missed or misread in local OCR, so exact-count validation and manual correction remain important.

Regression checks run after the code changes:
- app.js syntax: pass.
- sw.js syntax: pass.
- Winner-location UI/OCR references: none.
- Parser unit tests across all three known first-prize serials, dates and draw numbers: pass.
- Prize matching tests for 1st through 5th, no-prize, and overlapping-category precedence: pass.
- Leading-zero preservation test: pass.

Still outstanding: exact browser/Tesseract.js OCR validation, Android camera/gallery/files behaviour, complete save/edit/duplicate-result flows, real IndexedDB backup/restore round trip, and winning-alert timing against real purchase timestamps. Version 2.6.0 is not ready for release.

## Winning-alert safeguard

A review of the alert flow found that importing an old draw result could create alerts for historical tickets if those tickets had been purchased before the draw. The alert generator now exits unless the result draw date is the device's current local date, in addition to requiring the result to be saved after the draw time and the ticket purchase to predate the draw. This keeps imported historical results from generating new alerts. Full IndexedDB integration testing is still pending.

## Result-save workflow review — runtime defects found and fixed

A focused review of the save-result path exposed issues that syntax-only checks could not catch:

1. The save handler referenced result form values (`consolationNumber`, `drawName`, `drawNumber`, and prize arrays) without reading them from the form. The handler now reads these fields and runs the existing digit-length parser before completeness checks.
2. The duplicate-result check referenced `drawTime` while the form value was held in `time`. The save handler now normalizes the selected value into `drawTime`.
3. The result-time selector did not offer 6 PM, and switching to Sikkim did not set the hidden selector to 6 PM. The selector now includes 1 PM, 6 PM and 8 PM; switching to Sikkim forces 6 PM, and switching back to Dear normalizes to 1 PM or 8 PM.

Focused runtime checks:
- Save handler successfully reaches the duplicate-result guard with all required fields populated and reports the expected duplicate message (rather than throwing a ReferenceError).
- Prize matching tests: 1st through 5th prize, no prize, and highest-prize precedence: 7/7 pass.
- Four-digit parser retains leading zeroes.
- Sikkim 6 PM option and forced selection checks pass.
- app.js and sw.js syntax checks pass.

These checks are targeted code-level tests, not a full real-browser transaction test. The next remaining validation is a full save/edit/delete and IndexedDB backup/restore round trip with a browser-like test environment, followed by Android testing.


## Transaction workflow review — follow-up fixes

A further source review found three consistency defects and addressed them on the development branch:

1. **Consolation history calculation:** History & insights now uses the explicit consolation number and falls back to the first-prize main number only for legacy result records where the consolation field is absent. The dashboard calculation already used this rule.
2. **Stale winning alerts after edits:** Alert reconciliation now runs for every saved/edited result. For results that are historical, saved before draw time, or otherwise ineligible for new alerts, the desired alert set is empty and stale alerts for that draw are removed. Eligible current-day alerts are still restricted to tickets purchased before draw time and 1st/2nd prize matches.
3. **Result deletion cleanup:** Deleting a saved draw result now removes alerts associated with that exact draw in the same IndexedDB transaction. Purchases, ticket records, and alerts for other draws are retained.

Validation completed in this pass:
- JavaScript parse/syntax check for the updated `app.js`: PASS.
- Source-level review confirms the result-delete cleanup and alert reconciliation paths are present.
- Added `docs/TRANSACTION_TEST_PLAN.md` with create/read/update/delete, prize precedence, consolation, alert timing, backup/restore, and Android acceptance checks.

Still NOT completed:
- Full browser IndexedDB create/edit/delete transaction run.
- Real local JSON backup/restore round trip.
- Google Drive backup/restore against an authorised test account.
- Android camera/gallery picker and OCR flow.
- Full synthetic ledger comparison of dashboard and history totals.

**Release status remains: NOT READY.** Syntax validation and source review do not replace end-to-end browser/device tests.


## Development update — backup restore validation hardening

- Added one shared backup-envelope validator for local JSON and Google Drive restore.
- Restore now rejects unsupported record types, duplicate IDs, non-object records, and missing/invalid positive safe-integer IDs before starting the destructive replace transaction.
- Existing data is therefore not cleared for these validation failures. Valid backups still replace records atomically through one IndexedDB readwrite transaction.
- JavaScript parse check after this change: PASS.
- Still not verified in a real browser: actual IndexedDB rollback, downloaded-file contents, Google OAuth/Drive round trip, and Android camera/gallery/OCR. Do not treat this as release approval.


## Automated regression harness added

- Added `tests/logic.test.cjs`, which extracts the live prize-matching and backup-validation functions from `app.js` and checks first-prize serial matching, second-prize full-number matching, 3rd–5th suffix matching and precedence, plus backup envelope/record validation.
- Added `.github/workflows/logic-tests.yml` to run the focused tests and `node --check app.js` on pushes and pull requests to the 2.6.0 development branch.
- GitHub Actions run lookup for the workflow-creation commit returned no run at the time of this audit. Therefore CI execution is pending and no automated test result is claimed yet.
- This suite is deliberately a pure-logic regression check. It does not emulate IndexedDB, browser file downloads, OAuth/Drive, OCR, or Android camera/gallery behavior.


## CI trigger follow-up

- Added `workflow_dispatch` to the logic-test workflow so a maintainer can start the same checks manually from the GitHub Actions page, in addition to branch pushes and pull requests.
- A push-triggered run lookup for the workflow update commit still returned no run. This suggests the repository Actions execution/trigger state needs confirmation in GitHub; it is not evidence that the test suite passed or failed.


## Prize outcome consistency follow-up

- Centralized ticket outcome resolution in `getTicketOutcome`, shared by the result-match view and dashboard financial totals.
- The shared resolver applies the highest matching prize first, then checks the explicit consolation number, with the first-prize main number as a legacy fallback.
- Added focused regression cases for explicit consolation, non-matching consolation, legacy fallback, and first-prize precedence.
- These tests are committed but remain unverified by an actual GitHub Actions run; browser-level transaction and Android acceptance checks remain outstanding.


## Purchase lifecycle and outcome consistency follow-up

A further source review found that purchase edits replace individual ticket records with new IDs, while purchase deletion removed only the purchase and tickets. In both cases, winning-alert records could remain orphaned because they referenced the old ticket IDs.

Changes made on the development branch:
- Editing a purchase now removes alerts linked to the replaced ticket IDs inside the same IndexedDB transaction that replaces those tickets.
- Deleting a purchase now removes its linked tickets and alerts referencing those ticket IDs in one transaction.
- History & insights now uses the same `getTicketOutcome` resolver as the dashboard and result-match view, so consolation and prize precedence are consistent across all three surfaces.
- Added source-level regression checks for the two cleanup paths and shared history resolver.

Validation status:
- Changes are committed to `release/2.6.0-result-processing` only.
- The new checks are part of the GitHub Actions suite, but no successful Actions run has yet been observed.
- Real-browser IndexedDB transaction verification remains outstanding; do not treat source-level checks as proof of runtime transaction success.


## Edited-result draw-identity cleanup

A further review found an edge case: editing a saved result could change its lottery, date, or draw time. Alert reconciliation previously ran only for the newly saved draw, potentially leaving alerts attached to the old draw identity.

The save flow now captures the existing result and, when its draw identity changes, deletes alerts for the old draw inside the same IndexedDB transaction that replaces the result. The normal alert reconciliation then runs for the new draw. A regression check covers this source path.

A synthetic OCR parser regression was also added to check leading-zero preservation, first-prize serial parsing, consolation parsing, draw metadata, and extraction of all expected prize-list counts.

These are committed source changes and regression cases. The connected GitHub integration has not returned a workflow run for the latest push, so the automated suite remains unverified. IndexedDB/browser execution and Android acceptance remain outstanding.


## Critical shared-resolver scope defect — found and corrected

A deeper source inspection found that the previous insertion had accidentally placed `getTicketOutcome` inside the body of `getTicketPrize`, rather than defining it as a top-level function. This meant call sites such as the dashboard and history could encounter a missing-function runtime error even though the source-level assertions were present.

Correction committed on the development branch:
- Closed `getTicketPrize` before declaring `getTicketOutcome`.
- Kept the resolver at top level so dashboard, history and result-match flows can call it.
- Corrected the legacy-consolation test expectation to ₹1,000 (not the first-prize amount).
- Corrected the synthetic OCR fixture to join lines with actual newline characters; the prior fixture joined with literal backslash-n text and did not faithfully simulate OCR output.

This is a source-level correction only. The GitHub Actions history shows repeated `startup_failure` results for prior runs, which means the runner did not reach the test steps. A new run was queued after the latest test-fixture commit; it must complete successfully before claiming automated validation. Real-browser IndexedDB and Android tests remain outstanding.


## Additional regression coverage and workflow runner adjustment

- Added source-backed checks for the exact Dear 1 PM and 8 PM weekly draw-name schedules, allowed ticket quantities, alphabet-group helper functions, and winning-alert eligibility.
- Alert checks assert that new alerts are limited to the current local draw date, results saved at/after draw time, tickets purchased no later than draw time, and 1st/2nd prize outcomes only.
- Updated the development-branch workflow to use Ubuntu 22.04, a 10-minute job timeout, and concurrency cancellation to avoid a backlog of redundant push runs.
- GitHub Actions API continued to show earlier runs ending in `startup_failure` with zero jobs/check-runs created. This points to a runner startup problem before the workflow steps, not a reported assertion failure. The updated workflow has been committed; its execution is still pending.
- No runtime or CI pass is claimed. These additions improve regression coverage but do not replace IndexedDB/browser/Android tests.


## Draw-time validation hardening
- Result saving now independently enforces the official draw schedule: Dear/Nagaland accepts only 1 PM or 8 PM, while Sikkim accepts only 6 PM. The UI already guides users to these choices; this adds a save-layer guard so invalid combinations cannot be stored if UI state is stale or manipulated.
- Added a source-backed regression check for both lottery/time constraints. Automated execution remains pending because recent branch Actions runs have failed before creating jobs (`startup_failure`); no test pass is claimed.

## OCR draw-time interpretation
- Tightened OCR time parsing to accept only the official PM draw times (1 PM, 6 PM, 8 PM). Previously the parser also accepted AM text and then mapped it to the corresponding PM draw, which could silently misidentify a result image.
- Added regression coverage for all three supported PM times and AM lookalikes. The test has been added but has not yet been executed successfully in CI.

## OCR first-prize serial separator tolerance
- The first-prize OCR matcher now accepts spaces or hyphens between the two-digit prefix, alphabet and five-digit main number (for example `91 A 04321` and `91-A-04321`). Leading zeroes remain preserved.
- Added a synthetic regression check for the hyphen-separated form. This new check is committed but still awaits a run on the latest branch head.


## Verification status update (8 December 2026)
- GitHub Actions run **47903042890** completed successfully for commit `7244bdf08b1d5479fccbbbb194ddc8c0482f8e69`: **11/11** logic tests passed and the `node --check app.js` step passed.
- The current development head has since grown to 14 regression checks. I re-executed all 14 test callbacks against the current branch source in an isolated JavaScript runtime: **14/14 passed**. The current `app.js` also parsed successfully in that runtime.
- Important distinction: GitHub Actions has not yet run the latest 14-test branch head, so the 14/14 result above is an independent runtime check, not a latest-commit CI result.
- The earlier test failure at commit `8b3cf947` was a stale incorrect test expectation for consolation amount; the corrected suite subsequently passed 11/11 in GitHub Actions.
- Browser/IndexedDB transaction, Android camera/gallery OCR, and Google Drive round-trip acceptance tests remain outstanding.


## Google Drive restore file-selection hardening
- The Drive app-data folder can contain files other than Lottery Genius backups. Restore now queries only non-trashed files whose names contain the app's `lottery-genius-backup-` prefix, then independently filters candidates by that prefix and JSON MIME type before choosing the newest file.
- Added a regression test covering unrelated app-data files, wrong MIME types, newest-backup selection, and empty input.
- This is a source-level and pure-logic safeguard. A live Google OAuth/Drive backup-restore round trip is still outstanding.


## Restore transaction regression coverage
- Added tests that execute the actual `putAll()` helper against a lightweight fake IndexedDB transaction surface: one verifies successful record-set replacement; another simulates transaction abort and verifies the previous record set remains intact.
- These tests exercise the helper's completion/abort promise behaviour and atomic-replacement expectation, but the fake database is not a real browser IndexedDB implementation. Browser quota, structured-clone, and device-specific transaction behaviour still require Android/browser acceptance testing.


## Purchase and result lifecycle integrity review — 8 December 2026

A focused review of the purchase and result persistence handlers identified and corrected two data-integrity risks:

- Purchase saving now checks that the number of visible ticket-entry rows exactly equals the selected quantity before opening the write transaction. This prevents a malformed or stale form state from saving a purchase amount for fewer ticket records.
- Result edits now update the existing result record with put() and preserve its stable IndexedDB ID instead of deleting it and inserting a new record. The original createdAt is retained and updatedAt records the latest edit.
- Winning-alert eligibility now evaluates the result's latest updatedAt timestamp first. A corrected result can therefore be reconciled based on when it was last verified, while historical draw-date and ticket-purchase-time safeguards remain in force.
- Purchase creation continues to add the purchase and all ticket rows in one IndexedDB readwrite transaction. Purchase edits/deletes remove linked ticket records and alerts that reference replaced/deleted ticket IDs in the same transaction.
- Result edits that change draw identity remove alerts for the old draw in the result write transaction; result deletion removes the selected result and only its matching draw alerts in one transaction.

Source-backed regression checks have been added for exact purchase row counts, the shared purchase/ticket transaction, stable result IDs, timestamp precedence, and result-delete alert cleanup.

**Verification limitation:** these are source changes and source-backed regression assertions. They do not constitute a real-browser IndexedDB test. Browser transaction abort behavior, device storage behavior, and full Android acceptance remain outstanding. No production deployment has been made; main remains untouched.


## IndexedDB transaction isolation and rollback tests — 8 December 2026

The purchase/result persistence operations were extracted into small store-level helpers so the transaction boundaries can be exercised directly without mocking the UI:

- \`writePurchaseRecords\`: creates a purchase and its individual ticket records in one readwrite transaction; on edit, verifies the purchase still exists, replaces linked tickets, removes alerts tied to the replaced ticket IDs, and updates the purchase.
- \`deletePurchaseRecords\`: removes only the selected purchase, its linked tickets, and alerts referencing those ticket IDs.
- \`writeResultRecord\`: creates a result or updates the existing record while retaining its ID; when draw identity changes, old-draw alerts are deleted in the same transaction as the result update.
- \`deleteResultRecords\`: removes the selected result and alerts for that exact draw.

The development CI workflow now installs the pinned \`fake-indexeddb@6.2.4\` test dependency and runs the suite against its IndexedDB API implementation. New transaction tests cover:
- Atomic purchase + ticket creation.
- Rollback of purchase creation when a ticket insert violates a unique-index constraint.
- Purchase edit success, linked-alert cleanup, and preservation of unrelated alerts.
- Full rollback of a failed purchase edit, retaining the previous purchase, tickets, and alerts.
- Purchase deletion limited to linked records.
- Result edit with stable record ID and old-draw alert cleanup.
- Full rollback of a failed result edit, including restoration of old-draw alerts.
- Result deletion limited to the selected draw.
- Backup restore commit and rollback using the same IndexedDB implementation.
- Stale purchase/result edits do not recreate records that were deleted elsewhere.

**Important test boundary:** fake-indexeddb provides an in-memory implementation of the IndexedDB API. These are now API-level transaction tests, materially stronger than the previous hand-written transaction mock, but they are not a substitute for Chrome/Android device tests involving the browser's own IndexedDB engine, quota limits, service-worker lifecycle, camera/gallery, or Google OAuth/Drive.

No production deployment has been made. The \`main\` branch remains untouched. Latest CI outcome must be checked for the workflow run triggered by the updated test dependency and test suite before reporting a pass.


## CI verification — IndexedDB transaction suite (8 December 2026)

GitHub Actions run **47911672194** completed successfully for commit \`b71c9ff7d32c64ea327c399a8e2dc7d3b11adb88\`:
- **33/33** Node regression tests passed.
- The \`node --check app.js\` syntax-check step passed.
- The workflow successfully installed the pinned \`fake-indexeddb@6.2.4\` dependency before running the suite.

The preceding runs exposed outdated source-structure assertions and a test fixture that accidentally overrode the generated purchase ID on ticket rows. Those were corrected; the successful run above is against the corrected test suite. This CI result validates the isolated persistence helpers and simulated IndexedDB API transactions. It does not establish real Chrome/Android storage behavior or full end-to-end UI acceptance.


## Chromium browser smoke-test harness added — 8 December 2026

Added \`tests/browser.e2e.cjs\`, which serves the actual application files locally and drives the UI in headless Chromium through Playwright. The test uses a fresh browser context and synthetic ticket/result values; it does not connect to Google OAuth or use live lottery data.

The current browser flow covers:
- Application startup and IndexedDB availability.
- Entry and saving of a five-ticket purchase through the purchase form.
- Dashboard ticket count and spend totals.
- Manual entry and saving of a complete dummy draw result (including all 100 fifth-prize values).
- First-prize matching through the result-check screen.
- History rendering.
- Deleting the dummy purchase and verifying the browser IndexedDB no longer contains its purchase or ticket records, while the result record remains.

The branch CI workflow now installs pinned Playwright and Chromium, runs this browser smoke test after the 33-test IndexedDB/logic suite, then checks application syntax.

This is an initial UI smoke test, not full end-to-end acceptance: editing, duplicate handling, backup import/export, Google Drive OAuth/round-trip, OCR, camera/gallery, offline/service-worker behavior, and Android-specific behavior still need separate tests. CI outcome for the new browser workflow must be checked before claiming it passes.


## Chromium end-to-end smoke test — successful CI run (8 December 2026)

GitHub Actions run **47914549048** completed successfully for commit \`764776b8bdb2ef26e9517f512c9ea92b17ed2f2c\`:
- 33/33 focused logic and IndexedDB transaction tests passed.
- The Chromium browser smoke test passed.
- \`node --check app.js\` passed.

The browser test runs the actual application UI in headless Chromium with a fresh browser context and disposable synthetic data. It verified purchase creation, dashboard totals, purchase editing (replacing rather than duplicating its ticket records), complete manual result entry, first-prize match display, history rendering, purchase deletion without deleting the result, and result deletion.

The smoke test does not yet verify result editing through the UI, backup import/export, Google Drive OAuth/round-trip, OCR, Android camera/gallery, offline mode or service-worker update behavior. These remain release-gate items. No production deployment has been made.


## Local backup round-trip added to Chromium test — 8 December 2026

Expanded the Chromium browser test to exercise the actual Backup & restore UI:
- Export a backup through the UI and inspect the downloaded JSON envelope.
- Verify the export includes purchase, ticket and result records.
- Delete a dummy purchase and confirm the result remains.
- Restore the exported backup through the file picker and verify ticket records return.
- Attempt a malformed backup containing a duplicate record ID and verify it is rejected while current data remains intact.

GitHub Actions run **47914989168** completed successfully:
- 33/33 focused logic and IndexedDB transaction tests passed.
- Chromium end-to-end browser test passed, including local backup export, restore and malformed-backup rejection.
- \`node --check app.js\` passed.

This still does not test Google Drive OAuth/network behavior, OCR recognition quality, Android camera/gallery capture, or offline/service-worker update behavior.


## Mocked Google Drive browser integration — successful CI run (8 December 2026)

Added a second Chromium integration scenario that stubs the Google Identity Services token client and intercepts Google Drive HTTP endpoints. It verifies:
- OAuth token acquisition is passed as a Bearer token to Drive requests (using a fake test token).
- Backup upload sends the Lottery Genius JSON payload to the Drive upload endpoint.
- Restore lists app-data files and ignores unrelated filenames and wrong MIME types.
- The latest eligible Lottery Genius JSON backup is downloaded.
- The downloaded backup is validated and atomically replaces local records.
- Dashboard totals and ticket count reflect restored records.

GitHub Actions run **47915300227** passed: 33/33 logic/IndexedDB tests, both Chromium browser integration scenarios, and JavaScript syntax validation.

**Boundary:** this is a mocked transport test. It does not authenticate to a real Google account, exercise real OAuth consent, permissions, quotas, network outages, or actual Google Drive appDataFolder behavior. Real-account acceptance remains outstanding.


## Offline app-shell acceptance added — 8 December 2026

Extended the first Chromium UI scenario to wait for service-worker activation, reload once to obtain a controller, switch the browser context offline, and reload the application. The cached app shell and purchase workspace remain available.

GitHub Actions run **47915524395** completed successfully:
- 33/33 logic and IndexedDB tests passed.
- 2/2 Chromium browser integration scenarios passed.
- The first scenario includes purchase create/edit/delete, manual result entry/matching, local backup export/restore, malformed-backup rejection, result deletion, and offline app-shell reload.
- The second scenario mocks Google Identity Services and Drive endpoints to verify upload and validated restore behavior.
- \`node --check app.js\` passed.

This verifies the local offline shell in headless Chromium, not Android device behavior, browser storage eviction/quota conditions, real OAuth/Drive, or OCR/camera/gallery.


## Result-edit UI flow verified in Chromium — 8 December 2026

Added a deterministic browser step for editing a saved result. The test waits until the asynchronous edit form has loaded the existing first-prize and consolation values, changes the draw name, saves, and verifies that the updated name persists while the IndexedDB result ID remains unchanged. This closes the previous browser-level result-edit coverage gap.

GitHub Actions run **47915773138** passed:
- 33/33 logic and IndexedDB tests.
- 2/2 Chromium browser integration tests.
- App JavaScript syntax check.

The browser suite now covers purchase create/edit/delete; result create/edit/match/delete; local backup export/restore and malformed-backup rejection; mocked Drive upload/restore; and offline cached app-shell reload. Real Google OAuth/Drive, OCR quality, Android camera/gallery and Android device acceptance remain outstanding.


## OCR extraction hardening — 8 December 2026

Reviewed the result OCR path end-to-end and found an important cropped-region mismatch: the 5th-prize image crop can exclude its heading, but the generic parser only returned fifth-prize numbers when it found a "5TH PRIZE" heading. Added a dedicated standalone fixed-width number extractor and now use it for the fifth-prize crop and OCR candidate scoring. This allows the 100 four-digit values to be extracted even when the heading is outside the crop.

Also added explicit currency/payout-label removal before prize-section number extraction, so a printed prize amount such as ₹10,000 is not mistaken for a 2nd-prize winning number. Leading zeroes are retained and duplicate OCR tokens are collapsed.

Added three regression tests:
- 100-value fifth-prize crop with no heading.
- 2nd-prize payout amount excluded while all ten winning numbers are retained.
- OCR O-to-zero normalization and duplicate removal.

The first CI attempt caught a regular-expression escaping regression in the parser rewrite; it was corrected before the successful run. GitHub Actions run **47916593377** passed:
- 36/36 logic and IndexedDB tests.
- 2/2 Chromium browser integration tests.
- JavaScript syntax check.

This validates parsing behavior against synthetic OCR text. It does not measure recognition accuracy on real ticket/result photographs; controlled image samples and Android camera/gallery testing remain required.


## OCR calendar-date validation — 8 December 2026

Hardened result OCR metadata parsing so date-shaped text is not accepted unless it represents a real calendar date. Invalid dates such as 31 February and non-leap-year 29 February now return an empty date for manual correction; valid leap days are retained.

Regression tests cover both invalid examples and a valid 29 February 2024. GitHub Actions run **47916863911** passed:
- 37/37 logic and IndexedDB tests.
- 2/2 Chromium browser integration scenarios.
- JavaScript syntax check.

The OCR pipeline still requires real-photo accuracy testing; these tests validate extracted text handling only.


## OCR completeness and save-safety hardening — 8 December 2026

Added a shared result-completeness assessment used by the live result form, OCR completion status, and the final save guard. It reports each required section against the exact expected counts: 1 first-prize serial, 1 consolation number, 10 second-prize numbers, 10 third-prize numbers, 10 fourth-prize numbers, and 100 fifth-prize numbers. It also flags malformed serial/number tokens, duplicate entries, invalid calendar dates, and draw times inconsistent with the selected lottery.

Manual edits refresh the assessment immediately, including changes to draw date and time. OCR now reports the same assessment and explicitly states that extraction has not saved anything. Saving is rejected until all required values and metadata pass validation. The number parser no longer silently removes duplicates; it rejects them with a correction message.

Regression coverage added:
- Exact complete result, including leading zeroes.
- Missing and excess list counts.
- Malformed tokens and duplicate prize numbers.
- Malformed first-prize serial and consolation number.
- Impossible calendar date and mismatched draw schedule.
- Browser UI confirms an incomplete result is flagged and cannot be saved; duplicate values are visibly flagged and blocked.

GitHub Actions run **47917679709** completed successfully:
- **41/41** logic and IndexedDB tests passed.
- **3/3** Chromium browser integration scenarios passed, including the new incomplete-result and duplicate-entry safeguard scenario.
- JavaScript syntax check passed.

These tests validate the verification and save-safety logic using synthetic data. They do not establish OCR recognition accuracy against real result photographs, poster-layout coverage, or Android camera/gallery behavior. Those acceptance checks still require user-supplied sample images and device testing. No production deployment has been made; main remains untouched.


## Real-poster OCR layout improvements — 8 December 2026

Three user-supplied official result poster layouts (Dear 1 PM, Sikkim 6 PM, Dear 8 PM) were inspected. The prize number rows are printed as five adjacent numbers per line; OCR frequently concatenates the row into a 25-digit (2nd prize) or 20-digit (3rd/4th prize) string, while decorative prize headings are inconsistently recognised. The OCR flow now isolates each prize band by poster position, tries two Tesseract page-segmentation modes for each band, and reconstructs numbers only from complete fixed-width rows. It does not split a partial row or infer missing digits. Leading zeroes are retained, OCR O/Q substitutions are normalised in numeric rows, and repeated values are preserved so the existing duplicate validation can flag them. First-prize serial parsing tolerates a common extra OCR zero before the alphabet, and the consolation number falls back to the first-prize main number when the printed repeated value is not recognised.

Regression coverage includes fixed-width row reconstruction, rejection of partial rows, leading-zero preservation, duplicate preservation, O-to-zero normalisation, and transcript fixtures derived from all three supplied poster layouts.

GitHub Actions run **47922677709** passed:
- **44/44** logic and IndexedDB tests.
- **3/3** Chromium browser integration tests.
- App JavaScript syntax check passed.

Important limitation: the transcript fixtures validate the row reconstruction stage against OCR-like text from the three supplied posters. They are not an automated end-to-end Tesseract.js recognition test against the original image bytes on Android. The browser suite still does not prove the recognition quality of the mobile camera/gallery workflow. Manual device acceptance and direct visual digit verification remain required. No production deployment was made; main remains untouched.


## First-prize and draw-metadata OCR hardening — 8 December 2026

The result-image scan now evaluates four image orientations (0°, 90°, 180°, 270°) using a header-quality score based on the presence of a plausible first-prize serial, draw date, labelled draw number, and official draw time. It selects the strongest header candidate before processing prize regions. The serial is then read from a dedicated enlarged crop using three Tesseract page-segmentation modes; date and draw metadata are read from a separate enlarged header crop using three modes. This reduces interference from prize tables and promotional panels. A recognised 6 PM draw selects Sikkim; recognised 1 PM or 8 PM selects Dear, with the detected time populated for user review.

Regression tests cover the three supplied poster header patterns:
- Sikkim: 97B 99983, draw 62, 07/12/26, 6 PM.
- Dear 1 PM: 99A 25246, draw 58, 07/12/26, 1 PM.
- Dear 8 PM: 79B 76692, draw 58, 07/12/26, 8 PM.
- Header orientation scoring rejects unrelated promotional text and favours a complete metadata header.

GitHub Actions run **47923614329** passed:
- **46/46** logic and IndexedDB tests.
- **3/3** Chromium browser integration tests.
- App JavaScript syntax check passed.

Limitations: the header test cases validate parser/scoring behavior against transcribed poster text, not image-level OCR recognition against the uploaded originals. Four-way orientation selection is implemented, but perspective/keystone correction is not implemented; it needs a reliable document-boundary detector and must not warp lottery digits speculatively. Actual Android camera/gallery recognition, rotated-photo acceptance, and real-image serial/date accuracy remain manual acceptance checks. No production deployment was made; main remains untouched.


## Result-image quality gating and fine deskew — 8 December 2026

The result scanner now measures source-image quality before grayscale/contrast enhancement so warnings reflect the original photograph rather than the processed pixels. It checks image dimensions, mean luminance, contrast, dark/overexposed pixel share and text-edge strength; warnings are displayed alongside the OCR result and do not silently alter or auto-save any result.

Orientation selection now runs four cardinal rotations, then tests a conservative fine deskew set (-4°, -2°, 0°, +2°, +4°) around the strongest cardinal candidate. Each candidate is scored from the poster header; the scanner uses only the selected candidate's header OCR plus dedicated enlarged serial and metadata crops. It no longer merges text from all four rotations, which could mix incorrect serial/date readings. If no candidate reaches the minimum header score, the scan stops and requests a sharper, straighter photograph or manual entry.

Browser image-level regression coverage creates synthetic canvas images and verifies rotated-canvas geometry and low-light/low-detail warnings. GitHub Actions run **47924651581** passed: 46/46 logic and IndexedDB tests, 4/4 Chromium browser tests, and app JavaScript syntax validation.

Limitations: fine deskew corrects small in-plane rotation, not keystone/perspective distortion. Automatic four-corner detection and projective warping have deliberately not been added: no reliable corner detector is currently bundled, and speculative warping can distort or drop lottery digits. Synthetic image tests validate preprocessing geometry/quality checks, not actual Tesseract recognition against the three original poster image files. Real-photo Android acceptance and OCR digit-by-digit accuracy remain outstanding. No production deployment was made; main remains untouched.


## Manual four-corner perspective correction — 8 December 2026

Added an optional **Correct poster perspective** workflow to the result-photo upload panel. Users can tap the four outer poster corners in TL → TR → BR → BL order on an on-screen preview, undo/reset points, and either cancel or apply correction. The selected quadrilateral is rectified with a projective homography and bilinear pixel sampling into a rectangular canvas; the corrected JPEG is then passed through the existing image-quality, orientation, deskew, and OCR pipeline. Normal OCR without perspective correction remains available.

Safety checks reject missing/out-of-bounds/near-duplicate corners, crossed or non-convex point orders, very small selections, and output sizes above configured dimension/pixel limits. Correction errors leave the original selected photo available for normal scanning or manual entry. No result is automatically saved; the existing completeness and explicit-save checks still apply.

Browser regression tests use a synthetic trapezoidal poster to verify the rectified output dimensions and retained image content, and verify rejection of incomplete and crossed corner selections. Latest GitHub Actions run **47925585545** passed: 46/46 logic and IndexedDB tests, 5/5 Chromium browser tests, and app JavaScript syntax validation.

Limitations: corner selection is deliberately manual rather than automatic; it avoids risky false-positive edge detection on colourful lottery posters. The synthetic browser test validates homography and safety behavior, not OCR accuracy on the original three uploaded poster photographs or on Android camera hardware. User acceptance on actual angled photos remains required. No production deployment was made; main remains untouched.


## Supplied real-poster OCR spot check — 8 December 2026

Three original user-supplied AVIF result posters were retrieved from this conversation and checked locally with **Tesseract OCR 5.5.0**. This is a real-image OCR spot check, not an Android-device run and not a direct execution of the app's bundled Tesseract.js version.

| Poster | Source image | First-prize serial read | Date visible/read | Prize table observations |
|---|---:|---|---|---|
| Dear Nagaland 1 PM — Rise Monday | 1101 × 1536 | 99A 25246 | 07/12/26 | Full-page OCR identified all 10 second-, 10 third-, 10 fourth- and 100 fifth-prize entries. Enlarged fifth-prize crop read the 100 four-digit values cleanly in the checked output. |
| Dear Nagaland 8 PM — Clover Monday | 1126 × 1536 | 79B 76692 | 07/12/26 | Full-page OCR identified all 10 second-, 10 third-, 10 fourth- and 100 fifth-prize entries. Enlarged fifth-prize crop misread one value: printed **7922** was read as **1922**. |
| Sikkim 6 PM — Legend Monday | 1136 × 1536 | 97B 99983 | 07/12/26 | Full-page OCR identified all 10 second-, 10 third-, 10 fourth- and 100 fifth-prize entries. Full-page OCR initially confused three leading digits in the fifth-prize first column (printed 1145, 1194, 1197); the enlarged fifth-prize crop read those as 1145, 1194, 1197. |

### Acceptance interpretation

- First-prize serial recognition succeeded on these three sample images.
- The full-page/crop OCR found the expected prize-list sizes (10 / 10 / 10 / 100) on all three posters. Counts alone do not prove every digit is correct.
- At least one concrete digit substitution remained in the enlarged fifth-prize crop for Dear 8 PM (7922 → 1922). This is sufficient evidence that OCR output must remain a **draft for human verification**, not an authoritative result.
- Different crop sizes changed recognition: the Sikkim full-page OCR confused three leading digits that the enlarged crop recovered. This supports the app's separate enlarged prize crops, but does not establish a universal accuracy rate.
- The supplied posters were upright and already legible. They do not validate the newly added perspective correction against a genuinely angled photograph.
- No app data was saved or imported from these images. No test data was added to the user's live app.

### Remaining acceptance gaps

This run does **not** verify the app's exact browser/Tesseract.js pipeline, camera permission handling, Android gallery picker, Android memory/performance, manual perspective selection on-device, or end-to-end result save. Those require running the development build in an Android browser/device. The three AVIF originals are retained as conversation attachments, not copied into the repository. Main remains untouched and no production deployment was made.


## OCR runtime pinning and mocked browser integration — 8 December 2026

Pinned the dynamically loaded OCR library to **Tesseract.js 5.1.1** rather than the floating `@5` major-version CDN URL, reducing the risk that a future upstream release changes browser OCR behavior without an app change.

Added a Chromium integration test that injects a deterministic mock Tesseract worker and exercises the actual `scanResultPhoto()` orchestration, form population, prize-section completeness assessment, and review-only behavior. The fixture returns valid first-prize/header data and complete 2nd–4th prize lists but deliberately returns only 99 fifth-prize numbers. The test expects the UI to show 99/100 and the explicit “Nothing has been saved” status, while preserving the extracted values as an editable draft. This test validates app integration logic with mocked OCR output; it does not validate Tesseract's digit recognition.

The test commit is **815aa5870acfebfe5cf6c6991d944a960b489278**. A workflow run for this commit was not yet returned by the available GitHub Actions run lookup at the time of this update, so this new test is recorded as **CI pending**, not passed. Android camera/gallery acceptance and actual bundled Tesseract.js recognition of the three supplied images remain outstanding. No production deployment was made; main remains untouched.


## OCR integration hardening and mobile input configuration — 8 December 2026

The mocked Chromium OCR integration test was hardened to supply a valid 1200×1600 synthetic PNG generated in-browser (rather than a 1×1 fixture), assert that an incomplete 99/100 fifth-prize extraction remains a review-only draft, and inspect IndexedDB to confirm that OCR did not create a result record. It also asserts the camera input accepts images and requests the environment-facing camera (`capture="environment"`), while the gallery/file input accepts images without a capture hint. The mock returns deterministic OCR text; it does not invoke the real Tesseract engine.

Latest test commit: **a8c7850bdf2cef422e1ca319548a39acf2a1e066**. GitHub Actions run lookup and combined commit-status lookup returned no run/status for this commit. Consequently, these latest test additions are **not yet CI-verified**. The earlier successful run 47925585545 remains evidence only for the code/tests included in that earlier commit, not for this later integration test.

Android-specific acceptance remains unverified: browser assertions cannot confirm Android camera permissions, device camera launch behavior, gallery picker behavior across OEMs, photo orientation metadata, or on-device OCR performance. The next acceptance step must be performed on an Android device against an isolated development preview; no production deployment has been made.


## Mobile viewport camera/gallery acceptance simulation — 8 December 2026

Added a dedicated Playwright Chromium mobile-emulation test using a 390 × 844 CSS-pixel viewport, device scale factor 2, touch enabled, and mobile context. It verifies that the result-entry screen has no horizontal overflow, both camera/gallery actions are visible, the camera action targets `#result-camera`, the gallery action targets `#result-photo`, and selecting a synthetic gallery image updates the selected-file status and source marker correctly.

The first run exposed a separate pre-existing asynchronous assertion defect in the mocked OCR integration test (`inputValue().split` was applied before awaiting `inputValue()`). That test assertion was corrected; no application runtime defect was indicated by that failure. The rerun passed as GitHub Actions **47928797579** (run 110): 46/46 logic and IndexedDB tests, 7/7 Chromium browser tests (including OCR review-only and mobile viewport tests), and JavaScript syntax check.

**Scope boundary:** this is desktop Chromium mobile emulation, not an actual Android handset. It cannot confirm OEM camera intent launch, runtime camera/storage permissions, real gallery picker behavior, Android EXIF orientation, memory pressure, or the Tesseract.js engine's recognition accuracy on-device. No isolated HTTPS preview URL is currently configured; do not use the production Pages URL for this branch. Actual Android acceptance remains pending until a safe preview hosting target is available. Main remains untouched and no production deployment was made.


## Result-save button completeness gating — 8 December 2026

The Draw Results submit button now starts disabled and is enabled only when the live completeness assessment reports every required field valid: first-prize serial, consolation number, exactly 10 values for each of 2nd/3rd/4th prizes, exactly 100 values for 5th prize, valid calendar date, supported draw time and valid first-prize alphabet. Editing any monitored value immediately recalculates the state; introducing a missing or duplicate value disables the button again. The button exposes the same state through `aria-disabled`. The existing `saveResult()` validation remains in place as a second, independent guard against incomplete or invalid submissions.

GitHub Actions run **48014786274** passed: 47/47 logic and IndexedDB tests, 7/7 Chromium browser integration tests, and JavaScript syntax validation. The browser test verifies the button is disabled on initial load and for incomplete data, becomes enabled when the full valid data set is entered, and disables again immediately when a duplicate is introduced. It also dispatches submit events directly to confirm the save-handler validation still rejects incomplete/duplicate data and IndexedDB remains unchanged. This is automated Chromium evidence; Android handset appearance/tap behaviour still requires manual acceptance. No production deployment was made and `main` remains untouched.


## Sikkim composite-poster OCR diagnostic and prize-row extraction fix — 8 December 2026

The user supplied a full Sikkim State Lotteries / Dear Legend Monday 6 PM poster image for a real-image diagnostic. The poster includes a first-prize header, 2nd–4th prize rows, an unrelated Nagaland promotional panel/payment document in the middle, and a 100-number 5th-prize grid at the bottom.

The Android OCR form had reported 0/10 for 2nd, 3rd and 4th prize lists and 94/100 for 5th prize. Source review found that the 2nd–4th parser accepted only OCR lines whose digit-only width was exactly five numbers. On this poster, Tesseract sometimes merged the small prize label/left-side artwork into the same OCR line as the five winning numbers, making the compact line longer than the expected 20/25 digits; the parser discarded the whole row.

Changes committed on `release/2.6.0-result-processing`:
- The section parser now accepts a row whose compact digit width is the expected five-number width plus up to eight leading label digits, and reconstructs the rightmost five fixed-width values.
- When OCR returns separated number tokens instead of a concatenated row, it now reads those tokens as well.
- Repeated OCR readings are deliberately preserved rather than silently deduplicated, allowing the existing completeness checker to flag duplicates for user review.
- Candidate selection prefers an exact 10-number section, then the closest count, rather than blindly preferring the largest output.

Local image diagnostic using system Tesseract 5.5.0 and the same approximate prize-band coordinates produced:
- 2nd prize: 10/10 numbers.
- 3rd prize: 10/10 numbers.
- 4th prize: 10/10 numbers.
- 5th prize: 100/100 distinct four-digit values in the PSM 11 pass.

For this poster, the local diagnostic recovered these 2nd–4th prize lists:
- 2nd: 11282, 56117, 56771, 63663, 67517, 69535, 74993, 78567, 93051, 93773.
- 3rd: 0772, 1025, 1890, 4568, 4895, 5873, 6575, 7886, 8746, 8893.
- 4th: 0167, 0234, 0270, 1035, 1918, 4198, 7073, 8082, 9771, 9816.

GitHub Actions run **48060220581** passed after the fix: **49/49** logic/IndexedDB tests, **7/7** Chromium browser integration tests, and `node --check app.js`.

**Important limitation:** the image diagnostic above used native system Tesseract 5.5.0, not the exact Tesseract.js 5.1.1 browser worker on the user's Android device. The CI browser tests exercise the OCR workflow with mocked OCR responses; they do not prove recognition accuracy on this actual photo. The original Android Photos/Files selection flow must be re-tested with this same image before claiming the on-device mismatch is resolved. User must visually verify every digit; OCR does not save automatically. No production deployment was made and `main` remains untouched.
