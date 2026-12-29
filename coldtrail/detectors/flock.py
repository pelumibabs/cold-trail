import math

from coldtrail import Detector
from coldtrail.weights import FLOCK


class Flock(Detector):
    """Spiking neurons with a longer memory, and suspicion that travels with the money.

    Like Spike, every account has a leaky neuron that transfers charge up. Three things are added:
    a payee that many people pay calms the sender's neuron, an account named in a fraud report
    stays under suspicion for weeks, and a neuron that fires can jolt the payee. The leaking
    memory is what helps. A version that never fires does just as well: see tools/neurons.py.
    """

    name = "Flock"
    author = "pelumibabs"

    def __init__(self):
        self.charge = {}  # account -> (charge, hour)
        self.crowd = {}  # payee -> everyone who has paid it
        self.reported = {}  # account -> hour of the last fraud report

    def level(self, account, hour):
        v, then = self.charge.get(account, (0.0, hour))
        return v * math.exp(-(hour - then) / FLOCK["tau"])

    def fear(self, account, hour):
        then = self.reported.get(account)
        return 0.0 if then is None else FLOCK["fear"] * math.exp(-max(0.0, hour - then) / FLOCK["memory"])

    def score(self, tx):
        now, sender, payee, s = tx["hour"], tx["sender"], tx["payee"], tx["signals"]
        others = len(self.crowd.get(payee, set()) - {sender})
        drive = FLOCK["bias"] + sum(w * s[k] for k, w in FLOCK["w"].items())
        drive += FLOCK["lonely"] * s["stranger"] / (1 + others) + self.fear(payee, now)
        v = self.level(sender, now) + max(drive, 0.0)
        if v >= 1:
            self.charge[sender] = (0.0, now)
            self.charge[payee] = (self.level(payee, now) + FLOCK["jolt"], now)
        else:
            self.charge[sender] = (v, now)
            self.charge[payee] = (self.level(payee, now) + FLOCK["carry"] * v, now)
            self.crowd.setdefault(payee, set()).add(sender)
        return min(v / 2, 1.0)

    def learn(self, tx, is_fraud):
        if is_fraud:
            self.reported[tx["payee"]] = tx["hour"]
