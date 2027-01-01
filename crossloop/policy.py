"""What the creator has learned: a small model of who solves what, plus clue-writing rules.

The model is a Bayesian logistic regression. It starts knowing nothing (every weight is zero, so
every word looks equally solvable to everyone) and is refitted on the play results after each round.
"""
import json
import math
from dataclasses import dataclass, field

from .config import PERSONAS, TARGET, TOPICS

START = 0.6          # a naive 65% chance that anyone solves anything
DECAY = 0.85         # older rounds count a little less, because the clue rules keep changing
# How far each kind of weight may move from zero. Chosen on simulated players, never on real runs.
SPREAD = {"fan": 1.4, "topic": 1.8, "body": 1.8, "body_topic": 1.8, "level": 1.8, "cross": 0.8}
FIRST_RULES = ["Keep clues short and lively."]


@dataclass
class Policy:
    rules: list = field(default_factory=lambda: list(FIRST_RULES))
    weights: dict = field(default_factory=dict)
    seen: list = field(default_factory=list)  # every (persona, word features, solved) so far
    rounds: int = 0

    def dump(self) -> str:
        return json.dumps(self.__dict__, indent=2)

    @classmethod
    def parse(cls, text: str) -> "Policy":
        return cls(**json.loads(text))


def features(persona: str, word: dict) -> dict:
    """`word` needs topic, depth ("headline" or "body"), level (1-3) and crossings."""
    body = word["depth"] == "body"
    found = {f"fan|{persona}": 1.0, f"topic|{persona}|{word['topic']}": 1.0,
             "level|": word["level"] - 2.0, "cross|": (word["crossings"] - 2) / 2}
    if body:
        found["body|"] = 1.0
        found[f"body_topic|{persona}|{word['topic']}"] = 1.0
    return found


def chance(weights: dict, persona: str, word: dict) -> float:
    z = START + sum(weights.get(k, 0.0) * v for k, v in features(persona, word).items())
    return 1 / (1 + math.exp(-max(-30, min(30, z))))


def fit(seen: list, latest: int, steps: int = 400, rate: float = 0.08) -> dict:
    """Most likely weights given the plays so far and a prior that pulls each weight to zero."""
    rows = [(features(o["persona"], o), float(o["solved"]), DECAY ** (latest - o["round"])) for o in seen]
    weights = {k: 0.0 for row in rows for k in row[0]}
    for _ in range(steps):
        slope = {k: -w / SPREAD[k.split("|")[0]] ** 2 for k, w in weights.items()}
        for x, solved, trust in rows:
            z = START + sum(weights[k] * v for k, v in x.items())
            miss = trust * (solved - 1 / (1 + math.exp(-max(-30, min(30, z)))))
            for k, v in x.items():
                slope[k] += miss * v
        for k in weights:
            weights[k] += rate * slope[k]
    return {k: round(w, 4) for k, w in sorted(weights.items())}


def on_target(chances: list) -> float:
    """Probability that the number of solved words lands on 5 or 6."""
    spread = [1.0]
    for p in chances:
        spread = [(spread[i] * (1 - p) if i < len(spread) else 0) + (spread[i - 1] * p if i else 0)
                  for i in range(len(spread) + 1)]
    return sum(spread[TARGET[0]:TARGET[1] + 1])


def score(weights: dict, words: list) -> float:
    """How likely this set of words is to put all three personas on target at once."""
    total = 1.0
    for persona in PERSONAS:
        total *= on_target([chance(weights, persona, w) for w in words])
    return total


def forecast(weights: dict, words: list) -> dict:
    return {p: round(sum(chance(weights, p, w) for w in words), 1) for p in PERSONAS}


def beliefs(weights: dict) -> dict:
    """Readable view of the model: chance of solving a typical word of each kind."""
    return {f"{p} / {t} / {d}": round(chance(weights, p, {"topic": t, "depth": d, "level": 2, "crossings": 2}), 2)
            for p in PERSONAS for t in TOPICS for d in ("headline", "body")}


def level_effect(weights: dict) -> list:
    """Chance at clue levels 1, 2 and 3 for a word that is otherwise average."""
    return [round(1 / (1 + math.exp(-(START + weights.get("level|", 0.0) * step))), 2) for step in (-1, 0, 1)]
