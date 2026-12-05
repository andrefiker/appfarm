# Feature evidence — DRAFT

Prepared 2026-12-05 from the working source tree. Paths below are relative to the repository root. Source evidence confirms implementation exists; it does not replace testing the signed release on a device.

| Draft claim | Evidence | Release verification still required |
| --- | --- | --- |
| Current interface is English | `quiet-knight-server/frontend/src/chess-ui.tsx`, `GameApp.tsx`, `StudyRoom.tsx`, and `knight-id.tsx` contain the current English interface strings. | Inspect all screenshots and final build. No Portuguese UI is claimed. |
| Computer opponent with adjustable difficulty and side selection | `frontend/src/chess-ui.tsx` exposes computer difficulty and White/Black controls; `use-computer-opponent.ts` and `offline-engine.ts` connect local engine play. | Complete a legal game, test both colors and multiple difficulty settings. |
| Local engine | `frontend/src/offline-engine.ts` creates a worker from the bundled `engine/stockfish-18-lite-single.js` and labels it Stockfish 18 Lite, offline WASM. | Verify engine files in the candidate APK and cold launch in airplane mode; no claim that every mode works offline. |
| Pass-and-play | `frontend/src/StudyRoom.tsx` exposes `pass` mode, two-person play, and optional turn-by-turn board flipping. | Verify both sides can move on the same device and that save/resume works. |
| Local study and analysis | `frontend/src/StudyRoom.tsx` implements position/game analysis, candidate lines, position browsing, and a position editor. | Compare basic known positions, cancellation, and background/resume behavior. Scores are estimates, not guaranteed best moves or teaching outcomes. |
| Tactics, endgames and opening starter lines | `frontend/src/StudyRoom.tsx` imports `training-content.ts`, renders puzzle/endgame exercises, and identifies openings as curated starter lines rather than frequency data. | Validate the included exercises and navigation. No claim of an exhaustive course or database. |
| Local Chess960 | `frontend/src/StudyRoom.tsx` calls `chess960Fen` and explicitly says Chess960 is local-only; `local-rules.ts` contains variant logic. | Verify starting-position selection, legal moves and castling. No online Chess960 claim. |
| FEN/PGN text tools | `frontend/src/StudyRoom.tsx` implements FEN/PGN import fields and exports text back into fields. | Verify synthetic round trips. Native file saving uses Blob downloads and needs separate Android QA; it is not promised in the draft listing. |
| Appearance and controls | `frontend/src/play-preferences.tsx` offers dark/light themes, text size, contrast, left-handed controls, move confirmation, sound/animation settings and Quiet Mode. | Test persistence, readable board/labels and main controls at supported screen sizes. No claim of certified accessibility. |
| Invited online games | `frontend/src/chess-ui.tsx` provides room creation and code entry; `GameApp.tsx` includes invitations and online game state; `network.ts` and `use-room-realtime.ts` connect to the service. | Use two synthetic players on an authorized test service and confirm create/join/moves/reconnect. Internet and a functioning compatible server are required. |
| Optional accounts and online history | `frontend/src/knight-id.tsx` exposes registration/login/recovery and history, while guest play starts without opening the account panel. | Verify account isolation, history and deletion against the release service. Account features send data off device. |
| No advertised ads or paid extras | Current reviewed frontend dependencies and Android manifest contain no ad SDK or billing integration. No paid extra is represented in the listing copy. | Re-audit the resolved release dependencies, network traffic and manifest. Absence of an ad SDK does not establish that no data is collected. |

`frontend/` in abbreviated rows means `quiet-knight-server/frontend/`.

## Claims intentionally excluded

- Portuguese-language app interface.
- All modes working offline, zero network traffic, or no data collection.
- Therapeutic, cognitive, educational-outcome or medical-benefit promises.
- Official ratings, a certified Elo level, rankings, download counts, testimonials or proven demand.
- Premium features, active purchases, subscriptions, revenue, or approved store compliance.
- Native file-download support, reliable Android push notifications, or iOS availability before device verification.
- A completed account-deletion deployment based only on source changes.
