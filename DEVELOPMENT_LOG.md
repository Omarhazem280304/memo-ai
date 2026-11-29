# DEVELOPMENT_LOG
## 2026-11-27 session 1
Scaffolded project; sprites (19 states); companion brain; Electron overlay/tray/control center; AI router/memory/permissions; Python trading core. Bugs found by tests: backtest staleness bar-seconds (pandas datetime unit), negative rAF dt, API nested model 422, unverified-account failures not counted. Checkpoint: git commit "session 1".
# 2026-11-28 — Video-reference interaction pass

- Reviewed the Memo desktop companion video and updated the overlay's check-in prompts and replies in English and natural Egyptian Arabic.
- Added Auto / English / Arabic (Egyptian) response preference to Settings; Auto follows the language used in AI Chat.
- AI replies appear as text in the overlay; voice output is disabled by the user's preference.
- Updated the coffee game so Memo follows the mouse to catch falling cups; added the focus-mode distraction response.
- npm run build passed. No tests were run in this pass. The app did not stay open when launched, so Windows runtime behavior remains unverified.

# 2026-11-28 — Dialogue variety and outfits

- Expanded the bilingual check-in deck to 16 varied prompts, shuffled without repeats until all are used; added varied English and Egyptian Arabic activity responses.
- Added five selectable clothing colorways in Settings; changing the selection refreshes the overlay sprite immediately.
- Added a prompt instruction for the AI chat to vary wording and avoid repeating recent phrasing.
- npm run build passed. No tests were run in this pass.
