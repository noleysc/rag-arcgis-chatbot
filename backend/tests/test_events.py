"""Unit tests for community events normalize / chat intent (no live network)."""
from __future__ import annotations

import json
import sys
from datetime import date, timedelta
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from events_path import is_events_question  # noqa: E402
from events_sources.normalize import (  # noqa: E402
    dedupe_events,
    is_local_enough,
    make_event,
    map_category,
    sanitize_category,
)


def test_map_category_village_and_keywords():
    assert map_category(title="Council Meeting", source_slugs=["village-of-estero-event"]) == "government"
    # Government slug wins over title keywords that would otherwise say "music"
    assert (
        map_category(
            title="Council workshop on live music venues",
            source_slugs=["village-of-estero-event"],
        )
        == "government"
    )
    assert map_category(title="Jazz Concert at the Park", source_slugs=["community"]) == "music"
    assert map_category(title="Weekend Flea Market", source_slugs=["other-event"]) == "market"
    assert map_category(title="Lee County Fairgrounds Carnival", source_slugs=[]) == "fair"
    assert map_category(title="FGCU Soccer vs USF", source_slugs=["sports"]) == "sports"
    assert map_category(title="Mystery meetup", source_slugs=["totally-unknown-slug"]) == "community"


def test_geo_filter_keeps_local_drops_far():
    assert is_local_enough("Home game", "Fort Myers, Fla., FGCU Soccer Complex")
    assert is_local_enough("Market", "Coconut Point, Estero")
    assert not is_local_enough("Away game", "Orlando, Fla.")
    assert not is_local_enough(
        "FGCU Women's Soccer at LSU",
        "Baton Rouge, La.",
    )
    assert not is_local_enough(
        "FGCU Volleyball vs Someone",
        "Atlanta, Ga.",
    )
    assert is_local_enough(
        "FGCU Women's Soccer vs FIU",
        "Fort Myers, Fla., FGCU Soccer Complex",
    )


def test_sanitize_category_clamps_unknown():
    assert sanitize_category("sports") == "sports"
    assert sanitize_category("village") == "government"
    assert sanitize_category("engage-estero") == "community"
    assert sanitize_category("nope") == "other"
    assert sanitize_category(None) == "other"
    ev = make_event(
        id="x",
        title="T",
        start="2026-09-01T10:00:00",
        end="2026-09-01T11:00:00",
        all_day=False,
        venue=None,
        url="",
        category="weird",
        source="manual",
    )
    assert ev["category"] == "other"


def test_lee_county_html_parser_extracts_lakes_park():
    from events_sources.lee_county import _parse_calendar_html

    html = """
    <span class="calendar_eventtime">8:00 AM</span>
    <a class="eventLink" title="Lakes Park Bird Patrol Walk"
       onclick="gotoEvent('/parks/events/event','%7B64d50b61-9b75-485a-b40d-10ff8595e178%7D%3B876.0.2099-09-05T12%3A00%3A00Z',true)"
       class="calendar_eventlink">Lakes Park Bird Patrol Walk</a>
    """
    events = _parse_calendar_html(html)
    assert len(events) == 1
    assert events[0]["title"] == "Lakes Park Bird Patrol Walk"
    assert events[0]["source"] == "lee_county"
    assert events[0]["start"].startswith("2099-09-05")
    assert "Lakes Park" in (events[0].get("venue") or "")


def test_visitfortmyers_detail_and_rss_parsers():
    from events_sources.visitfortmyers import _parse_detail, _parse_rss_items

    rss = """<?xml version="1.0"?>
    <rss version="2.0"><channel>
      <item><title>Makers Monday</title>
        <link>https://www.visitfortmyers.com/event/makers-monday/8270</link></item>
    </channel></rss>"""
    items = _parse_rss_items(rss)
    assert items[0]["title"] == "Makers Monday"

    html = """
    <p class="address"><span class="address-line1">13211 McGregor Blvd</span>
    <span class="locality">Fort Myers</span></p>
    <var class="atc_date_start">2099-06-25 19:30:00</var>
    <var class="atc_date_end">2099-06-25 21:00:00</var>
    """
    parsed = _parse_detail(html)
    assert parsed["start"] == "2099-06-25T19:30:00"
    assert "Fort Myers" in (parsed["venue"] or "")


