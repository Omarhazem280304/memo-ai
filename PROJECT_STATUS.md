# PROJECT_STATUS.md — MEMO AI

_Last updated: 2026-11-28. Development environment: Windows (Node 24) for this update. **The updated app has not yet been verified in a sustained Windows session.**_

## Completed phases (to the extent stated)
- Phase 0: scaffold, docs, test tooling.
- Phase 1 (v0.1): all 19 character states, code-drawn from the sheet palette; preview at `assets/sprite-sheet-preview.png`.
- Phase 2 (core): transparent always-on-top overlay, click-through with hover toggling, drag + gravity, tray, adaptive fps, fullscreen watcher (Windows-only code), speech bubbles.
- Phase 3 (core): provider router (6 providers), fallback, 429 handling, cost ledger, encrypted key store, SQLite memory with retrieval, permissions.
- Phase 6 (core, paper/backtest only): data validation, indicators, 3 strategies, risk engine, backtester, OOS/walk-forward/stress/regime, registry + promotion gates, live gate, audit chain, API.

## Current phase
Phase 2/3 hardening + Phase 5 Computer Use foundation implemented; Windows runtime verification is pending. See "Exact next task".

## Verified (automated tests actually run)
- `npm test`: 33 passing (sprites, companion, AI router/secrets/memory/permissions).
- `npm run test:py`: 37 passing (data, indicators, risk, backtest, validation, registry, live gate, audit, API).
- `npm run smoke`: Electron 45 launched under Xvfb; overlay rendered Memo on the floor with a bubble; control center loaded 13 pages, 0 JS errors.

## NOT verified / caveats
- Nothing has run on Windows: DPI scaling, real transparency/click-through, tray, start-with-Windows, PowerShell fullscreen watcher, installer.
- AI provider request shapes follow documented REST formats from knowledge and are tested only against mocks; **no live API call has been made**. Check current official docs and model ids before relying on them. OmniRoute endpoint/format is an assumption (OpenAI-compatible at localhost:20128).
- Sprites are a first pass of the sheet (no photo was attached; the selfie/video mentioned in the prompt were not provided). Needs visual iteration vs the sheet (outfits, expressions, props).
- Memory retrieval is lexical hashed n-grams, not neural embeddings.
- Backtest results exist only on synthetic data; **no strategy has any evidence of an edge.**

## Implemented features
See PROJECT_STATUS "Completed phases" and ARCHITECTURE.md.
- Video-reference interaction update: avatar prompts and quick replies now follow the clip in English or Egyptian Arabic; AI chat replies follow the selected language (Auto / English / Arabic Egyptian); assistant replies appear as text in the overlay. Voice output is disabled.
- Coffee mini-game now uses mouse movement to guide Memo under falling cups and tracks catches; focus mode answers distraction clicks with “Shh. We're locked in” and keeps its 25-minute timer.
- Dialogue refresh: 16 bilingual check-ins run from a shuffled deck without repeating until the deck is exhausted; English and Egyptian Arabic activity replies have more varied lines.
- Outfit picker: five clothing colorways (classic, sky blue, forest green, burgundy, sand) can be selected in Settings and update the overlay sprite live.
- Computer Use task loop: Windows screen capture, vision prompts through OmniRoute, one proposed click/type/key/scroll/drag at a time, confirmation before each action, and a fresh screen check after each completed step. Trading/broker/wallet windows are blocked. Runtime behavior still needs an interactive Windows check.

## Remaining work
Voice (Phase 4), interactive Windows verification of Computer Use (screen capture, target selection, OmniRoute vision/tool calls, action prompts), real market-data ingestion (REST/WebSocket, official sources), Trading Academy content + source tracking, continuous research engine with checkpoints, ML strategies, broker adapter per supported broker (official API only), paper-trading forward tests, dashboard charts, outfits/weather scenes/mini-games/focus mode/badges from the Kimbo PDF, installer + icons (.ico) + safe updates, Windows testing.

## Known bugs / risks
- None known beyond the caveats above. Tests found+fixed: backtest staleness unit bug (pandas datetime resolution), negative rAF dt.
- This update built successfully with npm run build; the automated test suites were not run. The updated app did not remain open when launched in this environment, so runtime behavior still needs an interactive Windows check.

## Blockers
- Needs a Windows machine for DPI/transparency/installer verification; NSIS build needs Windows (or wine).
- Needs the user's API keys (entered via Settings) for live provider verification; no broker chosen yet.
- Original photo + Kimbo video not in the project directory.

## Exact next task
Run a Windows interactive Computer Use session with the configured OmniRoute server and a model that supports vision and tool calls. The current Memo setting points to `http://127.0.0.1:3000/v1`; verify that the server is started and can accept the screenshot/action schema before relying on the loop. Then implement real market-data ingestion in `backend/memo_trading/market_data.py` (one official exchange REST client, validation, SQLite store, resume).
