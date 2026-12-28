import math

from coldtrail import Detector
from coldtrail.weights import SCORECARD


class Scorecard(Detector):
    """Logistic regression. Judges each transfer on its own and forgets it immediately."""

    name = "Scorecard"
    author = "pelumibabs"

    def score(self, tx):
        z = SCORECARD["bias"] + sum(w * tx["signals"][k] for k, w in SCORECARD["w"].items())
        return 1 / (1 + math.exp(-z))