def test_hertz_listing_parser_assigns_year_wrap():
    from datetime import date

    from events_sources.hertz import _parse_listing_html

    html = """
    <div class="event-bucket grid-item"><div class="eb-img"></div>
    <div class="eb-content"><h3>Brad Paisley</h3>
    <div class="eb-info">Sep 17 <span>|</span> 7:30pm</div>
    <div class="eb-links">
      <a href="https://hertzarena.com/events/brad-paisley/" class="eb-d-link">Details</a>
    </div></div></div>
    <div class="event-bucket grid-item"><div class="eb-img"></div>
    <div class="eb-content"><h3>WWE Road to Survivor Series: WarGames</h3>
    <div class="eb-info">Nov 12 <span>|</span> 7:30pm</div>
    <div class="eb-links">
      <a href="https://hertzarena.com/events/wwe/" class="eb-d-link">Details</a>
    </div></div></div>
    <div class="event-bucket grid-item"><div class="eb-img"></div>
    <div class="eb-content"><h3>Barry Manilow</h3>
    <div class="eb-info">Jan 16 <span>|</span> 7:00pm</div>
    <div class="eb-links">
      <a href="https://hertzarena.com/events/barry-manilow/" class="eb-d-link">Details</a>
    </div></div></div>
    """
    events = _parse_listing_html(html, today=date(2026, 9, 9))
    by_title = {e["title"]: e for e in events}
    assert by_title["Brad Paisley"]["start"] == "2026-09-17T19:30:00"
    assert by_title["WWE Road to Survivor Series: WarGames"]["start"] == "2026-11-12T19:30:00"
    assert by_title["Barry Manilow"]["start"] == "2027-01-16T19:00:00"
    assert by_title["Brad Paisley"]["venue"] == "Hertz Arena, Estero"
    assert by_title["Brad Paisley"]["source"] == "venue"
    assert by_title["Brad Paisley"]["url"].endswith("/events/brad-paisley/")
    assert by_title["WWE Road to Survivor Series: WarGames"]["category"] == "sports"

def test_dedupe_by_title_date_venue():
    a = make_event(
        id="1",
        title="Farmers Market",
        start="2026-09-06T08:00:00",
        end="2026-09-06T13:00:00",
        all_day=False,
        venue="Estero",
        url="",
        category="market",
        source="manual",
    )
    b = make_event(
        id="2",
        title="Farmers Market",
        start="2026-09-06T08:00:00",
        end="2026-09-06T13:00:00",
        all_day=False,
        venue="Estero",
        url="https://example.com",
        category="market",
        source="esterotoday",
    )
    c = make_event(
        id="3",
        title="Farmers Market",
        start="2026-09-13T08:00:00",
        end="2026-09-13T13:00:00",
        all_day=False,
        venue="Estero",
        url="",
        category="market",
        source="manual",
    )
    out = dedupe_events([a, b, c])
    assert len(out) == 2
    assert out[0]["id"] == "1"


def _tribe_event(event_id: int, title: str, slugs: list[str]) -> dict:
    """A raw EsteroToday (The Events Calendar) API event."""
    return {
        "id": event_id,
        "title": title,
        "start_date": "2026-12-20 10:00:00",
        "end_date": "2026-12-20 12:00:00",
        "all_day": False,
        "url": f"https://esterotoday.com/event/{event_id}/",
        "venue": {"venue": "Estero Community Park"},
        "categories": [{"slug": s} for s in slugs],
    }


def test_engage_estero_tag_sets_sponsored_and_keeps_category():
    from events_sources.esterotoday import _simplify

    engage = _simplify(_tribe_event(1, "Neighborhood Coffee Chat", ["engage-estero-event"]))
    assert engage["sponsored"] is True
    assert engage["category"] == "community"  # the chip is unchanged

    # The flag rides alongside whatever category the title or other tags pick.
    market = _simplify(_tribe_event(2, "Holiday Farmers Market", ["engage-estero-event", "community"]))
    assert market["sponsored"] is True
    assert market["category"] == "market"
    village = _simplify(_tribe_event(3, "Town Hall", ["engage-estero-event", "village-of-estero-event"]))
    assert village["sponsored"] is True
    assert village["category"] == "government"

    plain = _simplify(_tribe_event(4, "Art Walk", ["arts-community-event"]))
    assert plain["sponsored"] is False
    assert plain["category"] == "community"


