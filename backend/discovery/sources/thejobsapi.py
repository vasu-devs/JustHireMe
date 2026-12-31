"""Explicit Free Scout targets for the shared US sample. No account API calls."""

from __future__ import annotations

import re
from urllib.parse import urlsplit

from discovery.normalizer import is_recent
from discovery.sources.common import json_get, text_lead

_SAMPLE = "https://api.thejobsapi.com/v1/demo/jobs"


def _lead(row: dict) -> dict | None:
    title = str(row.get("title") or "").strip()
    company = str(row.get("organization") or "").strip()
    description = str(row.get("description_text") or "").strip()
    posted = str(row.get("posted_at") or "")
    if not (title and company and description and row.get("status") == "active" and is_recent(posted)):
        return None

    # Keep the original posting for attribution and stable cross-source deduplication.
    url = str(row.get("url") or "").strip()
    try:
        parts = urlsplit(url)
        if parts.scheme != "https" or not parts.hostname or parts.username is not None or parts.port not in (None, 443):
            return None
    except ValueError:
        return None

    locations = [str(loc["label"]) for loc in row.get("locations") or [] if isinstance(loc, dict) and loc.get("label")]
    return text_lead(
        {
            "kind": "job",
            "platform": "thejobsapi-sample",
            "title": title,
            "company": company,
            "description": description,
            "posted_date": posted,
            "location": " / ".join(locations) or ("Remote" if row.get("remote") else "US"),
            "url": url,
            "source_meta": {
                "source": "thejobsapi-sample",
                "listing_id": row.get("id"),
                "remote": row.get("remote"),
                "apply_url": row.get("apply_url"),
            },
        }
    )


async def scrape_sample_target(target: str) -> list[dict]:
    """Search by title, optionally narrowing to a US state code or remote work."""
    title, _, place = target.partition(":")[2].partition("@@")
    place = place.strip()
    if not title.strip():
        raise ValueError("Enter a job title after thejobsapi-sample:")
    params = {"title": title.strip(), "limit": "100"}
    if place.lower() == "remote":
        params["remote"] = "true"
    elif re.fullmatch("[A-Za-z]{2}", place):
        params["state"] = place.upper()
    elif place:
        raise ValueError("Use a two-letter US state or remote after @@")

    leads = []
    seen = set()
    count = 0
    # The shared sample has 500 rows. Keep requests bounded even on a bad cursor.
    for _ in range(5):
        data = await json_get(_SAMPLE, params=params.copy())
        if not isinstance(data, dict) or not isinstance(data.get("jobs"), list):
            raise ValueError("Invalid response from The Jobs API sample")
        rows = data["jobs"]
        for row in rows:
            if isinstance(row, dict) and (lead := _lead(row)):
                leads.append(lead)
        count += len(rows)
        cursor = data.get("next_cursor")
        sample = data.get("sample")
        size = sample.get("size") if isinstance(sample, dict) else None
        if not cursor or not rows or (isinstance(size, int) and count >= size):
            break
        if cursor in seen:
            raise ValueError("Repeated cursor in The Jobs API sample")
        seen.add(cursor)
        params["cursor"] = cursor
    return leads
