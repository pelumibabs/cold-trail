# Cold Trail: build plan

**Goal:** a tested first version of the game, the arena and the leaderboard.
**Stack:** Python 3.10+ standard library only; plain JavaScript, no build tools.
**Spec:** `2026-12-28-cold-trail-design.md`

| # | Deliverable | Files | Proved by |
|---|---|---|---|
| 1 | Ledger: `features(tx) -> dict` of seven signals in 0..1 | `coldtrail/ledger.py` | `tests/test_ledger.py` |
| 2 | Bank simulator with four fraud tactics, one per week | `coldtrail/bank.py` | `tests/test_bank.py`: same seed, same run; labels never reach a detector |
| 3 | Detector API and four detectors | `coldtrail/detector.py`, `coldtrail/detectors/` | `tests/test_detectors.py` |
| 4 | Scoring, leaderboard, CLI | `coldtrail/score.py`, `coldtrail/__main__.py` | `tests/test_score.py` |
| 5 | Game rules in Python and JavaScript | `coldtrail/game.py`, `docs/engine.js` | `tests/test_parity.py`: random games match in both |
| 6 | Game screen | `docs/index.html`, `docs/app.js`, `docs/style.css` | played in a real browser, desktop and phone |
| 7 | README, contributing guide, CI | root, `.github/` | a clean checkout passes CI commands |

## Review focus
- A detector that crashes or returns NaN: named error, never a silent zero.
- Sending more than the balance, zero, or to yourself: refused, and the clock does not move.
- A donated game that was edited by hand: rejected on replay.
- Reloading mid-game or blocked browser storage: the game still starts.
- No internet for the Python runtime: clear message, built-in opponents still work.