def test_make_event_is_not_sponsored_by_default():
    ev = make_event(
        id="x", title="Game Night", start="2026-12-20T18:00:00", end="", all_day=False,
        venue=None, url="", category="community", source="manual",
    )
    assert ev["sponsored"] is False


def test_dedupe_keeps_sponsored_when_duplicate_merged():
    common = dict(
        title="Coffee with Engage Estero", start="2026-12-20T09:00:00", end="2026-12-20T10:00:00",
        all_day=False, venue="Estero", url="", category="community",
    )
    manual = make_event(id="manual-1", source="manual", **common)
    tagged = make_event(id="et-9", source="esterotoday", sponsored=True, **common)

    # The first source still wins, but it inherits the duplicate's flag.
    out = dedupe_events([manual, tagged])
    assert [ev["id"] for ev in out] == ["manual-1"]
    assert out[0]["sponsored"] is True

    # And a sponsored winner is never un-flagged by a plain duplicate.
    out = dedupe_events([tagged, make_event(id="manual-2", source="manual", **common)])
    assert [ev["id"] for ev in out] == ["et-9"]
    assert out[0]["sponsored"] is True


@pytest.mark.parametrize(
    "question,expected",
    [
        ("What's happening this weekend?", True),
        ("Any concerts near Estero?", True),
        ("upcoming flea markets", True),
        ("FGCU sports events this week", True),
        ("things to do this weekend", True),
        ("live music near Estero", True),
        # Planning/zoning language must NOT take the events shortcut
        ("What was approved on Corkscrew?", False),
        ("what is happening on Corkscrew Road", False),
        ("What's happening with the Wawa rezoning?", False),
        ("upcoming events for the zoning board hearing", False),
        ("DOS2024-E001", False),
        ("How many records were approved in 2023?", False),
        # Topic questions that merely open with "what is happening" are RAG, not the calendar.
        ("What is happening to I-75", False),
        ("What is happening with the interstate expansion", False),
        ("What's happening in Estero?", True),
        ("what's happening at the park this weekend", True),
    ],
)
def test_is_events_question(question, expected):
    assert is_events_question(question) is expected


def test_is_events_question_vetoed_by_dataset_keyword_hit():
    """PLANNING_SIGNAL_RE only catches street-suffix/zoning jargon — a bare
    named project ("What is happening at Wawa") has neither, so without a
    dataset check it would wrongly take the generic events shortcut."""
    import pandas as pd

    df = pd.DataFrame(
        [{"ProjectName": "Wawa Convenience Food & Beverage Store", "ApplicationID": "DOS2022-E016"}]
    )
    assert is_events_question("What is happening at Wawa", df) is False
    # A real events question with no dataset hit still takes the shortcut.
    assert is_events_question("What's happening this weekend?", df) is True


def test_answer_upcoming_events_formats_bullets(monkeypatch):
    from events_path import answer_upcoming_events

    today = __import__("datetime").date.today()
    start = f"{today.isoformat()}T18:00:00"
    monkeypatch.setattr(
        "events_path.list_upcoming_events",
        lambda: [
            {
                "id": "et-1",
                "title": "Estero Farmers Market",
                "start": start,
                "end": start,
                "allDay": False,
                "venue": "Coconut Point",
                "url": "https://esterotoday.com/events/example",
                "category": "market",
                "source": "esterotoday",
            }
        ],
    )
    # Use a 21-day window query (not weekend-only) so the test is weekday-safe.
    result = answer_upcoming_events("upcoming flea markets")
    assert result.route == "events"
    assert result.meta.get("llm_skipped") is True
    assert "Farmers Market" in result.summary
    assert result.summary.strip().startswith("- ")


