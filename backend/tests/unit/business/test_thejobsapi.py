from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, Mock, call

import httpx
import pytest

from automation import free_scout
from discovery.sources import thejobsapi

ENDPOINT = "https://api.thejobsapi.com/v1/demo/jobs"


def listing(**changes):
    return {
        "id": 42,
        "status": "active",
        "title": "Software Engineer",
        "organization": "Example Labs",
        "description_text": (
            "We are hiring a full-time software engineer to build Python APIs, maintain "
            "PostgreSQL databases and write integration tests. Apply now with your resume. "
            "Salary $110,000 per year. Remote within Texas."
        ),
        "posted_at": datetime.now(timezone.utc).isoformat(),
        "locations": [{"label": "Austin, TX"}],
        "remote": True,
        "url": "https://example.org/jobs/42",
        "apply_url": "https://example.org/jobs/42/apply",
        **changes,
    }


@pytest.fixture
def scout(monkeypatch):
    fetch = AsyncMock()
    save = Mock()
    monkeypatch.setattr(thejobsapi, "json_get", fetch)
    monkeypatch.setattr(free_scout, "rank_lead_by_feedback", lambda lead: lead)
    monkeypatch.setattr(free_scout, "url_exists", lambda _: False)
    monkeypatch.setattr(free_scout, "save_lead", save)
    return fetch, save


def test_explicit_sample_target_paginates_and_uses_normal_gate_and_dedup(scout):
    fetch, save = scout
    job = listing()
    noisy = listing(url="https://example.org/jobs/43", description_text="See this and similar jobs on LinkedIn")
    fetch.side_effect = [
        {"sample": {"size": 500}, "jobs": [job, noisy], "next_cursor": "page+2"},
        {"jobs": [listing(url=job["url"] + "?utm_source=feed")], "next_cursor": None},
    ]
    leads = free_scout.run(raw_targets="thejobsapi-sample:engineer@@tx")
    params = {"title": "engineer", "state": "TX", "limit": "100"}
    assert fetch.await_args_list == [
        call(ENDPOINT, params=params),
        call(ENDPOINT, params={**params, "cursor": "page+2"}),
    ]
    assert len(leads) == save.call_count == 1
    lead = leads[0]
    assert lead["company"] == "Example Labs"
    assert lead["posted_date"] == job["posted_at"]
    assert lead["location"] == "Austin, TX"
    assert lead["url"] == job["url"]
    meta = save.call_args.kwargs["source_meta"]
    assert meta["listing_id"] == 42
    assert meta["apply_url"] == job["apply_url"]
    assert meta["lead_quality_accepted"] is True
    assert free_scout.LAST_USAGE["duplicates"] == 1
    assert free_scout.LAST_USAGE["filtered"] == 1


def test_remote_filter_and_invalid_or_stale_records(scout):
    fetch, save = scout
    old = datetime.now(timezone.utc) - timedelta(days=30)
    fetch.return_value = {
        "jobs": [
            None,
            listing(status="expired"),
            listing(posted_at=old.isoformat()),
            listing(url="javascript:void(0)"),
            listing(organization=None),
            listing(description_text=None),
            listing(posted_at=None),
        ]
    }
    assert free_scout.run(raw_targets="thejobsapi-sample:engineer@@remote") == []
    fetch.assert_awaited_once_with(ENDPOINT, params={"title": "engineer", "limit": "100", "remote": "true"})
    save.assert_not_called()


def test_failed_target_does_not_block_later_targets(scout):
    fetch, save = scout
    fetch.side_effect = [httpx.ReadTimeout("timeout"), {"jobs": [listing()]}]
    results = free_scout.run(raw_targets="thejobsapi-sample:driver\nthejobsapi-sample:engineer")
    assert len(results) == save.call_count == 1
    assert free_scout.LAST_USAGE["errors"] == 1


def test_repeated_cursor_stops_scan_without_saving_partial_results(scout):
    fetch, save = scout
    fetch.return_value = {"sample": {"size": 500}, "jobs": [listing()], "next_cursor": "same"}
    assert free_scout.run(raw_targets="thejobsapi-sample:engineer") == []
    assert fetch.await_count == 2
    assert free_scout.LAST_USAGE["errors"] == 1
    save.assert_not_called()
