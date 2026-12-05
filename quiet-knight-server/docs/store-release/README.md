# Quiet Knight Forest — store release preparation

Prepared 2026-12-05 from Forest 1.6.23 commit `19f5c1ba38e1ac45d8e4e6b6312c4ba79efcb2ef`.

## State

This branch prepares a **1.6.24 / code 55** review candidate for package
`com.andrefiker.quietknight.forest`. It is not a store release or a production
deployment. The existing Studio and Emerald identities are separate applications.

## Concrete outputs

- A scoped API 36 build path: `-PqkStandaloneForest -PqkPlayStore`.
- An unsigned AAB and APK with source, manifest, size and hash evidence, produced
  only by the dedicated store-preflight workflow.
- A corresponding-source review archive, including pinned Stockfish.js C++
  source and its verified Lite NNUE network.
- Accurate About/version/source information and explicit local/online behavior.
- Exclusion of unused legacy artwork from store output, with a reference guard.
- A candidate authenticated account-deletion workflow, subject to real integration
  verification and a separately approved production deployment.
- Draft listing copy, a declaration questionnaire and an operator-reviewed privacy
  policy draft.

## Publication gates

1. Review successful CI for the exact proposed commit. A green build is not a
   Play approval, Android device test or licensing certification.
2. Preserve the existing Forest signer. Inspect only its public certificate and
   approved signing workflow; never substitute a new key or expose a private key.
3. Complete native Android testing: clean offline launch, upgrade without data loss,
   persistence, imports/exports, notifications, navigation and orientation on
   representative supported devices. Web regression tests do not establish these.
4. Approve and deploy the privacy page and account-deletion service; verify the
   real public endpoints. Finish operator/contact/log/backup-retention facts.
5. Review artwork rights and the combined frontend's GPL distribution obligations;
   approve the distribution license and provide a durable public corresponding-source
   download for the exact signed build. A temporary CI artifact is insufficient as
   the long-term source-distribution arrangement.
6. Check the public-facing name. A separate product currently uses “The Quiet Knight”;
   the project title is preserved here. No trademark conclusion or rename is made.
7. Choose the actual pricing model. There is no Billing integration, paid unlock,
   subscription or advertising SDK in this candidate. Draft monetization ideas are
   not implemented products.
8. Complete applicable developer-account verification/declarations and testing-track
   requirements, then approve the specific store submission.

## Rollback

No existing production or store state is changed by creating this branch. Existing
Android build commands retain their prior settings unless the store flag is supplied.
Source changes can be reviewed or discarded without changing installed apps. Do not
reverse a future completed deletion by restoring personal data from an old backup.
Production migration, deletion operations, merges and deployments require their own
reviewed execution plan and applicable approval.

The new account code requires additive schema v5. An older server image does not
process pending deletion jobs: a rollback must retain or restore a deletion-capable
worker. Updated schema assertions are not evidence of a cross-image rollback test.

## Official requirements checked

- API 36: https://support.google.com/googleplay/android-developer/answer/11926878
- Personal-account testing: https://support.google.com/googleplay/android-developer/answer/14151465
- Listing fields: https://support.google.com/googleplay/android-developer/answer/9859152
- Listing graphics: https://support.google.com/googleplay/android-developer/answer/9866151
- Privacy/deletion: https://support.google.com/googleplay/android-developer/answer/10144311
- Digital purchases: https://support.google.com/googleplay/android-developer/answer/10281818
- Source requirements: https://stockfishchess.org/about/