def test_answer_upcoming_events_empty_window(monkeypatch):
    from events_path import answer_upcoming_events

    monkeypatch.setattr("events_path.list_upcoming_events", lambda: [])
    result = answer_upcoming_events("any concerts this weekend?")
    assert result.route == "events"
    assert result.meta.get("events_count") == 0
    assert "don't have upcoming" in result.summary.lower()


def test_ics_util_parses_utc_and_all_day():
    from events_sources.ics_util import clean_ics_text, iter_vevents, parse_ics_dt

    iso, all_day = parse_ics_dt("20260915")
    assert iso.startswith("2026-09-15T00:00:00")
    assert all_day is True

    iso_z, all_day_z = parse_ics_dt("20260915T163000Z")
    assert all_day_z is False
    assert iso_z.startswith("2026-09-15T")

    body = (
        "BEGIN:VCALENDAR\n"
        "BEGIN:VEVENT\n"
        "SUMMARY:FGCU Soccer\\, Home\n"
        "DTSTART:20260920T190000Z\n"
        "LOCATION:Fort Myers\\, Fla.\n"
        "END:VEVENT\n"
        "END:VCALENDAR\n"
    )
    blocks = list(iter_vevents(body))
    assert len(blocks) == 1
    assert "FGCU Soccer" in clean_ics_text("FGCU Soccer\\, Home")


def test_visitfortmyers_keeps_multi_day_still_running(monkeypatch):
    from events_sources import visitfortmyers as vfm

    today = __import__("datetime").date.today()
    started = (today.replace(day=1) if today.day > 1 else today).isoformat()
    # End a week from today so the listing is still active.
    end = (today.toordinal() + 7)
    end_s = __import__("datetime").date.fromordinal(end).isoformat()

    rss = """<?xml version="1.0"?>
    <rss version="2.0"><channel>
      <item><title>Running Show</title>
        <link>https://www.visitfortmyers.com/event/running-show/9999</link></item>
      <item><title>Expired Show</title>
        <link>https://www.visitfortmyers.com/event/expired-show/8888</link></item>
    </channel></rss>"""

    details = {
        "https://www.visitfortmyers.com/event/running-show/9999": f"""
            <p class="address"><span class="address-line1">100 Main St</span>
            <span class="locality">Fort Myers</span></p>
            <var class="atc_date_start">{started} 19:30:00</var>
            <var class="atc_date_end">{end_s} 21:00:00</var>
        """,
        "https://www.visitfortmyers.com/event/expired-show/8888": """
            <p class="address"><span class="address-line1">100 Main St</span>
            <span class="locality">Fort Myers</span></p>
            <var class="atc_date_start">2020-01-01 19:30:00</var>
            <var class="atc_date_end">2020-01-02 21:00:00</var>
        """,
    }

    class _Resp:
        def __init__(self, text: str, status: int = 200):
            self.text = text
            self.status_code = status

        def raise_for_status(self):
            if self.status_code >= 400:
                raise RuntimeError("http error")

    def _get(url, **_kwargs):
        if "rss" in url:
            return _Resp(rss)
        for key, html in details.items():
            if key in url or url.rstrip("/") == key.rstrip("/"):
                return _Resp(html)
        return _Resp("", 404)

    monkeypatch.setattr(vfm.requests, "get", _get)
    events = vfm.fetch_visitfortmyers_events(limit=5)
    titles = {e["title"] for e in events}
    assert "Running Show" in titles
    assert "Expired Show" not in titles
    assert events[0]["source"] == "lee_county"


def test_manual_events_load_from_public_json(tmp_path, monkeypatch):
    """Unit-test manual loader with dates relative to today (not the live seed file)."""
    import json
    from datetime import date, timedelta

    from events_sources import manual

    today = date.today()
    past = (today - timedelta(days=7)).isoformat()
    upcoming = (today + timedelta(days=7)).isoformat()
    seed = {
        "events": [
            {
                "id": f"coconut-point-farmers-market-{past}",
                "title": "Coconut Point Farmers Market",
                "start": f"{past}T09:00:00",
                "end": f"{past}T13:00:00",
                "allDay": False,
                "venue": "Coconut Point Mall",
                "url": "https://example.com/market",
                "category": "market",
                "location": "estero",
            },
            {
                "id": f"coconut-point-farmers-market-{upcoming}",
                "title": "Coconut Point Farmers Market",
                "start": f"{upcoming}T09:00:00",
                "end": f"{upcoming}T13:00:00",
                "allDay": False,
                "venue": "Coconut Point Mall",
                "url": "https://example.com/market",
                "category": "market",
                "location": "estero",
            },
        ]
    }
    path = tmp_path / "community-events.json"
    path.write_text(json.dumps(seed), encoding="utf-8")
    monkeypatch.setattr(manual, "_CANDIDATES", [path])

    events = manual.fetch_manual_events()
    assert len(events) == 1, "past seed events must be filtered out"
    assert all(e["source"] == "manual" for e in events)
    assert any("Farmers Market" in e["title"] for e in events)
    assert all(e["start"][:10] >= today.isoformat() for e in events)
    assert events[0]["start"][:10] == upcoming


