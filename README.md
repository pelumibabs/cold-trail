<a href="https://pelumibabs.github.io/cold-trail/"><img src="docs/card.png" alt="Cold Trail. The left half shows birds carrying stolen crumbs across the snow at dusk. The right half shows the same field as the owl sees it, in heat."></a>

# Cold Trail

**How many stolen crumbs can you get past the owl?** Play in your browser, then write a detector that catches the next player.

**[Play today's heist](https://pelumibabs.github.io/cold-trail/)** · no signup, nothing to install

A new heist opens every day, and everyone gets the same field, the same owl and one try. When you're done, send a friend a link. It holds your whole game, so they can watch how you did it and then try to beat you.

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
| # | Detector | Score | New months | Money saved | Honest transfers blocked | Smash | Drip | Relay | Mimic | By |
|--:|---|--:|--:|--:|--:|--:|--:|--:|--:|---|
| 1 | [Thicket](coldtrail/detectors/thicket.py) | **86.2** ± 3.6 | 86.2 | 90% | 0.37% | 84% | 88% | 96% | 93% | [@pelumibabs](https://github.com/pelumibabs) |
| 2 | [Flock](coldtrail/detectors/flock.py) | **66.9** ± 5.2 | 71.6 | 73% | 0.62% | 89% | 86% | 97% | 21% | [@pelumibabs](https://github.com/pelumibabs) |
| 3 | [Spike](coldtrail/detectors/spike.py) | **61.8** ± 2.9 | 63.9 | 66% | 0.43% | 78% | 86% | 97% | 3% | [@pelumibabs](https://github.com/pelumibabs) |
| 4 | [Scorecard](coldtrail/detectors/scorecard.py) | **49.8** ± 4.0 | 55.3 | 57% | 0.75% | 84% | 76% | 65% | 4% | [@pelumibabs](https://github.com/pelumibabs) |
| 5 | [Apprentice](coldtrail/detectors/apprentice.py) | **48.4** ± 5.3 | 52.6 | 65% | 1.61% | 92% | 83% | 75% | 8% | [@pelumibabs](https://github.com/pelumibabs) |
| 6 | [Rulebook](coldtrail/detectors/rulebook.py) | **13.2** ± 8.4 | 15.4 | 60% | 4.72% | 97% | 62% | 65% | 17% | [@pelumibabs](https://github.com/pelumibabs) |
<!-- /leaderboard -->

Score is the share of money saved, minus 10 points for every 1% of honest transfers blocked. It is averaged over eight simulated months, and ± is the standard deviation between them. **New months** is the same score on 20 months drawn at random when the table was built, so a detector tuned to the public eight gives itself away.

On the site you can see a whole month through each detector's eyes, with every transfer as a dot.

**`Thicket` is the one to beat.** It is a hundred boosted trees, the standard tool for this job, so the bar is honest. The best neurons here are about 20 points behind.

### A good bank guard isn't always a good owl

This is what gets out of the 50,000 when a thief sees only what a player sees (the third feather, over 150 fields), and when a thief may test every move first (the best of six fields):

| Against | Scripted thief, middle field | Thief who can test every move |
|---|--:|--:|
| Flock | 17,000 | up to 36,900 |
| Spike | 20,000 | up to 46,100 |
| Thicket | 20,000 | up to 46,800 |
| Scorecard | 35,000 | nearly all |
| Rulebook | 39,000 | nearly all |

`Thicket` is far ahead at the bank, yet in the game it is no harder to rob than `Spike`. It learned from about a thousand scripted thefts, and players don't follow a script. The game is a different world, though: four birds, two days and nobody to report the theft. So this doesn't show that neurons are better at catching real thieves, and the gaps move when the detectors are retrained. It does show how far a score on simulated fraud can be from what a person will do, which is why the [donated games](#donate-a-game) matter.

### Do the spiking neurons help?

Their memory does. The spikes don't, at least not here.

`Flock` is a small network of leaky integrate-and-fire neurons. Charge builds up with each transfer, leaks away, travels with the money, and resets when a neuron fires. I trained three versions the same way, six times each. One is `Flock`. One keeps the same leaking charge but never fires. One has no memory at all and judges each transfer alone. These are their scores on 40 months nobody trained on:

| Version of Flock | Mean of six runs | Lowest and highest run |
|---|--:|--:|
| Leaking memory, no spikes | **69.2** | 68.3 to 70.6 |
| Spiking | **68.5** | 67.5 to 69.5 |
| No memory | **61.4** | 59.6 to 63.0 |

Memory is worth about 8 points and won in all 40 months. Firing and resetting added nothing: the version without spikes was 0.7 points ahead, which is about the size of the noise between runs. An earlier version of this page said the neurons help. That test had left out the version with memory and no spikes, so it couldn't tell the two apart.

On the same 40 months, `Thicket` scored 87.5, `Spike` 62.3 and `Scorecard` 54.7. Part of the gap to the trees is what each one gets to see: `Thicket` counts and sums a whole week of transfers, and `Flock` doesn't. Those counts are powerful: a single flowchart of four questions about them scores 69.8, as much as all of `Flock`. A detector where the timing of spikes earns its keep is an open problem, and a good first entry. `python tools/neurons.py` repeats the test.

## What the detectors face

Each month has 160 customers and about 33 fraud campaigns. The tactic changes every week, in a new order every month, so a detector tuned to last week's fraud struggles with this week's:

| Tactic | What happens |
|---|---|
| Smash | Empty an account in a few big transfers |
| Drip | Many small payments, each close to normal |
| Relay | Pass the money through other accounts first |
| Mimic | Build a history with the payee, then copy normal habits |

Honest customers are awkward too. They pay rent just after payday, buy sofas, shop at 3 am and hire plumbers nobody else has ever paid. Thieves buy gift cards at busy shops and use mules with a normal-looking past. The truth about a transfer arrives one to three days late, through an optional `learn()` method, and a stolen account is only reported once money is missing.

This benchmark has had holes, and they are worth knowing about if you build one. Five lines that asked "has anyone else ever paid this account?" once scored 92. Later, one tactic turned out to pay on the exact hour, and the relay tactic gave itself away three times over: by the number of decimals in an account's usual amount, by gaps of exactly 20 hours, and by helper accounts that nobody had seen before. Then the calendar: the tactics always came in the same order and nine days of every month had almost no fraud, so knowing the date was worth up to 16 points. All of these are closed, and the tests check for them. If you find another, please open an issue.

## Donate a game

Fraud datasets are usually scripted. This one is meant to hold tactics people came up with. When a game ends, **Donate this game** opens an issue with your moves filled in. A maintainer checks it by replaying it, then adds the moves to [`data/games.jsonl`](data/). The issue is public and shows your GitHub name; the dataset holds only the moves.

The dataset starts empty. The first games in it could be yours.

## Good to know

- **It's a simulation.** A high score here doesn't mean a detector would work on real payments.
- **The leaderboard months are public**, so it's possible to overfit to them. Please train on other seeds, as [`tools/train.py`](tools/train.py) does. The new months column is there to catch it.
- **It teaches no real laundering.** There are no real limits, institutions or payment systems in it.

## Under the hood

The game rules exist in JavaScript for the browser and in Python for the arena. The tests play 300 random games in both and compare every balance, signal and score. The site has no build step, framework or tracking: the field is drawn on a canvas by [`docs/scene.js`](docs/scene.js). Detectors without a JavaScript version run in the browser through [Pyodide](https://pyodide.org).

The third feather is the best haul of 84 scripted thieves who see only what you see, and the others are 30% and 65% of it. `python tools/balance.py` looks for the best plan a thief could find by testing every move first, then replays it on other fields. A copied plan rarely gets far, and no single habit I searched for won the third feather on more than about one field in six.

```bash
pip install pytest && python -m pytest     # tests (the browser comparison also needs Node.js)
python -m http.server -d docs              # run the site locally
python tools/balance.py                    # how much a player can get out
python tools/train.py                      # train the neurons and the scorecard again
python tools/neurons.py                    # test what the neurons add (about 20 minutes)
pip install scikit-learn && python tools/grow.py    # grow the trees again
node tools/art.js                          # redraw the pictures above (see the top of the file)
```

Made by [Daniel Babs](https://github.com/pelumibabs), who researches spiking neural networks for fraud detection. Code is MIT. Donated games are CC0. The fonts are Climate Crisis and Familjen Grotesk, both under the SIL Open Font License.
