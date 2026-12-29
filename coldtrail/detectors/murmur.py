import math

from coldtrail import Detector
from coldtrail.ledger import SIGNALS
from coldtrail.neurons import MURMUR


class Murmur(Detector):
    """Twenty-four spiking neurons on every account, and a listener that decides.

    A neuron adds up what it sees, leaks at its own speed and fires long before anything is blocked.
    Its spikes reach the account's listener, and some travel to the payee with the money. The
    listener adds the spikes up, leaks too, and blocks when it has heard enough.
    """

    name = "Murmur"
    author = "pelumibabs"

    def __init__(self):
        self.net = MURMUR
        self.state = {}  # account -> (hour, charge of each neuron, charge of the listener)
        self.crowd = {}  # payee -> everyone who has paid it
        self.reported = {}  # account -> hour of the last fraud report
        self.spikes = 0

    def look(self, tx):
        """What every neuron is shown, in a fixed order."""
        s, others = tx["signals"], len(self.crowd.get(tx["payee"], set()) - {tx["sender"]})
        fear = lambda a: math.exp(-(tx["hour"] - self.reported[a]) / 300) if a in self.reported else 0.0
        return [*(s[k] for k in SIGNALS), s["stranger"] / (1 + others), fear(tx["payee"]), fear(tx["sender"]),
                math.log1p(tx["amount"] / tx["usual"]) / 3]

    def recall(self, account, hour):
        """The charges of an account's neurons and listener, after leaking until this hour."""
        n = self.net
        then, charge, heard = self.state.get(account, (hour, [0.0] * len(n["bias"]), 0.0))
        return [v * math.exp(-(hour - then) / t) for v, t in zip(charge, n["tau"])], heard * math.exp(-(hour - then) / n["ear"])

    def fire(self, charge):
        """Which neurons spike, and what is left in them."""
        spikes = [1.0 if v >= 1 else 0.0 for v in charge]
        return spikes, [v - z for v, z in zip(charge, spikes)]

    def score(self, tx):
        n, now, x = self.net, tx["hour"], self.look(tx)
        charge, heard = self.recall(tx["sender"], now)
        charge = [v + b + sum(w * a for w, a in zip(row, x)) for v, b, row in zip(charge, n["bias"], n["w"])]
        spikes, charge = self.fire(charge)
        self.spikes += sum(spikes)
        heard += sum(z * w for z, w in zip(spikes, n["out"]))
        self.state[tx["sender"]] = now, charge, heard
        far, theirs = self.recall(tx["payee"], now)
        self.state[tx["payee"]] = now, [v + z * c for v, z, c in zip(far, spikes, n["carry"])], theirs
        p = 1 / (1 + math.exp(-max(-30.0, min(30.0, heard + n["start"]))))
        if p < 0.5:
            self.crowd.setdefault(tx["payee"], set()).add(tx["sender"])
        return p

    def learn(self, tx, is_fraud):
        if is_fraud:
            self.reported[tx["payee"]] = self.reported[tx["sender"]] = tx["hour"]
