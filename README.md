<a href="https://pelumibabs.github.io/cold-trail/"><img src="docs/card.png" alt="Cold Trail. The left half shows birds carrying stolen crumbs across the snow at dusk. The right half shows the same field as the owl sees it, in heat."></a>

# Cold Trail

**Can you get 50,000 stolen crumbs past the owl?** Play in your browser, then write a detector that catches the next player.

**[Play now](https://pelumibabs.github.io/cold-trail/)** · no signup, nothing to install

You have four birds, 48 hours and a stash that isn't yours. The owl is a fraud detector. It scores every transfer, and at 50% suspicion the account freezes with the crumbs in it. Your trail glows while it's warm and fades as it cools, so sometimes the best move is to wait.

![A game against Spike: birds carry crumbs across the snow, the view switches to heat, night falls and two accounts freeze](docs/demo.gif)

The strip under the field is live. Against `Spike`, it shows the charge on every account's neuron as it builds, leaks away and fires.

## Beat the leaderboard

A detector is one Python file:

```python
from coldtrail import Detector

class NightWatch(Detector):
    """Distrusts big transfers after midnight."""
    name = "Night Watch"
    author = "your-github-name"

    def score(self, tx):
        s = tx["signals"]
        return 0.9 if s["night"] and s["size"] > 0.3 else 0.1
```

Fork the repo, save yours in `coldtrail/detectors/`, and score it. You need Python 3.10 or newer and nothing else:

```bash
python -m coldtrail score night_watch
```

Then open a pull request. Once it's merged, people can play against your detector on the site. [How to enter](CONTRIBUTING.md)

<!-- leaderboard -->
| # | Detector | Score | Money saved | Honest transfers blocked | Smash | Drip | Relay | Mimic | By |
|--:|---|--:|--:|--:|--:|--:|--:|--:|---|
| 1 | [Scorecard](coldtrail/detectors/scorecard.py) | **71.8** ± 4.5 | 84% | 1.24% | 94% | 89% | 100% | 53% | [@pelumibabs](https://github.com/pelumibabs) |
| 2 | [Apprentice](coldtrail/detectors/apprentice.py) | **69.3** ± 4.9 | 80% | 1.11% | 94% | 89% | 100% | 39% | [@pelumibabs](https://github.com/pelumibabs) |
| 3 | [Spike](coldtrail/detectors/spike.py) | **66.2** ± 2.6 | 69% | 0.24% | 79% | 87% | 98% | 12% | [@pelumibabs](https://github.com/pelumibabs) |
| 4 | [Rulebook](coldtrail/detectors/rulebook.py) | **6.5** ± 10.0 | 51% | 4.46% | 100% | 61% | 27% | 17% | [@pelumibabs](https://github.com/pelumibabs) |
<!-- /leaderboard -->

Score is the share of money saved, minus 10 points for every 1% of honest transfers blocked. It is averaged over eight simulated months, and ± is the standard deviation between them.

On the site you can see a whole month through each detector's eyes, with every transfer as a dot.

**Nobody handles Mimic well yet.** That is the tactic where the thief befriends the payee first and then copies the customer's habits.

## What the detectors face

Each month has 160 customers and 32 fraud campaigns. The tactic changes every week, so a detector tuned to last week's fraud struggles with this week's:

| Week | Tactic | What happens |
|--:|---|---|
| 1 | Smash | Empty an account in a few big transfers |
| 2 | Drip | Many small payments, each close to normal |
| 3 | Relay | Pass the money through other accounts first |
| 4 | Mimic | Build a history with the payee, then copy normal habits |

Honest customers are awkward too. They pay rent just after payday, buy sofas and shop at 3 am. The truth about each transfer arrives a day late, through an optional `learn()` method.

## Donate a game

Fraud datasets are usually scripted. This one is meant to hold tactics people came up with. When a game ends, **Donate this game** opens an issue with your moves filled in. A maintainer checks it by replaying it, then adds the moves to [`data/games.jsonl`](data/). The issue is public and shows your GitHub name; the dataset holds only the moves.

The dataset starts empty. The first games in it could be yours.

## Good to know

- **It's a simulation.** A high score here doesn't mean a detector would work on real payments.
- **The leaderboard months are public**, so it's possible to overfit to them. Please train on other seeds, as [`tools/train.py`](tools/train.py) does.
- **It teaches no real laundering.** There are no real limits, institutions or payment systems in it.

## Under the hood

The game rules exist in JavaScript for the browser and in Python for the arena. The tests play 180 random games in both and compare every balance, signal and score. The site has no build step, framework or tracking: the field is drawn on a canvas by [`docs/scene.js`](docs/scene.js). Detectors without a JavaScript version run in the browser through [Pyodide](https://pyodide.org).

`Spike` puts a leaky integrate-and-fire neuron on every account. Suspicion builds up with each transfer, leaks away over time and travels with the money. Plain logistic regression still beats it on score, though Spike blocks far fewer honest customers.

```bash
pip install pytest && python -m pytest     # tests (the browser comparison also needs Node.js)
python -m http.server -d docs              # run the site locally
python tools/balance.py                    # how much a player can get out
node tools/art.js                          # redraw the pictures above (see the top of the file)
```

Made by [Daniel Babs](https://github.com/pelumibabs), who researches spiking neural networks for fraud detection. Code is MIT. Donated games are CC0. The fonts are Climate Crisis and Familjen Grotesk, both under the SIL Open Font License.
