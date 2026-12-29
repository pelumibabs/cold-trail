# Cold Trail: design

**Why:** one public repo people want to play, share and fork, that also gives fraud research something new: fraud tactics invented by people, not by a script.

**Two halves, one engine**
1. **The game** (`docs/`, GitHub Pages). You have stolen funds in a fake bank and 48 hours. Move them out before the AI freezes you.
2. **The arena** (`coldtrail/`). Anyone writes a detector in one Python file and opens a pull request. It is ranked on money saved minus good customers blocked.

**How they connect:** both compute the same seven signals per transfer. Detectors on the leaderboard can be played against in the browser. Players may donate a finished game; donated games are replayed, checked and added to `data/games.jsonl`.

**Goals:** playable in seconds with no signup; a detector is under 30 lines; results reproduce with one command; tactics change week by week, in a new order each month, so detectors face drift.

**Non-goals:** accounts, a server, real bank data, a production fraud system.

**Would be a failure if:** it taught real laundering. Everything is abstract: fictional currency, no institutions, limits, payment rails or real thresholds.

## Approaches
- **Everything in Python in the browser:** one engine, but a slow first load. Rejected for the main game.
- **JavaScript game, Python arena, tested to agree (picked):** instant load; tests replay the same games in both languages. Python in the browser loads only when you pick a detector that has no JavaScript version.
- **Game with a server:** automatic data collection, but hosting costs, moderation and privacy work.

## Honest limits
- The bank is simulated. Scores do not predict performance on real fraud.
- Leaderboard seeds are public, so detectors can overfit to them.
- Donated games arrive as public GitHub issues under the player's name. Only the moves go into the dataset, but the issue itself is not anonymous, and the button says so.
