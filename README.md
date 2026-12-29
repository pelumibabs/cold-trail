<a href="https://pelumibabs.github.io/cold-trail/"><img src="docs/card.png" alt="Cold Trail. The left half shows birds carrying stolen crumbs across the snow at dusk. The right half shows the same field as the owl sees it, in heat."></a>

# Cold Trail

**How many stolen crumbs can you get past the owl?** Play in your browser, then write a detector that catches the next player.

**[Play today's heist](https://pelumibabs.github.io/cold-trail/)** · no signup, nothing to install

A new heist opens every day, and everyone gets the same field, the same owl and one try. When you're done, see how you did against 84 scripted thieves and everyone who posted a game on the same field. Or send a friend a link: it holds your whole game, so they can watch how you did it and then try to beat you.

You have four birds, 48 hours and 50,000 crumbs that aren't yours. The owl is a fraud detector. It scores every transfer, and at 50% suspicion the account freezes with the crumbs in it. Every field is different: each bird can only hold so much, and the gate out shuts for part of every day. Your trail glows while it's warm and fades as it cools, so sometimes the best move is to wait. There are three feathers to win on every field, and a scripted thief who sees only what you see has won all three.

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
| # | Detector | Score | New months | Money saved | Honest transfers blocked | Right when fraud is rare | Smash | Drip | Relay | Mimic | By |
|--:|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|---|
| 1 | [Thicket](coldtrail/detectors/thicket.py) | **86.2** ± 3.6 | 86.9 | 90% | 0.37% | 20% | 84% | 88% | 96% | 93% | [@pelumibabs](https://github.com/pelumibabs) |
| 2 | [Murmur](coldtrail/detectors/murmur.py) | **85.9** ± 3.8 | 85.5 | 92% | 0.61% | 13% | 95% | 88% | 96% | 90% | [@pelumibabs](https://github.com/pelumibabs) |
| 3 | [Flock](coldtrail/detectors/flock.py) | **66.9** ± 5.2 | 70.5 | 73% | 0.62% | 17% | 89% | 86% | 97% | 21% | [@pelumibabs](https://github.com/pelumibabs) |
| 4 | [Spike](coldtrail/detectors/spike.py) | **61.8** ± 2.9 | 63.0 | 66% | 0.43% | 13% | 78% | 86% | 97% | 3% | [@pelumibabs](https://github.com/pelumibabs) |
| 5 | [Scorecard](coldtrail/detectors/scorecard.py) | **49.8** ± 4.0 | 52.4 | 57% | 0.75% | 7% | 84% | 76% | 65% | 4% | [@pelumibabs](https://github.com/pelumibabs) |
| 6 | [Apprentice](coldtrail/detectors/apprentice.py) | **48.4** ± 5.3 | 50.7 | 65% | 1.61% | 9% | 92% | 83% | 75% | 8% | [@pelumibabs](https://github.com/pelumibabs) |
| 7 | [Rulebook](coldtrail/detectors/rulebook.py) | **13.2** ± 8.4 | 16.3 | 60% | 4.72% | 1% | 97% | 62% | 65% | 17% | [@pelumibabs](https://github.com/pelumibabs) |
<!-- /leaderboard -->

Score is the share of money saved, minus 10 points for every 1% of honest transfers blocked. It is averaged over eight simulated months, and ± is the standard deviation between them. **New months** is the same score on 20 months drawn at random when the table was built, so a detector tuned to the public eight gives itself away.

**Right when fraud is rare** is there because this bank is a rough neighbourhood: about 1 transfer in 20 is fraud, far more than a real bank should ever see. So every detector also plays 20 months with an eighth of the campaigns, where it is about 1 in 140. The column says how many of its blocks were right in those months. Even good detectors stop mostly honest people there, which is why real banks ask you before they block you.

On the site you can see a whole month through each detector's eyes, with every transfer as a dot.

**`Thicket` is the one to beat.** It is a hundred boosted trees, the standard tool for this job, so the bar is honest. `Murmur`, twenty-four spiking neurons on every account, is close behind it.

### What we have learned so far

- **A good bank guard isn't always a good owl.** `Thicket` is far ahead of `Spike` at the bank, yet in the game it is no harder to rob.
- **Memory helps, spikes cost.** I trained the same small network 36 times. With only the transfer itself to look at, a leaking memory is worth 29 points or more. Sending whole spikes in place of a smooth signal costs about 2 points when the network sees everything, and 10 when it doesn't.
- **Simulated fraud leaks.** Six different giveaways have been found and closed here, one of them worth 92 points to five lines of code.

The tests, the numbers and what they don't show are in [RESEARCH.md](RESEARCH.md).

## What the detectors face

Each month has 160 customers and about 33 fraud campaigns. The tactic changes every week, in a new order every month, so a detector tuned to last week's fraud struggles with this week's:

| Tactic | What happens |
|---|---|
| Smash | Empty an account in a few big transfers |
| Drip | Many small payments, each close to normal |
| Relay | Pass the money through other accounts first |
| Mimic | Build a history with the payee, then copy normal habits |

Honest customers are awkward too. They pay rent just after payday, buy sofas, shop at 3 am and hire plumbers nobody else has ever paid. Thieves buy gift cards at busy shops and use mules with a normal-looking past. The truth about a transfer arrives one to three days late, through an optional `learn()` method, and a stolen account is only reported once money is missing.

This benchmark has had holes, and [RESEARCH.md](RESEARCH.md#holes-we-found-and-closed) lists them. If you find another, please open an issue.

## Post a game

When a game ends, **Post this game** opens an issue with your moves filled in. From then on, anyone who finishes the same field sees your name and your haul beside theirs. There is no server: the page reads the issues and plays every game again before it counts, so nobody can post a haul they didn't make.

Posted games also feed a dataset. Fraud data is usually scripted, and this is meant to hold tactics people came up with. A maintainer replays each game and adds the moves to [`data/games.jsonl`](data/). The issue is public and shows your GitHub name; the dataset holds only the moves.

The dataset starts empty. The first games in it could be yours.

## Good to know

- **It's a simulation.** A high score here doesn't mean a detector would work on real payments.
- **The leaderboard months are public**, so it's possible to overfit to them. Please train on other seeds, as [`tools/train.py`](tools/train.py) does. The new months column is there to catch it.
- **It teaches no real laundering.** There are no real limits, institutions or payment systems in it.

## Under the hood

The game rules exist in JavaScript for the browser and in Python for the arena. The tests play 300 random games in both and compare every balance, signal and score. The site has no build step, framework or tracking: the field is drawn on a canvas by [`docs/scene.js`](docs/scene.js). Detectors without a JavaScript version run in the browser through [Pyodide](https://pyodide.org).

The third feather is the best haul of 84 scripted thieves who see only what you see, and the others are 30% and 65% of it. `python tools/balance.py` looks for the best plan a thief could find by testing every move first, then replays it on other fields. A copied plan rarely gets far, and no single habit I searched for won the third feather on more than about one field in five.

```bash
pip install pytest && python -m pytest     # tests (the browser comparison also needs Node.js)
python -m http.server -d docs              # run the site locally
python tools/balance.py                    # how much a player can get out
python tools/train.py                      # train Spike, Flock and the scorecard again
pip install jax && python tools/neurons.py          # train Murmur and repeat the spiking test (over an hour)
pip install scikit-learn && python tools/grow.py    # grow the trees again
node tools/art.js                          # redraw the pictures above (see the top of the file)
```

Made by [Daniel Babs](https://github.com/pelumibabs), who researches spiking neural networks for fraud detection. Code is MIT. Posted games are CC0. The fonts are Climate Crisis and Familjen Grotesk, both under the SIL Open Font License.
