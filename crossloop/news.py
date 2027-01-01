"""One day's edition: a balanced set of Guardian articles, split by topic."""
import json
import re
import urllib.parse
import urllib.request
from dataclasses import asdict, dataclass

from .config import CACHE, TOPICS, secret

API = "https://content.guardianapis.com/search"
SECTIONS = {
    "sports": ["football", "sport"],
    "entertainment": ["film", "music", "tv-and-radio", "culture", "stage", "games", "books", "artanddesign"],
    "current_affairs": ["politics", "business", "technology", "world", "uk-news", "us-news", "australia-news"],
}
PER_TOPIC = 8
MAX_CHARS = 5000
# A crossword should be fun, so stories about violence and tragedy are left out.
GRIM = re.compile(
    r"\b(kill\w*|murder\w*|dead|deaths?|die[sd]?|dying|rap(e|ed|ist)|sexual\w*|assault\w*|abus\w+|stabb\w*|shoot\w*|"
    r"shot dead|suicide|massacre|bomb\w*|terror\w*|victims?|obituary|funeral|crash\w*|war crimes?|drink-spiking)\b", re.I)


@dataclass(frozen=True)
class Article:
    id: int
    topic: str
    title: str
    body: str
    url: str
    date: str


def _clean_title(title: str) -> str:
    return re.sub(r"\s+", " ", title.split(" | ")[0]).strip()


def select(results: list, date: str) -> list:
    """Pick up to PER_TOPIC articles per topic, taking turns between sections for variety."""
    picked = []
    for topic in TOPICS:
        queues = []
        for section in SECTIONS[topic]:
            queues.append([
                r for r in results
                if r["sectionId"] == section and r["type"] == "article"
                and r["webPublicationDate"][:10] == date
                and len(r.get("fields", {}).get("bodyText", "")) > 1200
                and not GRIM.search(r["webTitle"])
                and len(GRIM.findall(r["fields"]["bodyText"][:MAX_CHARS])) <= 2
            ])
        chosen = []
        while any(queues) and len(chosen) < PER_TOPIC:
            for queue in queues:
                if queue and len(chosen) < PER_TOPIC:
                    chosen.append(queue.pop(0))
        picked += [(topic, r) for r in chosen]
    return [
        Article(i, topic, _clean_title(r["webTitle"]), r["fields"]["bodyText"][:MAX_CHARS], r["webUrl"], date)
        for i, (topic, r) in enumerate(picked, 1)
    ]


def load_day(date: str) -> list:
    """Return the day's edition. Cached locally; article text is never committed."""
    path = CACHE / "news" / f"{date}.json"
    if path.exists():
        return [Article(**a) for a in json.loads(path.read_text(encoding="utf-8"))]
    query = urllib.parse.urlencode({
        "from-date": date, "to-date": date, "page-size": 200, "order-by": "relevance", "show-fields": "bodyText"})
    request = urllib.request.Request(f"{API}?{query}", headers={"api-key": secret("GUARDIAN_API_KEY")})
    with urllib.request.urlopen(request, timeout=60) as response:
        results = json.load(response)["response"]["results"]
    articles = select(results, date)
    for topic in TOPICS:
        if sum(a.topic == topic for a in articles) < 4:
            raise RuntimeError(f"{date}: not enough {topic} articles")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps([asdict(a) for a in articles], ensure_ascii=False), encoding="utf-8")
    return articles
