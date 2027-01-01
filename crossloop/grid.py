"""Crossword grids by randomised backtracking. No AI here: every crossing is checked exactly."""
import random
from collections import defaultdict
from dataclasses import dataclass

from .config import SIZE, WORDS


@dataclass(frozen=True)
class Placement:
    word: str
    row: int
    col: int
    down: bool

    def cells(self):
        return [(self.row + i * self.down, self.col + i * (not self.down)) for i in range(len(self.word))]


def crossings(cells: dict, p: Placement) -> int:
    """How many placed letters `p` crosses, or -1 if it does not fit cleanly."""
    return _fit(cells, p.word, p.row, p.col, p.down)


def _fit(cells, word, r, c, down) -> int:
    dr, dc, size = int(down), int(not down), len(word)
    if r < 0 or c < 0 or r + dr * (size - 1) >= SIZE or c + dc * (size - 1) >= SIZE:
        return -1
    if (r - dr, c - dc) in cells or (r + dr * size, c + dc * size) in cells:
        return -1
    count = 0
    for letter in word:
        there = cells.get((r, c))
        if there is None:
            if (r + dc, c + dr) in cells or (r - dc, c - dr) in cells:
                return -1  # would touch a parallel word and spell something unintended
        elif there == letter:
            count += 1
        else:
            return -1
        r, c = r + dr, c + dc
    return count if count < size else -1


def _options(placed, cells, word):
    found = []
    for p in placed:
        down = not p.down
        for j, letter in enumerate(p.word):
            i = word.find(letter)
            while i >= 0:
                r, c = (p.row - i, p.col + j) if down else (p.row + j, p.col - i)
                if (n := _fit(cells, word, r, c, down)) > 0:
                    found.append((n, Placement(word, r, c, down)))
                i = word.find(letter, i + 1)
    return found


def build(words: list, rng: random.Random, conflicts=lambda word, placed: False, budget: int = 10):
    """Place WORDS connected words, undoing the last one when stuck. Returns None if the budget runs out."""
    first = rng.choice([w for w in words if len(w) >= 5] or words)
    down = rng.random() < 0.5
    line, start = rng.randrange(SIZE), rng.randint(0, SIZE - len(first))
    opening = Placement(first, *((start, line) if down else (line, start)), down)
    steps = 0

    def extend(placed, cells):
        nonlocal steps
        if len(placed) == WORDS:
            return placed
        used = [p.word for p in placed]
        pool = [w for w in words if w not in used and not conflicts(w, used)]
        rng.shuffle(pool)
        tried = 0
        for word in pool:
            options = _options(placed, cells, word)
            if not options:
                continue
            steps += 1
            if steps > budget:
                return None
            _, spot = max(options, key=lambda o: (o[0], rng.random()))
            found = extend(placed + [spot], {**cells, **dict(zip(spot.cells(), spot.word))})
            if found:
                return found
            tried += 1
            if tried == 3:
                return None
        return None

    return extend([opening], dict(zip(opening.cells(), opening.word)))


def rows(placed) -> list:
    cells = {cell: letter for p in placed for letter, cell in zip(p.word, p.cells())}
    return ["".join(cells.get((r, c), "#") for c in range(SIZE)) for r in range(SIZE)]


def number(placed) -> dict:
    """Standard numbering: scan left to right, top to bottom. Returns {id: placement}."""
    starts = defaultdict(list)
    for p in placed:
        starts[p.row, p.col].append(p)
    return {f"{n}{'D' if p.down else 'A'}": p
            for n, cell in enumerate(sorted(starts), 1) for p in sorted(starts[cell], key=lambda p: p.down)}


def crossing_map(numbered: dict) -> dict:
    """{id: {letter position: (other id, other position)}}"""
    where = defaultdict(list)
    for key, p in numbered.items():
        for i, cell in enumerate(p.cells()):
            where[cell].append((key, i))
    result = {key: {} for key in numbered}
    for users in where.values():
        if len(users) == 2:
            (a, i), (b, j) = users
            result[a][i], result[b][j] = (b, j), (a, i)
    return result
