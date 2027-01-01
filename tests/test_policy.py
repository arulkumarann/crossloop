import random

from crossloop import policy as pol
from crossloop.config import PERSONAS, TOPICS
from crossloop.creator import arrange, clue_problem

TRUTH = lambda who, w: 0.95 if w["depth"] == "headline" else 0.8 if PERSONAS[who]["topic"] == w["topic"] else 0.15


def simulated_plays(rounds, rng):
    return [{"round": r, "persona": who, "solved": rng.random() < TRUTH(who, w), **w}
            for r in range(1, rounds + 1) for _ in range(8)
            for w in [{"topic": rng.choice(TOPICS), "depth": rng.choice(["headline", "body"]),
                       "level": rng.randint(1, 3), "crossings": 2}] for who in PERSONAS]


def test_untrained_model_has_no_opinions():
    assert len(set(pol.beliefs({}).values())) == 1


def test_model_discovers_who_reads_what_from_plays_alone():
    learned = [pol.beliefs(pol.fit(simulated_plays(5, random.Random(s)), 5)) for s in range(6)]
    mean = {k: sum(b[k] for b in learned) / len(learned) for k in learned[0]}
    for who, info in PERSONAS.items():
        other = next(t for t in TOPICS if t != info["topic"])
        assert mean[f"{who} / {info['topic']} / body"] > mean[f"{who} / {other} / body"] + 0.2
        assert mean[f"{who} / {other} / headline"] > mean[f"{who} / {other} / body"] + 0.2


def test_on_target_matches_simple_cases():
    assert pol.on_target([1] * 5 + [0] * 3) == 1
    assert pol.on_target([1] * 8) == 0
    assert abs(pol.on_target([0.5] * 8) - (56 + 28) / 256) < 1e-9


def test_learned_model_picks_better_words_than_untrained():
    """Checked against the simulated truth, which the creator never sees."""
    from test_grid import WORDS
    rng = random.Random(5)
    pool = [{"answer": w, "article": i, "topic": TOPICS[i % 3], "depth": rng.choice(["headline", "body"])}
            for i, w in enumerate(WORDS)]
    weights = pol.fit(simulated_plays(5, random.Random(2)), 5)

    def truth(words):
        total = 1
        for who in PERSONAS:
            total *= pol.on_target([TRUTH(who, w) for w in words])
        return total
    naive = [truth(arrange(pool, {}, f"n{s}", 300)[1]) for s in range(3)]
    learned = [truth(arrange(pool, weights, f"l{s}", 300)[1]) for s in range(3)]
    assert sum(learned) > 1.5 * sum(naive)


def test_policy_survives_saving():
    p = pol.Policy(["a"], {"level|": 0.5}, [{"round": 1}], 1)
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
