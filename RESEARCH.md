# What Cold Trail has shown so far

Everything here is about simulated fraud and small models, and most of it is about one simulated bank. The [second section](#does-any-of-it-carry-over) tests it on payments made up by other people. The scores are explained in the [README](README.md#beat-the-leaderboard).

## Do the spiking neurons help?

At this bank their memory does, when nothing else remembers for them. The spikes themselves cost points.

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

## Does any of it carry over?

Mostly not, and that is worth knowing. The [Fraud Detection Handbook](https://github.com/Fraud-Detection-Handbook/fraud-detection-handbook) by Le Borgne, Siblini, Lebichot and Bontempi (2022) comes with 1.75 million simulated card payments from 5,000 customers. 0.84% of them are fraud: very large payments, hacked shops, and stolen cards that suddenly spend five times as much. Nobody made them with Cold Trail in mind.

The measure is average precision, from 0 to 1. Guessing gets less than 0.01. A fraud becomes known a week later, and the test weeks run from August 8 to September 30.

**Untouched, the detectors are almost blind.** I gave them the signals worked out from these payments. Balances and account ages aren't in the data, so those signals stayed calm.

| Detector, as it is on the leaderboard | Average precision |
|---|--:|
| Apprentice | **0.29** |
| Rulebook | 0.03 |
| Flock | 0.03 |
| Scorecard | 0.02 |
| Spike | 0.01 |
| Thicket | 0.01 |
| Murmur | 0.01 |

The one that copes is `Apprentice`, second to last at Cold Trail's bank. It is the only one that keeps learning as the truth comes in. A high score on one bank says very little about the next one, and going on learning was worth more than everything the others had learned.

**Taught again on the spring payments, the trees still win and the memory doesn't help.** The networks are the three from the first section, six runs each:

| | Sees everything | Sees only the payment |
|---|--:|--:|
| Boosted trees, `Thicket`'s recipe | **0.63** | 0.24 |
| No memory, smooth signal | **0.61** (0.60 to 0.62) | **0.25** (0.25 to 0.25) |
| Leaking memory, smooth signal | 0.57 (0.56 to 0.58) | 0.22 (0.21 to 0.23) |
| Leaking memory, spikes | 0.57 (0.56 to 0.58) | 0.20 (0.18 to 0.20) |

- **Trees come first here too.** That is the one result that holds in both places.
- **Memory:** at Cold Trail's bank it was worth 29 points or more to a network that saw only the transfer. Here it costs a little. The past isn't useless: tell the trees what a customer usually spends and they go from 0.24 to about 0.3. These small networks had the means to remember that and didn't learn to.
- **Spikes** cost nothing I could measure when the network sees everything, and about 0.02 when it doesn't.

As a check on the setup, in the Handbook's own test week the trees reach 0.62. The book reports 0.61 for logistic regression, 0.64 for XGBoost and 0.66 for a random forest, trained on one week with different inputs, so it isn't the same race. `python tools/outside.py` repeats all of this in about an hour and a half.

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

The scoring itself has been rigged four times, and its lock picked once more, each time by me, looking for holes. A disguised detector read the simulator's own variables and scored 100. After that was closed, another replaced Python's random number generator the moment its file was loaded, which turned every new month into one it already knew. It scored 99.9, passed every test, and could have changed its rivals' scores too. So a detector's file is now never loaded next to the simulator. It runs in a process of its own, one for each month, gets one transfer at a time and never sees the seed.

It could still have worked the seed out. New months were numbered below a billion, and Python's dice always fall the same way for the same number. The exact age of a few accounts was enough to tell when a guess was right, so a patient detector could have tried every number, replayed the month in its head and known every answer. I found the seed in all three months I tried, starting from a narrowed range; the full search would take about an hour and a half on one processor core. The months now use dice made from a hash, with 128-bit seeds. The tables above this section are from before that change, which left the bank itself as it was.

The fourth went around the wall. A test reads every detector's code for forbidden names, but `functools.update_wrapper` takes the names of attributes as text, and that was enough to reach Python's internals, open the memory of the process next door and find the simulator in it. The test now knows that trick and its relatives, and I locked the detector's own process with Python's audit hooks.

That lock was weaker than I wrote here. It lives inside the process it guards, so code that gets past the test can take it apart: overwrite the hook, start a second Python interpreter that never had it, or use one of the modules that open files without telling anyone. Six ways worked. Now the Linux kernel holds the lock. Before a detector's first line runs, its process gives up every request except computing, memory and the two pipes it talks through, and nothing in the process can take that back. All six ways fail, and so does asking the kernel directly. Pull requests are checked on Linux. A Mac or Windows computer has only Python's lock, and the arena says so when it starts.

The players' board had a hole as well: a game file could name the stash in a way that slipped past the rules and claim all 50,000. The page now refuses it, along with copies of someone else's game that change the amounts a little or pad it with moves that do nothing.

I wouldn't bet that the list is complete. If you find another, please [open an issue](https://github.com/pelumibabs/cold-trail/issues).

## What this can't tell you

- **Nothing here has met real payments.** Cold Trail's bank, its customers and its thieves are made up by one person, who also wrote the detectors. The payments from the Handbook are somebody else's, but they are simulated too.
- **The networks are tiny.** A result about 24 neurons says little about a large network, or about spiking hardware, where the cost of computing is the point.
- **The thieves don't adapt.** At the bank they follow a script whatever the detector does. Only the game has thieves who learn.

## Where this comes from

- Simulated payments are used because banks rarely share real ones. [PaySim](https://www.msc-les.org/proceedings/emss/2016/EMSS2016_249.pdf) (Lopez-Rojas, Elmir and Axelsson, 2016) is the best-known example, built from the logs of a mobile money service. Cold Trail's bank isn't based on it, or on any real data.
- `Murmur` is trained with a surrogate gradient, which stands in for the slope a spike doesn't have. [Neftci, Mostafa and Zenke (2019)](https://arxiv.org/abs/1901.09948) explain the method.
- That boosted trees come out on top fits what others have found on tables of numbers: [Grinsztajn, Oyallon and Varoquaux (2022)](https://arxiv.org/abs/2207.08815).
