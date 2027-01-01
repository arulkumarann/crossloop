import random

from crossloop import policy as pol
from crossloop.config import PERSONAS, TOPICS
from crossloop.creator import arrange, clue_problem, is_name
from test_grid import WORDS


MANY = WORDS + (
    "GARDEN ORCHARD TICKET PLANET ENGINE SILVER BRIDGE CASTLE WINTER SUMMER FOREST ISLAND ROCKET TEMPLE VIOLIN GUITAR "
    "CAMERA POCKET LADDER MIRROR PENCIL BASKET BUTTER CARPET DRAGON FABRIC GOSSIP HARBOUR INSECT JACKET KITCHEN LEMON "
    "MAGNET NEEDLE OYSTER PARADE QUARREL RIBBON SADDLE TUNNEL UMPIRE VELVET WALLET YELLOW ZEBRA ANCHOR BEACON CANDLE "
    "DESERT").split()


def TRUTH(who, w):
    """Stand-in for real players: names from inside an article are hard unless you read it."""
    if w["depth"] == "headline":
        return 0.95
    if PERSONAS[who]["topic"] == w["topic"]:
        return 0.85
    return 0.2 if w["name"] else 0.7


def simulated_plays(rounds, rng):
    return [{"round": r, "persona": who, "solved": rng.random() < TRUTH(who, w), **w}
            for r in range(1, rounds + 1) for _ in range(8)
            for w in [{"topic": rng.choice(TOPICS), "depth": rng.choice(["headline", "body"]),
                       "name": rng.random() < 0.5, "level": rng.randint(1, 3), "crossings": 2}] for who in PERSONAS]


def test_untrained_model_has_no_opinions():
    assert len(set(pol.beliefs({}).values())) == 1


def test_model_discovers_who_reads_what_from_plays_alone():
    learned = [pol.beliefs(pol.fit(simulated_plays(5, random.Random(s)), 5)) for s in range(6)]
    mean = {k: sum(b[k] for b in learned) / len(learned) for k in learned[0]}
    name = "name from inside the article"
    for who, info in PERSONAS.items():
        other = next(t for t in TOPICS if t != info["topic"])
        assert mean[f"{who} / {info['topic']} / {name}"] > mean[f"{who} / {other} / {name}"] + 0.2
        assert mean[f"{who} / {other} / headline word"] > mean[f"{who} / {other} / {name}"] + 0.3


def test_on_target_matches_simple_cases():
    assert pol.on_target([1] * 5 + [0] * 3) == 1
    assert pol.on_target([1] * 8) == 0
    assert abs(pol.on_target([0.5] * 8) - (56 + 28) / 256) < 1e-9


def test_learned_model_picks_better_words_than_untrained():
    """Checked against the simulated truth, which the creator never sees."""
    rng = random.Random(5)
    # Like a real day: plenty of candidates, most of them easy.
    pool = [{"answer": w, "article": i % 24, "topic": TOPICS[i % 3], "name": rng.random() < 0.4,
             "depth": "headline" if rng.random() < 0.6 else "body"} for i, w in enumerate(MANY)]
    seen = simulated_plays(5, random.Random(2))
    trained = pol.Policy(weights=pol.fit(seen, 5), seen=seen, rounds=5)

    def truth(words):
        total = 1
        for who in PERSONAS:
            total *= pol.on_target([TRUTH(who, w) for w in words])
        return total
    naive = [truth(arrange(pool, pol.Policy(), f"n{s}", 150)[1]) for s in range(12)]
    learned = [truth(arrange(pool, trained, f"l{s}", 150)[1]) for s in range(12)]
    assert sum(learned) > 1.5 * sum(naive)


def test_policy_survives_saving():
    p = pol.Policy(["a"], weights={"level|": 0.5}, rounds=1)
    assert pol.Policy.parse(p.dump()) == p


def test_clue_rules():
    assert clue_problem("WICKET", "It fell on the last ball to seal a win") == ""
    assert clue_problem("WICKET", "The wicket that sealed the win")
    assert clue_problem("SINGER", "Someone singing on a sold-out tour")
    assert clue_problem("ACTOR", "Star")
    assert clue_problem("TARIFF", "Import tax in the article today")
    assert clue_problem("SLATER", "Absent from this text, yet his record is matched")
    assert clue_problem("GARCIA", "Fighter scheduled to meet Te3ficg Best in Las Vegas")
    assert clue_problem("TITLE", "She won her 4th in a row, worth \u00a320m") == ""
    assert clue_problem("GOALPOSTS", "Moving boundaries mentioned in the piece's title")
    assert clue_problem("UNARMED", "Woman fatally shot dead by an officer carried no weapon")


def test_names_are_told_apart_from_ordinary_words():
    text = "Arsenal won again. Goals came late, and Havertz scored. The manager praised Arsenal and his goals."
    assert is_name("HAVERTZ", text) and is_name("ARSENAL", text)
    assert not is_name("GOALS", text) and not is_name("MANAGER", text)


def test_curiosity_prefers_kinds_not_tried_before():
    words = lambda depth, level: [{"depth": depth, "name": False, "level": level}] * 8
    seen = [{"persona": "sports_fan", **w} for w in words("headline", 3)]
    assert pol.curiosity(seen, words("body", 1)) > pol.curiosity(seen, words("headline", 3))
