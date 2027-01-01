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
SPREAD = {"fan": 1.4, "topic": 1.8, "body": 1.8, "body_topic": 1.8, "level": 1.8, "cross": 0.8,
          "name": 1.8, "body_name": 1.8}
CURIOSITY = 0.3      # how much the creator values trying kinds of word it knows little about; fades each round
FIRST_RULES = ["Keep clues short and lively."]
FIRST_GUIDES = {
    "1": "direct: a plain definition plus the main fact of the story",
    "2": "balanced: the news fact with a light hint at the meaning",
    "3": "tricky: an oblique angle, wordplay or a smaller detail, but still fair",
}


@dataclass
class Policy:
    rules: list = field(default_factory=lambda: list(FIRST_RULES))
    guides: dict = field(default_factory=lambda: dict(FIRST_GUIDES))  # what each difficulty level means
    weights: dict = field(default_factory=dict)
    seen: list = field(default_factory=list)  # every (persona, word features, solved) so far
    rounds: int = 0

    def dump(self) -> str:
        return json.dumps(self.__dict__, indent=2)

    @classmethod
    def parse(cls, text: str) -> "Policy":
        return cls(**json.loads(text))


def features(persona: str, word: dict) -> dict:
    """`word` needs topic, depth ("headline" or "body"), name (True/False), level (1-3) and crossings."""
    body = word["depth"] == "body"
    found = {f"fan|{persona}": 1.0, f"topic|{persona}|{word['topic']}": 1.0,
             "level|": word["level"] - 2.0, "cross|": (word["crossings"] - 2) / 2}
    if word.get("name"):
        found["name|"] = 1.0
        if body:
            found["body_name|"] = 1.0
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


def curiosity(seen: list, words: list) -> float:
    """From 0 to 1: how much this puzzle would teach. Kinds of word rarely tried before are worth more."""
    def value(kinds, tried, most):
        gain = sum(math.log((1 + tried.count(k) + kinds.count(k)) / (1 + tried.count(k))) for k in set(kinds))
        return gain / most
    first = next(iter(PERSONAS))
    past = [o for o in seen if o["persona"] == first]  # one row per word
    kind = lambda w: (w["depth"], bool(w.get("name")))
    level = lambda w: w["level"]
    return (value([kind(w) for w in words], [kind(w) for w in past], 4 * math.log(3))
            + value([level(w) for w in words], [level(w) for w in past], 3 * math.log(11 / 3))) / 2


KINDS = {"headline word": ("headline", False), "ordinary word from inside the article": ("body", False),
         "name from inside the article": ("body", True)}


def beliefs(weights: dict) -> dict:
    """Readable view of the model: chance of solving a typical word of each kind."""
    return {f"{p} / {t} / {kind}": round(chance(weights, p, {
        "topic": t, "depth": depth, "name": name, "level": 2, "crossings": 2}), 2)
        for p in PERSONAS for t in TOPICS for kind, (depth, name) in KINDS.items()}


def shifts(before: dict, after: dict, top: int = 5) -> list:
    """The biggest changes of mind about who can solve what."""
    old, new = beliefs(before), beliefs(after)
    return [{**dict(zip(("persona", "topic", "kind"), key.split(" / "))), "before": old[key], "after": new[key]}
            for key in sorted(new, key=lambda k: -abs(new[k] - old[k]))[:top]]


def level_effect(weights: dict) -> list:
    """Chance at clue levels 1, 2 and 3 for a word that is otherwise average."""
    return [round(1 / (1 + math.exp(-(START + weights.get("level|", 0.0) * step))), 2) for step in (-1, 0, 1)]
