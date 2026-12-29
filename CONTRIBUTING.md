# Enter a detector

1. Fork the repo and create `coldtrail/detectors/your_name.py`. Use lowercase letters and underscores.
2. Define one class that extends `Detector`, with a `name`, your GitHub name as `author`, and a one-line docstring. The docstring appears on the site.
3. Return a number from 0 to 1 from `score()`. At 0.5 or more the transfer is blocked.
4. Run `python -m coldtrail score your_name` and `python -m pytest`.
5. Open a pull request with both scores (the public months and the new ones) and a sentence on the idea. Please don't commit leaderboard files. They are rebuilt after merging.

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
- No network, files, or reading the simulator's internals. A test checks the code, and each month is scored in a separate process that doesn't hold the answers.
- Don't train on the leaderboard seeds in `coldtrail/score.py`.
- Honest results are welcome even when they don't top the table. An unusual idea with a low score is still worth playing against.

# For maintainers

Read a detector before merging it: it runs on your machine and in players' browsers. After merging, run `python -m coldtrail leaderboard` and commit the result. To add a posted game to the dataset, save the issue text to a file and run `python -m coldtrail add-game file.md`.

If you change a game rule, change `coldtrail/` and `docs/engine.js` together. The tests will tell you if they disagree.
