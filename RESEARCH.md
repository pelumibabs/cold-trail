# What Cold Trail has shown so far

Everything here is about simulated fraud and small models. The scores are explained in the [README](README.md#beat-the-leaderboard).

## Do the spiking neurons help?

Their memory does, when nothing else remembers for them. The spikes themselves cost points.

`Murmur` is a small spiking network. Its neurons add up what they see, leak at their own speed and fire, and a listener adds up the spikes and decides. 99% of the spikes happen in transfers that go through, so they carry news long before anything is blocked. I trained three versions the same way, straight on the leaderboard's score, six times each from different starts. These are their scores on 40 months nobody trained on, first with everything `Murmur` sees, then with only the transfer itself:

| Version of the network | Sees everything | Sees only the transfer |
|---|--:|--:|
| Leaking memory, smooth signal | **86.8** (85.1 to 88.2) | **80.1** (78.8 to 80.6) |
| Leaking memory, spikes | **84.6** (83.2 to 85.8) | **69.8** (66.6 to 72.0) |
| No memory, smooth signal | **84.1** (83.5 to 84.6) | **41.0** (40.8 to 41.2) |

In brackets are the lowest and highest of the six runs.

- **Memory:** some of the usual inputs already count the past, like "transfers in the last 6 hours", so there is little left to remember. Take those away and memory is worth 39 points with a smooth signal and 29 with spikes.
- **Spikes:** a whole spike says less than a smooth signal, and it shows: about 2 points when the network sees everything and 10 when it doesn't. What spikes can offer is cheap computing, on chips built for them, and this test doesn't measure that.

On the same 40 months `Thicket` scored 87.1. `Murmur` is the best of six spiking runs, picked on months kept for choosing, and on four later sets of 30 to 40 new months it came between 1.0 and 2.4 points behind `Thicket`. Earlier versions of the README first said that spiking helps, then that spikes add nothing. Both came from weak tests: the first had no version with memory and no spikes, and in the second a neuron could only fire at the moment of a block, so its spikes had almost nothing to say. This is a result about one small network, one way of training it, three learning rates and one simulated bank. `python tools/neurons.py` repeats it.

## A good bank guard isn't always a good owl

This is what gets out of the 50,000 when a thief sees only what a player sees (the third feather, over 150 fields), and when a thief may test every move first (the best of six fields):

| Against | Scripted thief, middle field | Thief who can test every move |
|---|--:|--:|
| Flock | 17,000 | up to 36,900 |
| Spike | 20,000 | up to 46,100 |
| Thicket | 20,000 | up to 46,800 |
| Scorecard | 35,000 | nearly all |
| Rulebook | 39,000 | nearly all |

`Thicket` is far ahead at the bank, yet in the game it is no harder to rob than `Spike`. It learned from about a thousand scripted thefts, and players don't follow a script. The game is a different world, though: four birds, two days and nobody to report the theft. So this doesn't show that neurons are better at catching real thieves, and the gaps move when the detectors are retrained. It does show how far a score on simulated fraud can be from what a person will do, which is why the [posted games](README.md#post-a-game) matter.

## When fraud is rare

About 1 transfer in 20 is fraud on the leaderboard. In months with an eighth of the campaigns it is about 1 in 140, and the 50% line is then in the wrong place. This is `Thicket` on 60 such months, with the line moved and nothing trained again:

| Blocks at | Blocks that were right | Money saved | Honest transfers blocked |
|--:|--:|--:|--:|
| 50% | 22% | 87% | 25 in 10,000 |
| 70% | 48% | 68% | 7 in 10,000 |
| 80% | 65% | 57% | 3 in 10,000 |
| 90% | 88% | 26% | less than 1 in 10,000 |

So a high score here says little until you know how common fraud is and what a wrong block costs.

## Holes we found and closed

They are worth knowing about if you build a benchmark of your own. Five lines that asked "has anyone else ever paid this account?" once scored 92. Later, one tactic turned out to pay on the exact hour, and the relay tactic gave itself away three times over: by the number of decimals in an account's usual amount, by gaps of exactly 20 hours, and by helper accounts that nobody had seen before. Then the calendar: the tactics always came in the same order and nine days of every month had almost no fraud, so knowing the date was worth up to 16 points. All of these are closed, and the tests check for them.

The scoring itself has been rigged twice, both times by me, looking for holes. A disguised detector read the simulator's own variables and scored 100. After that was closed, another replaced Python's random number generator the moment its file was loaded, which turned every new month into one it already knew. It scored 99.9, passed every test, and could have changed its rivals' scores too. So a detector's file is now never loaded next to the simulator. It runs in a process of its own, one for each month, gets one transfer at a time and never sees the seed.

The players' board had a hole as well: a game file could name the stash in a way that slipped past the rules and claim all 50,000. The page now refuses it.

I wouldn't bet that the list is complete. If you find another, please [open an issue](https://github.com/pelumibabs/cold-trail/issues).
