from coldtrail import Detector


class Rulebook(Detector):
    """Fixed rules, the way fraud checks used to work. Stays blind to anything it has no rule for."""

    name = "Rulebook"
    author = "pelumibabs"

    def score(self, tx):
        s = tx["signals"]
        if s["size"] >= 0.75:
            return 0.9
        if s["rush"] >= 0.75:
            return 0.8
        if s["drain"] > 0.9 and s["stranger"] == 1:
            return 0.8
        if s["size"] >= 0.4 and s["newborn"] > 0.5:
            return 0.7
        return 0.4 * max(s["size"], s["rush"], s["drain"])
