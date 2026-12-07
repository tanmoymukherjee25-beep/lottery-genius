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
