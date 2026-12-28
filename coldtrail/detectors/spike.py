import math

from coldtrail import Detector
from coldtrail.weights import SPIKE


class Spike(Detector):
    """A leaky integrate-and-fire neuron on every account.

    Each transfer charges the sender's neuron. Charge leaks away with time, and part of it
    travels with the money to the next account. A neuron that reaches 1 fires and blocks.
    """

    name = "Spike"
    author = "pelumibabs"

    def __init__(self):
        self.charge = {}  # account -> (charge, hour)

    def level(self, account, hour):
        v, then = self.charge.get(account, (0.0, hour))
        return v * math.exp(-(hour - then) / SPIKE["tau"])

    def score(self, tx):
        now = tx["hour"]
        drive = SPIKE["bias"] + sum(w * tx["signals"][k] for k, w in SPIKE["w"].items())
        v = self.level(tx["sender"], now) + max(drive, 0.0)
        if v >= 1:
            self.charge[tx["sender"]] = (0.0, now)
        else:
            self.charge[tx["sender"]] = (v, now)
            self.charge[tx["payee"]] = (self.level(tx["payee"], now) + SPIKE["carry"] * v, now)
        return min(v / 2, 1.0)
