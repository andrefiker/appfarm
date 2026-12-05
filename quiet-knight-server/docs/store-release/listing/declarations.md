# Store declaration questionnaire — DRAFT mapping

**Not submitted. Not a completed Data Safety form or legal opinion.** Prepared 2026-12-05 from source review. The owner must confirm operations, processor practices and the exact release candidate. Do not publish private identity, payment or account details in this repository.

## App content and listing setup

| Play Console question/area | Source-backed draft position | Evidence and remaining decision |
| --- | --- | --- |
| App or game; category | Game; Board is the proposed category. | Chess gameplay in `frontend/src/GameApp.tsx` and `StudyRoom.tsx`. Owner confirms category. |
| App name | Quiet Knight Forest, DRAFT. | Current product name; unresolved possible confusion with The Quiet Knight. Do not submit until resolved. |
| Default listing language | PT-BR proposed for the Brazilian launch; en-US copy also prepared. | App interface remains English. Listing translation does not provide UI localization. |
| Free or paid | Undecided. | No billing or paid extras in the current source. A free app cannot later become a paid-download app under the same Play package; IAP is a separate future option. |
| Contains ads | Source indicates no ads in the reviewed build. | No ad SDK in reviewed frontend dependencies or Android manifest. Recheck final dependency tree and app behavior before answering No. |
| App access | Local computer/studio features are available without an account; online account/history features require a synthetic reviewer account or clear self-registration instructions. | `frontend/src/knight-id.tsx`. Do not place reviewer credentials here; provide them privately in the actual console. Verify reviewer access against the release service. |
| Target audience/children | Owner decision, not inferred from chess or beginner modes. | Declare the actual intended ages. Assess applicable Families requirements if children are included; do not select older ages merely to avoid a policy. |
| Content rating | Complete the IARC questionnaire honestly; no rating assigned here. | Review stylized chess captures, online interaction, usernames and reactions in the actual build. Do not invent an Everyone/Livre rating. |
| User interaction/UGC | Online invited games display handles/guest nicknames and preset reactions; full free-text chat was not identified in the reviewed game UI. | `frontend/src/GameApp.tsx`, `play-preferences.tsx`, `knight-id.tsx`, and `server.js` public room view. Assess moderation/reporting requirements for these exact features; do not equate absence of chat with absence of user-provided content. |
| Sensitive permissions | Reviewed Android manifest declares INTERNET. | Recheck the merged release manifest and runtime permission requests; web capabilities may differ from native permissions. |
| Health, financial or government features | No such features were identified in the reviewed chess functionality. | Do not market clinical benefits or diagnostic/treatment functions. Recheck any later feature additions. |
| Privacy policy | Required, including for local-only use. | Public, functioning, non-editable webpage linked in app and listing. Must cover optional online/account behavior; support identity/contact is an owner-supplied release input, not invented here. |
| Account deletion | Required because optional account creation exists. | Both in-app and outside-app paths must work. Pending source changes are not evidence that the deployed service deletes data. Verify account removal, stored games, sessions, push subscriptions and disclosed retention. |

`frontend/` paths refer to `quiet-knight-server/frontend/`; `server.js` is under `quiet-knight-server/`.

## Data Safety: categories to investigate

The whole app cannot truthfully be declared “collects no data” merely because the local chess engine is offline. Optional online/account features transmit data to the app service. Google defines collection as transmission off a user's device, including through SDKs and controlled WebViews.

| Data/behavior seen in source | Candidate form mapping to verify | Purpose/optionality and open evidence |
| --- | --- | --- |
| Knight ID/handle, internal player identifier and optional guest nickname | Personal info: User IDs; assess Name for a user-entered display name. | Account management and app functionality; account registration is optional for local use. Verify final field interpretation and whether any identifiers are collected before opt-in. |
| Password and recovery proof sent for account actions; server-side authentication records | Authentication information handling; verify the current form's applicable category rather than inventing a category. | Account management/security. Document transmission, hashing, session expiration and deletion accurately; never put actual passwords, tokens or recovery codes in evidence files. |
| Online room, moves, results, opponent handles and account history; account-linked computer-game uploads | App activity: App interactions; assess other user-generated content for the exact exported/retained records. | Game functionality and history. Online use sends game data; registered users can also upload computer results. Verify retention and visibility to other room participants. |
| Web push subscription endpoint and keys when supported and enabled | Device or other IDs, subject to the current form definition. | Optional move notifications; `frontend/src/push-notifications.ts` and server push handling. Verify whether this capability actually works/is exposed in the Android build. |
| Network IP, user-agent and infrastructure/service logs | Determine actual retained/transmitted categories from hosting and logging configuration; do not infer location collection solely from an IP address. | Security, fraud prevention and operations may apply. Source review alone cannot establish provider log retention or secondary uses. |
| Preferences and guest/local saved games kept only on device | Normally not collection when never transmitted. | `frontend/src/offline.ts`, `local-rules.ts`, `play-preferences.tsx`. Verify network behavior and any account-linked synchronization before using this exclusion. |
| FEN/PGN entered into the local studio | Local processing unless user intentionally exports/shares or another feature transmits it. | Verify exact candidate behavior. Do not claim all exports are private once the user chooses an external destination. |
| Ads, analytics, payment/purchase data | None identified as an implemented ad/analytics/billing integration in the reviewed build. | Re-audit release dependencies. A future billing or analytics integration changes these answers and the privacy policy. |

## Questions that cannot be finalized from this source-only review

1. Which data is collected versus shared under Google's definitions, including provider/service-processor exclusions and deliberate user-to-user interactions?
2. Are all relevant transmissions encrypted in the final app/service, including websocket, push and redirect paths?
3. Which data fields are optional, and can users avoid collection while using each feature?
4. What are the exact database, live-room, log, push and backup retention periods, and what persists after deletion?
5. Does deletion remove or irreversibly anonymize all associated user data, with any legitimate retention clearly disclosed?
6. Do the operator and hosting/notification providers use data solely for the declared purposes?
7. Are the public privacy/deletion resources deployed and consistent with the exact version under review?

Do not tick “no sharing,” “all encrypted,” “deletion available,” or a retention period merely from a code comment. Record candidate tests and verified operational answers first.

## Official references, verified 2026-12-05

- App content/privacy: https://support.google.com/googleplay/android-developer/answer/9859455?hl=en
- Data Safety: https://support.google.com/googleplay/android-developer/answer/10787469?hl=en
- Account deletion: https://support.google.com/googleplay/android-developer/answer/13327111?hl=en
- User Data policy: https://support.google.com/googleplay/android-developer/answer/10144311
- Pricing and free-to-paid constraint: https://support.google.com/googleplay/android-developer/answer/6334373?hl=en
- Digital purchases: https://support.google.com/googleplay/android-developer/answer/10281818?hl=en
