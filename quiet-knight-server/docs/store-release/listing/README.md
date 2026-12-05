# Quiet Knight Forest — draft store listing

**DRAFT — prepared 2026-12-05. Not submitted, approved, or published.**

This directory contains source-backed Google Play listing copy, a screenshot plan, a release QA checklist, and a declaration questionnaire. It is a preparation package, not evidence of store eligibility or a successful Android-device test.

## Naming and language

The draft name is exactly **Quiet Knight Forest**. The possible conflict with the separate **The Quiet Knight** brand remains an owner decision. Do not finalize graphics, reserve a replacement package name, rename the app, or submit this listing until the name is resolved.

The current interface is English-only. Both descriptions disclose this, including the Portuguese short description. A translated store listing does not imply a translated app.

## Files

- `pt-BR/` and `en-US/`: exact plain-text fields for review; no trailing newline is included in these field files.
- `metadata.json`: exact Unicode code-point counts, byte counts, SHA-256 hashes, verified field limits, and release blockers. Counts include spaces and any embedded newlines.
- `feature-evidence.md`: app-source evidence supporting the draft claims and their verification limits.
- `screenshot-plan.md`: real screenshot capture plan; no final graphics have been generated.
- `qa-checklist.md`: pending checks for the actual Android release candidate.
- `declarations.md`: evidence-to-questionnaire mapping; no form has been submitted.

The `.txt` fields deliberately contain only proposed store copy. Their DRAFT status is recorded here and in `metadata.json`; it is not inserted into the product name.

## Decisions still needed

1. Resolve the product name and potential confusion with another app.
2. Choose paid download or free download with any future unlock. Billing and paid extras are not implemented in the audited source; do not advertise them.
3. Verify the existing developer account, its testing requirements, and developer identity/contact details privately.
4. Confirm the final privacy policy and account-deletion route against the deployed service and exact release artifact.
5. Complete actual Android QA, capture screenshots, and approve the concrete release for submission.

## Official listing sources

Verified 2026-12-05:

- Google Play field limits: https://support.google.com/googleplay/android-developer/answer/9859152?hl=en
- Google Play preview assets: https://support.google.com/googleplay/android-developer/answer/9866151?hl=en
- App content and privacy policy: https://support.google.com/googleplay/android-developer/answer/9859455?hl=en
- Data Safety: https://support.google.com/googleplay/android-developer/answer/10787469?hl=en
- Account deletion: https://support.google.com/googleplay/android-developer/answer/13327111?hl=en

This package includes no private account identifiers, payment information, support-address assumptions, or credentials.
