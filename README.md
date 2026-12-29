<a href="https://pelumibabs.github.io/cold-trail/"><img src="docs/card.png" alt="Cold Trail. The left half shows birds carrying stolen crumbs across the snow at dusk. The right half shows the same field as the owl sees it, in heat."></a>

# Cold Trail

**Can you get 50,000 stolen crumbs past the owl?** Play in your browser, then write a detector that catches the next player.

**[Play today's heist](https://pelumibabs.github.io/cold-trail/)** · no signup, nothing to install

A new heist opens every day, and everyone gets the same field, the same owl and one try. When you're done, send a friend a link. It holds your whole game, so they can watch how you did it and then try to beat you.

You have four birds, 48 hours and a stash that isn't yours. The owl is a fraud detector. It scores every transfer, and at 50% suspicion the account freezes with the crumbs in it. Every field is different: each bird can only hold so much, and the gate out shuts for part of every day. Your trail glows while it's warm and fades as it cools, so sometimes the best move is to wait.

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
| 1 | [Thicket](coldtrail/detectors/thicket.py) | **91.4** ± 2.1 | 95% | 0.35% | 97% | 90% | 99% | 94% | [@pelumibabs](https://github.com/pelumibabs) |
| 2 | [Flock](coldtrail/detectors/flock.py) | **68.1** ± 5.9 | 80% | 1.19% | 80% | 90% | 90% | 59% | [@pelumibabs](https://github.com/pelumibabs) |
| 3 | [Spike](coldtrail/detectors/spike.py) | **63.4** ± 4.5 | 74% | 1.03% | 88% | 91% | 91% | 24% | [@pelumibabs](https://github.com/pelumibabs) |
| 4 | [Scorecard](coldtrail/detectors/scorecard.py) | **56.7** ± 3.8 | 66% | 0.89% | 89% | 82% | 78% | 13% | [@pelumibabs](https://github.com/pelumibabs) |
| 5 | [Apprentice](coldtrail/detectors/apprentice.py) | **54.3** ± 3.4 | 67% | 1.22% | 89% | 80% | 82% | 15% | [@pelumibabs](https://github.com/pelumibabs) |
| 6 | [Rulebook](coldtrail/detectors/rulebook.py) | **17.0** ± 6.6 | 65% | 4.75% | 98% | 62% | 76% | 23% | [@pelumibabs](https://github.com/pelumibabs) |
<!-- /leaderboard -->

Score is the share of money saved, minus 10 points for every 1% of honest transfers blocked. It is averaged over eight simulated months, and ± is the standard deviation between them.

On the site you can see a whole month through each detector's eyes, with every transfer as a dot.

**`Thicket` is the one to beat.** It is a hundred boosted trees, the standard tool for this job, so the bar is honest. The best neurons here are more than 20 points behind.

### The best bank guard is easy to rob

The game turns the table around. `Thicket` learned from about a thousand scripted thefts, and players don't follow a script. This is what gets out of the 50,000 when a thief sees only what a player sees (par, over 150 fields), and when a thief may test every move first (the best of eight fields):

| Against | Scripted thief, middle field | Thief who can test every move |
|---|--:|--:|
| Flock | 6,700 | up to 27,900 |
| Spike | 10,800 | up to 40,300 |
| Scorecard | 25,100 | nearly all |
| Thicket | 31,800 | nearly all |
| Rulebook | 32,600 | nearly all |

The game is a different world from the bank: four accounts, two days and nobody to report the theft. So this doesn't show that neurons are better at catching real thieves. It does show how far a score on simulated fraud can be from what a person will do, which is why the [donated games](#donate-a-game) matter.

### Do the spiking neurons help?

`Flock` is a small network of leaky integrate-and-fire neurons. Charge builds up with each transfer, leaks away, and travels with the money. I gave a copy of it the same inputs and the same training, but took the neurons away, so it judged each transfer alone. I trained both three times from different random starts and scored them on 40 months that nobody trained on:

| Detector | Score on 40 unseen months |
|---|--:|
| Thicket (boosted trees) | **90.4** |
| Flock, three runs | 67.2 to 69.1 |
| Flock without neurons, three runs | 55.6 to 64.5 |
| Spike | 64.1 |
| Scorecard (logistic regression) | 55.7 |

So the neurons help, and the worst run with them beat the best run without. They still lose to boosted trees by a wide margin. Part of that gap is what each one gets to see: `Thicket` counts and sums a whole week of transfers, and `Flock` doesn't. Closing the gap with a spiking detector is an open problem, and a good first entry.

## What the detectors face

Each month has 160 customers and 32 fraud campaigns. The tactic changes every week, so a detector tuned to last week's fraud struggles with this week's:

| Week | Tactic | What happens |
|--:|---|---|
| 1 | Smash | Empty an account in a few big transfers |
| 2 | Drip | Many small payments, each close to normal |
| 3 | Relay | Pass the money through other accounts first |
| 4 | Mimic | Build a history with the payee, then copy normal habits |

Honest customers are awkward too. They pay rent just after payday, buy sofas, shop at 3 am and hire plumbers nobody else has ever paid. Thieves buy gift cards at busy shops and use mules with a normal-looking past. The truth about a transfer arrives one to three days late, through an optional `learn()` method, and a stolen account is only reported once money is missing.

This benchmark has had holes, and they are worth knowing about if you build one. Five lines that asked "has anyone else ever paid this account?" once scored 92. Later, one tactic turned out to pay on the exact hour, and the relay tactic gave itself away three times over: by the number of decimals in an account's usual amount, by gaps of exactly 20 hours, and by helper accounts that nobody had seen before. All of these are closed, and the tests check for them. If you find another, please open an issue.

## Donate a game

Fraud datasets are usually scripted. This one is meant to hold tactics people came up with. When a game ends, **Donate this game** opens an issue with your moves filled in. A maintainer checks it by replaying it, then adds the moves to [`data/games.jsonl`](data/). The issue is public and shows your GitHub name; the dataset holds only the moves.

The dataset starts empty. The first games in it could be yours.

## Good to know

- **It's a simulation.** A high score here doesn't mean a detector would work on real payments.
- **The leaderboard months are public**, so it's possible to overfit to them. Please train on other seeds, as [`tools/train.py`](tools/train.py) does.
- **It teaches no real laundering.** There are no real limits, institutions or payment systems in it.

## Under the hood

The game rules exist in JavaScript for the browser and in Python for the arena. The tests play 300 random games in both and compare every balance, signal and score. The site has no build step, framework or tracking: the field is drawn on a canvas by [`docs/scene.js`](docs/scene.js). Detectors without a JavaScript version run in the browser through [Pyodide](https://pyodide.org).

Par for a field is the best haul of 48 scripted thieves who see only what you see. `python tools/balance.py` looks for the best plan a thief could find by testing every move first, then replays it on other fields. A copied plan rarely gets far, so there is no answer to memorise.

```bash
pip install pytest && python -m pytest     # tests (the browser comparison also needs Node.js)
python -m http.server -d docs              # run the site locally
python tools/balance.py                    # how much a player can get out
python tools/train.py                      # train the neurons and the scorecard again
pip install scikit-learn && python tools/grow.py    # grow the trees again
node tools/art.js                          # redraw the pictures above (see the top of the file)
```

Made by [Daniel Babs](https://github.com/pelumibabs), who researches spiking neural networks for fraud detection. Code is MIT. Donated games are CC0. The fonts are Climate Crisis and Familjen Grotesk, both under the SIL Open Font License.
