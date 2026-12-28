import math

from coldtrail import Detector
from coldtrail.weights import SCORECARD


class Apprentice(Detector):
    """Scorecard that keeps learning as the truth about each transfer comes in."""

    name = "Apprentice"
    author = "pelumibabs"
    rate = 0.002
    fraud_weight = 6

    def __init__(self):
        self.w = dict(SCORECARD["w"])
        self.bias = SCORECARD["bias"]

    def score(self, tx):
        z = self.bias + sum(w * tx["signals"][k] for k, w in self.w.items())
        return 1 / (1 + math.exp(-max(-30, min(30, z))))

    def learn(self, tx, is_fraud):
        step = self.rate * (is_fraud - self.score(tx)) * (self.fraud_weight if is_fraud else 1)
        self.bias += step
        for k in self.w:
            self.w[k] += step * tx["signals"][k]
