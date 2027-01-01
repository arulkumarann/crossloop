"""What the agents report while they work, so people can watch. Reporting never changes what they do.

`emit(kind, **data)` is passed down through the code. Each event is something that really just happened.
"""


def quiet(kind: str, **data):
    """The default: nobody is watching."""


class Recorder:
    """Keeps every event in order."""

    def __init__(self):
        self.events = []

    def __call__(self, kind: str, **data):
        self.events.append({"kind": kind, **data})
