<a href="https://pelumibabs.github.io/cold-trail/"><img src="docs/demo.gif" width="100%" alt="A game of Cold Trail. Birds carry stolen crumbs across the snow, the view switches to heat, night falls and the owl freezes two accounts."></a>

# Cold Trail

**How many stolen crumbs can you get past the owl?** Play in your browser, then write the detector that catches the next player.

### [▶ Play today's heist](https://pelumibabs.github.io/cold-trail/)

No signup, nothing to install. [![check](https://github.com/pelumibabs/cold-trail/actions/workflows/check.yml/badge.svg)](https://github.com/pelumibabs/cold-trail/actions/workflows/check.yml)

You have four birds, 48 hours and 50,000 crumbs that aren't yours. The owl is a working fraud detector, a different one each day: fixed rules, logistic regression, boosted trees or spiking neurons. It scores every transfer, and at 50% suspicion the account freezes with the crumbs in it. Your trail glows while it's warm and fades as it cools, so sometimes the best move is to wait.

- **One field a day.** Everyone gets the same birds, the same gate and one try. There are three feathers to win.
- **See how it's done.** The page suggests what to send and when to rest. When you finish, watch the best of 84 scripted thieves on your field, and see how other players did.
- **Dare a friend.** A link holds your whole game. They can watch it, then try to beat it.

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

Fork the repo, save yours as `coldtrail/detectors/night_watch.py`, and score it. You need Python 3.10 or newer and nothing else:

```bash
python -m coldtrail score night_watch
```

Then open a pull request. Once it's merged, people can play against your detector on the site. [How to enter, and ideas nobody has tried yet](CONTRIBUTING.md)

<!-- leaderboard -->
| # | Detector | Score | Money saved | Honest transfers blocked | Right when fraud is rare | By |
|--:|---|--:|--:|--:|--:|---|
| 1 | [Thicket](coldtrail/detectors/thicket.py) | **88.0** ± 0.4 | 92% | 0.36% | 20% | [@pelumibabs](https://github.com/pelumibabs) |
| 2 | [Murmur](coldtrail/detectors/murmur.py) | **85.9** ± 0.6 | 92% | 0.61% | 11% | [@pelumibabs](https://github.com/pelumibabs) |
| 3 | [Flock](coldtrail/detectors/flock.py) | **71.2** ± 0.8 | 78% | 0.65% | 19% | [@pelumibabs](https://github.com/pelumibabs) |
| 4 | [Spike](coldtrail/detectors/spike.py) | **63.8** ± 0.5 | 68% | 0.43% | 12% | [@pelumibabs](https://github.com/pelumibabs) |
| 5 | [Scorecard](coldtrail/detectors/scorecard.py) | **53.5** ± 0.9 | 61% | 0.77% | 7% | [@pelumibabs](https://github.com/pelumibabs) |
| 6 | [Apprentice](coldtrail/detectors/apprentice.py) | **52.1** ± 0.8 | 69% | 1.65% | 9% | [@pelumibabs](https://github.com/pelumibabs) |
| 7 | [Rulebook](coldtrail/detectors/rulebook.py) | **17.0** ± 1.2 | 63% | 4.61% | 1% | [@pelumibabs](https://github.com/pelumibabs) |
<!-- /leaderboard -->

**`Thicket` is the one to beat:** a hundred boosted trees, the standard tool for this job. `Murmur`, twenty-four spiking neurons on every account, is one or two points behind it. `Scorecard` and `Apprentice` are too close to call: on another 60 new months they were half a point apart.

Score is the share of money saved, minus 10 points for every 1% of honest transfers blocked. It is averaged over 40 simulated months drawn at random when the table was built, so nobody can have tuned a detector to them. ± is the standard error.

**Right when fraud is rare** says how many of a detector's blocks were right once fraud drops from 1 transfer in 20 to about 1 in 140. Payment fraud at a real bank is usually rarer still. The [research notes](RESEARCH.md#when-fraud-is-rare) show what a stricter line does.

## What it has shown so far

- **A good bank guard isn't always a good owl.** `Thicket` is far ahead of `Spike` at the bank, yet in the game it is no harder to rob.
- **A high score doesn't travel.** On 1.75 million payments simulated by [other researchers](RESEARCH.md#does-any-of-it-carry-over), every detector here goes nearly blind, except `Apprentice`, the one that keeps learning.
- **Neither does a finding.** At this bank, memory is worth 29 points or more to a small network that sees only the transfer, and sending whole spikes costs 2 to 10. On the other payments the same memory doesn't help. Boosted trees win in both places.
- **Simulated fraud leaks.** Six giveaways, four ways to rig the scoring and a weak lock have been found and closed here. One giveaway was worth 92 points to five lines of code.

The tests, the numbers and what they don't show are in [RESEARCH.md](RESEARCH.md).

## The bank

Each month has 160 customers and about 33 fraud campaigns. The tactic changes every week, in a new order every month:

| Tactic | What happens |
|---|---|
| Smash | Empty an account in a few big transfers |
| Drip | Many small payments, each close to normal |
| Relay | Pass the money through other accounts first |
| Mimic | Build a history with the payee, then copy normal habits |

Honest customers are awkward too. They pay rent just after payday, buy sofas, shop at 3 am and hire plumbers nobody else has ever paid. The truth about a transfer arrives one to three days late, and a stolen account is only reported once money is missing.

## Post a game

Fraud data is usually scripted. Yours isn't. When a game ends, tick the box for [the terms](https://pelumibabs.github.io/cold-trail/terms.html) and **Post this game** opens an issue with your moves filled in, and from then on your name and haul show up beside everyone else's on that field. There is no server: the page plays every posted game again before it counts, so the moves really do get that much out. It can't tell whether a person or a program thought of them.

Posted games also feed an open dataset, [`data/games.jsonl`](data/). It starts empty, so the first games in it could be yours. The issue is public and shows your GitHub name; the dataset holds only the moves.

## Good to know

- **It's a simulation.** A high score here doesn't mean a detector would work on real payments, or even at [another simulated bank](RESEARCH.md#does-any-of-it-carry-over).
- **It teaches no real laundering.** There are no real limits, institutions or payment systems in it.
- **It has no tracking, framework or build step.** The game is plain JavaScript drawn on a canvas, and the arena is plain Python. The tests play 300 random games in both and compare every balance, signal and score.

```bash
pip install pytest && python -m pytest     # tests (the browser comparison also needs Node.js)
python -m http.server -d docs              # run the site locally
```

Made by [Daniel Babs](https://github.com/pelumibabs), who researches spiking neural networks for fraud detection. If you use it in your work, there is a [citation](CITATION.cff). Code is MIT. Posted games are CC0. The fonts are Climate Crisis and Familjen Grotesk, both under the SIL Open Font License.
