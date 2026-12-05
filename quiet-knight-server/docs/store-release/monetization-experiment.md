# Quiet Knight Forest — monetization experiment

**DRAFT · 5 December 2026 · No purchases, store changes or outreach executed.**

## Decision to test

Keep the existing core free. Test one **new, original visual pack** as a one-time purchase: a coordinated board and piece set with a preview before buying. **R$19.90 is the initial price hypothesis; R$24.90 is a comparator hypothesis.** Neither is a researched market-clearing price or a revenue forecast. The pack and billing are not implemented yet.

Existing boards, pieces, game/study features and accessibility controls remain available. Do not move existing content behind a paywall. Text size, contrast, left-handed controls, reduced effects and basic sound controls are functional choices, not premium benefits.

Subscriptions are not recommended now because this proposal has no demonstrated recurring service/content obligation. Ads are also not recommended: they would add integration and privacy work while potentially disrupting the quiet playing experience. These are product judgments, not measured effects.

## Competition: facts and implications

| Verified fact | Implication for this experiment |
| --- | --- |
| [Lichess](https://lichess.org/app) offers its mobile features free, with no ads/tracking; its feature list includes puzzles, game analysis and variants. | Basic chess functionality is a weak reason to charge. The hypothesis is willingness to support distinctive original art and presentation. |
| [The Quiet Knight](https://www.thequietknight.com/) already markets private chess by invitation link without a clock. Its [roadmap](https://www.thequietknight.com/roadmap) distinguishes planned features from live features. | Quiet, invitation-based chess is not a unique market position. The naming/confusion issue is unresolved: owner review precedes final art, promotion and submission. |

These official pages were checked on 5 December 2026. They establish competitive offerings, not demand for Quiet Knight Forest or a proven advantage. Do not copy another product's branding, art or text.

## Two-stage experiment

**1. Product and concept test: 20 adult testers.** Recruit only after approved invitations; no invitations are sent by this brief. Use adult chess players and synthetic accounts, independently of clinical work. Ask them to play local and invited games, identify friction, compare a genuine preview of new artwork, and explain whether either proposed price feels worthwhile. Separate liking the artwork from willingness to pay. Capture voluntary feedback without adding an analytics SDK. This 20-person target is an invented operational choice, not a research benchmark or Google's testing minimum.

Fix release blockers first: signed candidate identity, cold offline start, save/update persistence, online reliability, account deletion, privacy declarations, component licensing, and naming. For new personal Play accounts that require it, [Google's separate gate](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en) is at least 12 testers continuously opted into a closed test for 14 days, then an application for production access.

**2. Small paid-release test, only after approval.** Implement one non-consumable Play Billing product with a truthful preview, restore purchases, cancellation/pending handling, refund/revocation handling and reasonable offline entitlement behavior. Use [supported Billing Library versions](https://developer.android.com/google/play/billing/deprecation-faq.html). Preserve the free core and component/source-license obligations. Verify purchase flows with license testers before real sales.

For a first decision window, use **200 new eligible installs and at least 6 completed, non-refunded purchases** at the displayed R$19.90 price: an exploratory 3% install-to-purchase signal. Review after 30 days; if 200 installs are not reached, demand remains unresolved. Use aggregate store reporting and voluntary feedback. These thresholds and the window are invented decision heuristics, not industry benchmarks, statistical proof or a profit guarantee. Fewer than six purchases prompts a pause and interviews, not automatic spending. Six or more justifies reviewing a second original pack only if refunds, support burden and costs are acceptable. Evaluate R$24.90 in a later clearly dated cohort; small sequential cohorts cannot isolate price causally.

## Illustrative economics

For Brazilian transactions, **conditional on enrollment in Google's applicable 15% service-fee tier** and remaining within its first-US$1-million annual threshold, the illustration is:

| Hypothesized price | Price × 85%, before other deductions | Six purchases, same basis |
| --- | ---: | ---: |
| R$19.90 | Approximately R$16.92 | R$101.49 |
| R$24.90 | Approximately R$21.17 | R$126.99 |

Six-purchase totals are calculated before per-transaction rounding. This excludes taxes, refunds, withholding, art/development time, support and hosting; it is not profit. [Official fee rules](https://support.google.com/googleplay/android-developer/answer/112622?hl=en-en) differ by market/program. No paid acquisition or art commission is authorized here.

## Other ideas and distribution order

- **Additional original packs:** test one at a time only after the first signal; require clear asset rights and readability. Avoid an endless cosmetic catalog before demand exists.
- **Adult chess-club branding service:** a separate, unvalidated service hypothesis: one club logo, color palette and invitation/landing-page treatment, one revision, fixed scope. No member database, minors' program, clinical data, custom multiplayer backend or ongoing service promise. Price only after a scoped inquiry; outreach needs approval.
- **Google Play first:** reuse the existing developer account and app identity after verifying their status; do not create duplicate listings. Submission approval remains separate.
- **Samsung next:** [Galaxy Store](https://developer.samsung.com/galaxy-store/faq.html) has no signup/annual publishing fee, but seller verification and its purchasing integration require separate work.
- **Apple later:** a separate iOS build/testing route and [Apple Developer membership](https://developer.apple.com/help/account/membership/program-enrollment); Android artifacts cannot be submitted as iOS apps.
- **Skip Amazon for ordinary Android phones:** that channel [closed on 20 August 2025](https://developer.amazon.com/apps-and-games/blogs/2025/02/upcoming-changes-to-amazon-appstore-for-android-devices-and-coins-program). Fire devices are a separate market.

**Next approval should concern a concrete release and visual-pack scope, after naming and release readiness are resolved.** No income has been demonstrated.
