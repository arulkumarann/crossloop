from crossloop.news import select


def item(section, title="A cheerful story", kind="article", date="2026-12-26", size=2000):
    return {"sectionId": section, "type": kind, "webTitle": title, "webPublicationDate": date + "T10:00:00Z",
            "webUrl": "https://example.com/x", "fields": {"bodyText": "x" * size}}


def test_select_keeps_only_suitable_articles_from_the_day():
    results = [item("football"), item("sport", kind="liveblog"), item("film", "Star dies at 90"),
               item("music", date="2026-12-25"), item("business", size=100), item("politics")]
    assert [a.topic for a in select(results, "2026-12-26")] == ["sports", "current_affairs"]


def test_select_balances_topics_and_mixes_sections():
    results = [item("football") for _ in range(20)] + [item("sport", "Darts final") for _ in range(20)]
    picked = select(results, "2026-12-26")
    assert len(picked) == 8 and sum(a.title == "Darts final" for a in picked) == 4


def test_headline_drops_author_suffix():
    assert select([item("sport", "Root returns | Ali Martin")], "2026-12-26")[0].title == "Root returns"
