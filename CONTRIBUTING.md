# Enter a detector

1. Fork the repo and create `coldtrail/detectors/your_name.py`. Use lowercase letters and underscores.
2. Define one class that extends `Detector`, with a `name`, your GitHub name as `author`, and a one-line docstring. The docstring appears on the site.
3. Return a number from 0 to 1 from `score()`. At 0.5 or more the transfer is blocked.
4. Run `python -m coldtrail score your_name` and `python -m pytest`.
5. Open a pull request with the table row it printed and a sentence on the idea. Please don't commit leaderboard files. They are rebuilt after merging.

## What you get

`tx` holds `hour`, `sender`, `payee`, `amount`, `balance`, `usual`, `age_days` and `signals`. Every signal is from 0 to 1 and uses only what happened before the transfer:

| Signal | Meaning |
|---|---|
| `size` | How far the amount is above the account's usual payment. 16 times or more is 1 |
| `drain` | Share of the balance being sent |
| `rush` | Transfers out in the last 6 hours. Four or more is 1 |
| `relay` | How much of the amount came in during the last 6 hours |
| `stranger` | 1 for a first payment to someone, then a half, a third and so on |
| `newborn` | 1 for a new account, falling to 0 at 180 days |
| `night` | 1 between midnight and 6 am |

A fresh detector is made for every month, so you can keep state in `self`. Add `learn(self, tx, is_fraud)` if you want the truth about each transfer, one to three days later. Account names are scrambled, so there is nothing to read in them.

## Rules

- Standard library only, plus `coldtrail.ledger`, so it can run in the browser.
- No network, files, or reading the simulator's internals. A test checks the code, and your detector runs in a separate process that doesn't hold the answers. On Linux the kernel locks that process.
- At most three minutes and 2 GB of memory for one month. The slowest detector here needs about a second.
- Don't train on the public seeds in `coldtrail/score.py`. The ranking is played on 40 new months, so it wouldn't help.
- Honest results are welcome even when they don't top the table. An unusual idea with a low score is still worth playing against.

## Ideas nobody has tried yet

- **Never stop learning.** `Apprentice` is near the bottom here, yet it was the only one that coped with [someone else's payments](RESEARCH.md#does-any-of-it-carry-over). A strong detector that also keeps learning might do both.
- **Follow the money.** Treat accounts as a graph and score how close a payee is to accounts that were reported.
- **Know the customer.** Learn each account's own rhythm, its hours and its amounts, and flag what doesn't fit.
- **Ask how surprised you are.** A Bayesian or hidden Markov model of what each tactic looks like, updated with every transfer.
- **Only the odd ones out.** An isolation forest that never looks at a label.
- **Hold back.** A detector that is almost never wrong when fraud is rare, whatever that costs in score.
- **Small and strange.** The best score you can get in ten lines.

# Under the hood

The game rules exist in JavaScript for the browser ([`docs/engine.js`](docs/engine.js)) and in Python for the arena ([`coldtrail/game.py`](coldtrail/game.py)). Detectors without a JavaScript version run in the browser through [Pyodide](https://pyodide.org).

The third feather is the best haul of 84 scripted thieves who see only what you see, and the others are 20% and 60% of it. `python tools/balance.py` looks for the best plan a thief could find by testing every move first, then replays it on other fields. A copied plan rarely gets far, and no single habit I searched for won the third feather on more than about one field in five.

```bash
python tools/balance.py                    # how much a player can get out
python tools/train.py                      # train Spike, Flock and the scorecard again
pip install jax && python tools/neurons.py          # train Murmur and repeat the spiking test (over an hour)
pip install scikit-learn && python tools/grow.py    # grow the trees again
python tools/outside.py path/to/data       # repeat the tests on outside payments (see the top of the file)
node tools/art.js                          # redraw the pictures (see the top of the file)
```

# For maintainers

Read a detector before merging it: it runs on your machine and in players' browsers. After merging, run `python -m coldtrail leaderboard` and commit the result. To add a posted game to the dataset, save the issue text to a file and run `python -m coldtrail add-game file.md`.

If you touch the page, run `npm ci && npm test`. It plays the real page without a browser: the welcome, a whole game, a friend's link and the players' board.

If you change a game rule, change `coldtrail/` and `docs/engine.js` together. The tests will tell you if they disagree.
