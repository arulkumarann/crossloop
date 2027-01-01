import random

import pytest

from check_puzzle import check
from crossloop import grid
from crossloop.grid import Placement

WORDS = ("TRAILER WICKET ALBUM BUDGET MEDAL MERGER ACTOR SINGER STRIKER TARIFF MUSICAL DEBATE KEEPER GALLERY "
         "MINISTER CONCERT INNINGS MARKET THEATRE PENALTY SENATE COMEDY CAPTAIN ROBOT STADIUM BALLET").split()


def as_puzzle(placed):
    """Wrap a grid in the brief's format, so dubdub's own checker judges the layout."""
    date = "2026-12-30"
    words = [{"id": k, "direction": "down" if p.down else "across", "row": p.row + 1, "col": p.col + 1,
              "answer": p.word, "clue": "?", "topic": "sports",
              "source": {"title": "t", "url": "http://x", "published_date": date}}
             for k, p in grid.number(placed).items()]
    plays = [{"persona": who, "gave_up": True, "words_solved": 0,
              "attempts": [{"word": words[i]["id"], "guess": ""} for i in range(limit)]}
             for who, limit in (("sports_fan", 3), ("entertainment_fan", 4), ("current_affairs_fan", 6))]
    return {"puzzle_id": "t", "news_date": date, "grid": grid.rows(placed), "words": words, "plays": plays}


def test_every_generated_grid_passes_the_official_checker():
    built = [g for seed in range(600) if (g := grid.build(WORDS, random.Random(seed)))]
    assert len(built) >= 20
    for g in built:
        assert check(as_puzzle(g)) == []


def test_same_seed_gives_same_grid():
    assert grid.build(WORDS, random.Random(3)) == grid.build(WORDS, random.Random(3))


def test_conflicting_words_are_never_placed_together():
    clash = lambda word, placed: any(w[0] == word[0] for w in placed)
    for seed in range(60):
        g = grid.build(WORDS, random.Random(seed), clash)
        assert g is None or len({p.word[0] for p in g}) == 8


@pytest.mark.parametrize("spot,expected", [
    (Placement("BUDGET", 2, 2, True), 1),    # crosses ALBUM at B
    (Placement("BUDGET", 2, 1, True), -1),   # wrong letter at the crossing
    (Placement("MEDAL", 3, 0, False), -1),   # runs alongside ALBUM
    (Placement("SINGER", 2, 5, False), -1),  # joins the end of ALBUM
    (Placement("MINISTER", 2, 4, True), -1), # leaves the grid
])
def test_placement_rules(spot, expected):
    album = Placement("ALBUM", 2, 0, False)
    assert grid.crossings(dict(zip(album.cells(), album.word)), spot) == expected


def test_crossing_map_is_symmetric():
    numbered = grid.number(next(g for s in range(50) if (g := grid.build(WORDS, random.Random(s)))))
    links = grid.crossing_map(numbered)
    for a, row in links.items():
        for i, (b, j) in row.items():
            assert links[b][j] == (a, i) and numbered[a].word[i] == numbered[b].word[j]
