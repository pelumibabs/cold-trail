import math

from coldtrail import Detector
from coldtrail.ledger import SIGNALS
from coldtrail.trees import THICKET

NEVER = 999.0


class Thicket(Detector):
    """Boosted trees: a hundred small flowcharts that vote. The standard tool for this job, and the one to beat.

    It counts and sums what each account sent over the last day, three days and week, remembers who
    has paid whom and who has been reported, and hands all of it to the trees. No neurons.
    """

    name = "Thicket"
    author = "pelumibabs"

    def __init__(self):
        self.sent = {}  # sender -> [(hour, payee, amount as a multiple of the usual)]
        self.crowd = {}  # payee -> everyone who has paid it
        self.reported = {}  # account -> hour of the last fraud report

    def look(self, tx):
        """Everything the trees see, in a fixed order."""
        now, sender, payee, s = tx["hour"], tx["sender"], tx["payee"], tx["signals"]
        week = [x for x in self.sent.get(sender, ()) if now - x[0] < 168]
        since = lambda account: min(200.0, now - self.reported[account]) if account in self.reported else NEVER
        return [
            *(s[k] for k in SIGNALS),
            min(len(self.crowd.get(payee, set()) - {sender}), 10),
            since(payee),
            since(sender),
            sum(1 for h, _, _ in week if now - h < 24),
            sum(m for h, _, m in week if now - h < 24),
            sum(m for h, _, m in week if now - h < 72),
            len(week),
            sum(1 for _, p, _ in week if p == payee),
            sum(m for _, p, m in week if p == payee),
            tx["amount"] / tx["usual"],
            tx["age_days"],
        ]

    def remember(self, tx):
        old = [x for x in self.sent.get(tx["sender"], ()) if tx["hour"] - x[0] < 168]
        self.sent[tx["sender"]] = [*old, (tx["hour"], tx["payee"], tx["amount"] / tx["usual"])]
        self.crowd.setdefault(tx["payee"], set()).add(tx["sender"])

    def score(self, tx):
        x, vote = self.look(tx), THICKET["start"]
        for tree in THICKET["trees"]:
            while isinstance(tree, list):  # [which number, limit, branch if at or below, branch if above]
                tree = tree[2] if x[tree[0]] <= tree[1] else tree[3]
            vote += tree
        p = 1 / (1 + math.exp(-max(-30.0, min(30.0, vote))))
        if p < 0.5:
            self.remember(tx)
        return p

    def learn(self, tx, is_fraud):
        if is_fraud:
            self.reported[tx["payee"]] = self.reported[tx["sender"]] = tx["hour"]
