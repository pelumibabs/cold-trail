<a href="https://pelumibabs.github.io/cold-trail/"><img src="docs/card.png" alt="Cold Trail. The left half shows birds carrying stolen crumbs across the snow at dusk. The right half shows the same field as the owl sees it, in heat."></a>

# Cold Trail

**Can you get 50,000 stolen crumbs past the owl?** Play in your browser, then write a detector that catches the next player.

**[Play today's heist](https://pelumibabs.github.io/cold-trail/)** · no signup, nothing to install

A new heist opens every day, and everyone gets the same field, the same owl and one try. When you're done, send a friend a link. It holds your whole game, so they can watch how you did it and then try to beat you.

You have four birds, 48 hours and a stash that isn't yours. The owl is a fraud detector. It scores every transfer, and at 50% suspicion the account freezes with the crumbs in it. Your trail glows while it's warm and fades as it cools, so sometimes the best move is to wait.

![A game against Spike: birds carry crumbs across the snow, the view switches to heat, night falls and two accounts freeze](docs/demo.gif)

The strip under the field is live. Against `Spike` and `Flock`, it shows the charge on every account's neuron as it builds, leaks away and fires.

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
| 1 | [Flock](coldtrail/detectors/flock.py) | **71.9** ± 9.1 | 81% | 0.89% | 70% | 89% | 100% | 64% | [@pelumibabs](https://github.com/pelumibabs) |
| 2 | [Spike](coldtrail/detectors/spike.py) | **65.2** ± 5.4 | 74% | 0.88% | 84% | 92% | 100% | 20% | [@pelumibabs](https://github.com/pelumibabs) |
| 3 | [Scorecard](coldtrail/detectors/scorecard.py) | **64.0** ± 5.8 | 73% | 0.93% | 87% | 77% | 99% | 29% | [@pelumibabs](https://github.com/pelumibabs) |
| 4 | [Apprentice](coldtrail/detectors/apprentice.py) | **60.7** ± 5.9 | 72% | 1.18% | 86% | 77% | 100% | 27% | [@pelumibabs](https://github.com/pelumibabs) |
| 5 | [Rulebook](coldtrail/detectors/rulebook.py) | **10.2** ± 6.3 | 57% | 4.73% | 98% | 62% | 38% | 33% | [@pelumibabs](https://github.com/pelumibabs) |
<!-- /leaderboard -->

Score is the share of money saved, minus 10 points for every 1% of honest transfers blocked. It is averaged over eight simulated months, and ± is the standard deviation between them.

On the site you can see a whole month through each detector's eyes, with every transfer as a dot.

**Mimic is still wide open.** That is the tactic where the thief befriends the payee first and then copies the customer's habits. The best detector here saves less than two thirds of that money.

### Do the spiking neurons help?

`Flock` is a small network of leaky integrate-and-fire neurons. Charge builds up with each transfer, leaks away, travels with the money, and jolts the next account when a neuron fires. I gave a copy of it the same inputs and the same training, but took the neurons away, so it judged each transfer alone. On 40 months that nobody trained on:

| Detector | Score |
|---|--:|
| Flock | **71.1** |
| Flock without neurons | 66.0 |
| Spike | 65.3 |
| Scorecard (logistic regression) | 61.4 |

Flock beat its copy in 33 of the 40 months. It also gets to use fraud reports and the history of each payee, which Scorecard doesn't, so the fair comparison is with the copy.

## What the detectors face

Each month has 160 customers and 32 fraud campaigns. The tactic changes every week, so a detector tuned to last week's fraud struggles with this week's:

| Week | Tactic | What happens |
|--:|---|---|
| 1 | Smash | Empty an account in a few big transfers |
| 2 | Drip | Many small payments, each close to normal |
| 3 | Relay | Pass the money through other accounts first |
| 4 | Mimic | Build a history with the payee, then copy normal habits |

Honest customers are awkward too. They pay rent just after payday, buy sofas, shop at 3 am and hire plumbers nobody else has ever paid. Thieves buy gift cards at busy shops and use mules with a normal-looking past. The truth about a transfer arrives one to three days late, through an optional `learn()` method, and a stolen account is only reported once money is missing.

An earlier version of this benchmark had a hole: five lines that asked "has anyone else ever paid this account?" scored 92. That trick now scores below zero, and a test keeps it that way. If you find another hole, please open an issue.

## Donate a game

Fraud datasets are usually scripted. This one is meant to hold tactics people came up with. When a game ends, **Donate this game** opens an issue with your moves filled in. A maintainer checks it by replaying it, then adds the moves to [`data/games.jsonl`](data/). The issue is public and shows your GitHub name; the dataset holds only the moves.

The dataset starts empty. The first games in it could be yours.

## Good to know

- **It's a simulation.** A high score here doesn't mean a detector would work on real payments.
- **The leaderboard months are public**, so it's possible to overfit to them. Please train on other seeds, as [`tools/train.py`](tools/train.py) does.
- **It teaches no real laundering.** There are no real limits, institutions or payment systems in it.

## Under the hood

The game rules exist in JavaScript for the browser and in Python for the arena. The tests play 180 random games in both and compare every balance, signal and score. The site has no build step, framework or tracking: the field is drawn on a canvas by [`docs/scene.js`](docs/scene.js). Detectors without a JavaScript version run in the browser through [Pyodide](https://pyodide.org).

Par for a field comes from 24 scripted thieves who see only what you see. `python tools/balance.py` also tries thieves who can test every move before making it: they get nearly everything past the other owls. The best plan found against `Flock` got about 27,000 of the 50,000 out.

```bash
pip install pytest && python -m pytest     # tests (the browser comparison also needs Node.js)
python -m http.server -d docs              # run the site locally
python tools/balance.py                    # how much a player can get out
node tools/art.js                          # redraw the pictures above (see the top of the file)
```

Made by [Daniel Babs](https://github.com/pelumibabs), who researches spiking neural networks for fraud detection. Code is MIT. Donated games are CC0. The fonts are Climate Crisis and Familjen Grotesk, both under the SIL Open Font License.