def test_manual_candidates_include_docker_and_dev_paths():
    """VPS image serves Vite dist at /app/frontend; local uses frontend-react/public."""
    from events_sources import manual

    endings = [p.as_posix().replace("\\", "/") for p in manual._CANDIDATES]
    assert any(p.endswith("frontend/community-events.json") for p in endings)
    assert any(p.endswith("frontend-react/public/community-events.json") for p in endings)
    assert any(p.endswith("data/ops/community-events.json") for p in endings)


def test_manual_events_load_from_docker_dist_layout(tmp_path, monkeypatch):
    """Simulate the production container layout: seed under <repo>/frontend/."""
    from events_sources import manual

    today = date.today()
    upcoming = (today + timedelta(days=3)).isoformat()
    dist_dir = tmp_path / "frontend"
    dist_dir.mkdir()
    seed_path = dist_dir / "community-events.json"
    seed_path.write_text(
        json.dumps(
            {
                "events": [
                    {
                        "id": f"coconut-point-farmers-market-{upcoming}",
                        "title": "Coconut Point Farmers Market",
                        "start": f"{upcoming}T09:00:00",
                        "end": f"{upcoming}T13:00:00",
                        "allDay": False,
                        "venue": "Coconut Point Mall",
                        "url": "https://example.com/market",
                        "category": "market",
                        "location": "estero",
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(
        manual,
        "_CANDIDATES",
        [
            tmp_path / "frontend" / "community-events.json",
            tmp_path / "frontend-react" / "public" / "community-events.json",
            tmp_path / "backend" / "data" / "ops" / "community-events.json",
        ],
    )
    events = manual.fetch_manual_events()
    assert len(events) == 1
    assert events[0]["category"] == "market"
    assert "Farmers Market" in events[0]["title"]


def test_esterotoday_get_retries_without_verify_on_ssl_error(monkeypatch):
    """Incomplete esterotoday.com chain must not wipe the whole EsteroToday source."""
    from requests.exceptions import SSLError

    from events_sources import esterotoday

    calls: list[bool | None] = []

    class _Resp:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {
                "events": [
                    {
                        "id": 1,
                        "title": "Council Meeting",
                        "start_date": "2026-11-18 08:00:00",
                        "end_date": "2026-11-18 12:00:00",
                        "all_day": False,
                        "url": "https://esterotoday.com/event/council/",
                        "venue": {"venue": "Village Hall"},
                        "categories": [{"slug": "village-of-estero-event"}],
                    }
                ]
            }

    def fake_get(url, params=None, headers=None, timeout=None, verify=True):
        calls.append(verify)
        if verify is True:
            raise SSLError("unable to get local issuer certificate")
        return _Resp()

    monkeypatch.setattr(esterotoday.requests, "get", fake_get)
    monkeypatch.setattr(
        esterotoday,
        "load_event_config",
        lambda: {"esterotoday_per_page": 10, "esterotoday_fetch_mode": "all"},
    )

    class _FreezeDate(date):
        @classmethod
        def today(cls):
            return date(2026, 11, 2)

    monkeypatch.setattr(esterotoday, "date", _FreezeDate)

    events = esterotoday.fetch_esterotoday_events()
    assert calls == [True, False]
    assert len(events) == 1
    assert events[0]["category"] == "government"
    assert "Council" in events[0]["title"]


def test_aggregate_merges_lee_and_vfm(monkeypatch):
    from events_sources import aggregate

    def _one(source: str, title: str, start: str):
        return [
            make_event(
                id=f"{source}-1",
                title=title,
                start=start,
                end=start,
                all_day=False,
                venue="Estero",
                url="",
                category="community",
                source=source,
            )
        ]

    monkeypatch.setattr(aggregate, "fetch_esterotoday_events", lambda: [])
    monkeypatch.setattr(aggregate, "fetch_fgcu_events", lambda: [])
    monkeypatch.setattr(aggregate, "fetch_hertz_events", lambda: [])
    monkeypatch.setattr(
        aggregate,
        "fetch_lee_county_events",
        lambda: _one("lee_county", "Lakes Park Walk", "2099-01-10T08:00:00"),
    )
    monkeypatch.setattr(
        aggregate,
        "fetch_visitfortmyers_events",
        lambda: _one("lee_county", "Fort Myers Show", "2099-01-11T19:00:00"),
    )
    monkeypatch.setattr(aggregate, "fetch_manual_events", lambda: [])

    merged = aggregate.collect_upcoming_events()
    assert len(merged) == 2
    assert {e["title"] for e in merged} == {"Lakes Park Walk", "Fort Myers Show"}


@pytest.mark.parametrize(
    "question",
    [
        "upcoming events this week",
        "events this week",
        "any events today?",
        "events tonight",
        "events tomorrow",
        "events next week",
        "events this month",
        "events next month",
        "events in October",
        "events on Saturday",
        "events this Friday",
        "events next weekend",
        "are there any events this weekend",
        "what events are happening this weekend",
        "Show me events for the next two weeks",
        "events on October 12",
        "events this year",
        "things to do tomorrow",
        "FGCU sports events this week",
        "events in the next 30 days",
    ],
)
def test_events_with_time_period_always_show_events(question):
    """Regression: 'upcoming events this week' fell through to RAG because the
    named-record veto matched 'upcoming'/'events'/'week' inside old meeting
    summaries. Event and time words must never count as a named record."""
    import pandas as pd

    df = pd.DataFrame(
        [{"ProjectName": "Weekly events update", "Summary": "upcoming events this week were discussed"}]
    )
    assert is_events_question(question, df) is True


@pytest.mark.parametrize(
    "question",
    [
        "events ordinance this week",
        "what does the agenda say for the events center",
        "upcoming events for the zoning board hearing",
        "Tell me about recently approved developments",
    ],
)
def test_events_word_with_record_vocabulary_is_not_calendar(question):
    assert is_events_question(question) is False


def test_events_window_understands_time_periods(monkeypatch):
    from datetime import date

    import events_path

    class FrozenDate(date):
        @classmethod
        def today(cls):
            return cls(2026, 9, 24)  # a Thursday

    monkeypatch.setattr(events_path, "date", FrozenDate)
    w = events_path._window_for_question
    d = date
    assert w("events today") == (d(2026, 9, 24), d(2026, 9, 24))
    assert w("events tomorrow") == (d(2026, 9, 25), d(2026, 9, 25))
    assert w("events this weekend") == (d(2026, 9, 26), d(2026, 9, 27))
    assert w("events next weekend") == (d(2026, 10, 3), d(2026, 10, 4))
    assert w("events next week") == (d(2026, 9, 28), d(2026, 10, 4))
    assert w("events this month") == (d(2026, 9, 24), d(2026, 9, 30))
    assert w("events next month") == (d(2026, 10, 1), d(2026, 10, 31))
    assert w("events in October") == (d(2026, 10, 1), d(2026, 10, 31))
    assert w("events in February") == (d(2027, 2, 1), d(2027, 2, 28))
    assert w("events on October 12") == (d(2026, 10, 12), d(2026, 10, 12))
    assert w("events on Saturday") == (d(2026, 9, 26), d(2026, 9, 26))
    assert w("events for the next two weeks") == (d(2026, 9, 24), d(2026, 10, 8))
    assert w("events in the next 30 days") == (d(2026, 9, 24), d(2026, 10, 24))
    assert w("events this year") == (d(2026, 9, 24), d(2026, 12, 31))
