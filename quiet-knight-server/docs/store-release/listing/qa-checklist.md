# Release QA checklist — DRAFT, not a test result

Prepared 2026-12-05. Every unchecked item below is pending until evidence is recorded for the exact candidate. Use synthetic data in an isolated or authorized test environment. Retain the existing package identity, signing continuity and saved-data format.

## Candidate identity and installation

- [ ] Record commit, CI run URL, versionName/versionCode, package ID, target SDK, artifact size and SHA-256.
- [ ] Verify the candidate AAB is a release bundle, not a debug build, and uses the established authorized signing path. Never copy signing secrets into this package.
- [ ] Confirm target API 36 or later for the intended phone release; inspect the merged manifest and resolved dependencies.
- [ ] Install the exact candidate test APK on a clean Android profile; separately test update installation over a compatible prior signed version with synthetic saved games.
- [ ] Inspect included native libraries, if any, for 16 KB compatibility. Record when no native `.so` libraries exist; WASM in a WebView is a different artifact type.

## Local play and persistence

- [ ] Cold-launch in airplane mode after clean APK installation; confirm the board, assets and local engine load without a previously warmed network cache.
- [ ] Play legal moves as White and Black against the computer; exercise a beginner setting and a stronger setting.
- [ ] Verify check, checkmate, stalemate, promotion, castling and en passant using synthetic positions.
- [ ] Background and resume during engine thinking; confirm no duplicate move or frozen input.
- [ ] Close/reopen the app; confirm local game and preferences persist. Verify the update path preserves the same synthetic data.
- [ ] Play both sides in pass-and-play and verify board flipping and local save/resume.
- [ ] Verify account/guest data separation; logging out must not expose another synthetic account's data.

## Study and advertised tools

- [ ] Run one position evaluation and one game review; cancel an evaluation and repeat after background/resume.
- [ ] Load a tactic, an endgame exercise and an opening starter line; check replay and hints.
- [ ] Load a local Chess960 position and verify its legal castling behavior.
- [ ] Import/export synthetic FEN and PGN through the text fields and confirm the final position and move sequence round-trip.
- [ ] Test native file saving separately. Do not promise downloadable FEN/PGN files in the listing unless the Android shell handles Blob downloads successfully.
- [ ] Check dark/light, large text, contrast, sound, animations, Quiet Mode and left-handed controls. Verify state survives restart.

## Online behavior and account deletion

- [ ] Test create/join/move/reconnect using two synthetic players. Verify clear offline/server-unavailable behavior and no accidental duplicated move.
- [ ] Verify guest online behavior and optional-account behavior; ensure the listing does not imply an account is required for local play.
- [ ] Register, log in, recover and log out only synthetic accounts; confirm service history belongs to the correct account.
- [ ] Test deletion through the in-app path and the external web path against the candidate service. Record completed removal/anonymization and any disclosed retention; source implementation alone is insufficient.
- [ ] Confirm deleted credentials/sessions no longer authorize access and that retries are safe. Do not perform this test on a real user account.
- [ ] Inspect network behavior for guest local play, online play, account use and any optional push feature. Reconcile it with the privacy policy and Data Safety draft.

## Store accuracy and launch gate

- [ ] Owner resolves the name and any brand confusion. Store, app and assets use the approved identity consistently.
- [ ] Recompute all listing code-point counts from the exact UTF-8 files and verify the 30/80/4000 limits.
- [ ] Capture real screenshots from the candidate and verify PT-BR copy clearly says the UI is English.
- [ ] Verify public privacy and deletion URLs work without app installation; confirm the privacy page is a webpage, not a downloadable PDF.
- [ ] Complete the declaration questionnaire with the owner, including actual target audience, content rating, data collection/sharing and support details.
- [ ] Choose paid download versus free download before first public offering. No IAP, premium extras or subscription should appear in copy while absent from the release.
- [ ] If IAP is later implemented, add purchase, pending, cancel, refund/revocation, restore and offline-entitlement tests using supported Play Billing and license testers before advertising it.
- [ ] Verify whether the developer account needs the 12-testers/14-continuous-days closed-test gate; retain real feedback and fixes if it applies.
- [ ] Obtain the applicable owner approval for the concrete store submission, account expenditure or production deployment. No launch is implied by finishing this checklist.

Record each result with date, device/environment, candidate identifier, expected outcome, observed outcome, and a redacted screenshot or log where useful. Failed checks remain release blockers; do not turn unchecked boxes into pass statements.
