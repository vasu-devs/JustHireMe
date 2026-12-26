from __future__ import annotations

import asyncio
import re
from collections.abc import Callable
from dataclasses import dataclass, field

import httpx
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential

from discovery.sources.common import retry_after_seconds


# Apify actor ids are "<owner>/<name>" or "<owner>~<name>" slugs. The id goes
# into the acts/... URL path, so constrain it: a configured actor must not be
# able to reshape the URL ("..", extra slashes, query or fragment characters).
# Idea from community PR #163 by @chakkiyar102.
_SEGMENT = r"[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?"
_ACTOR_RE = re.compile(rf"{_SEGMENT}(?:[/~]{_SEGMENT})?")


def validate_actor(actor: str) -> str:
    actor = str(actor or "").strip()
    if not _ACTOR_RE.fullmatch(actor):
        raise ValueError(f"APIFY_ACTOR_INVALID: {actor[:80]!r}")
    return actor


@dataclass
class BoardScanResult:
    leads: list[dict] = field(default_factory=list)
    usage: dict = field(default_factory=dict)
    errors: list[str] = field(default_factory=list)


@retry(
    retry=retry_if_exception_type((httpx.HTTPStatusError, httpx.ConnectError, httpx.TimeoutException)),
    wait=wait_exponential(multiplier=1, min=2, max=8),
    stop=stop_after_attempt(2),
    reraise=True,
)
async def run_actor(actor: str, inp: dict, token: str) -> list:
    actor = validate_actor(actor)
    async with httpx.AsyncClient(timeout=60) as cx:
        response = await cx.post(
            f"https://api.apify.com/v2/acts/{actor}/run-sync-get-dataset-items",
            params={"token": token},
            json=inp,
        )
        if response.status_code == 429:
            retry_after = retry_after_seconds(response.headers.get("Retry-After"))
            await asyncio.sleep(retry_after)
            response.raise_for_status()
        response.raise_for_status()
        return response.json()


def run_board_scan(urls: list[str], cfg: dict, should_stop: Callable[[], bool] | None = None) -> BoardScanResult:
    from automation.source_adapters import run_apify_scout

    result = run_apify_scout(
        urls=urls,
        apify_token=cfg.get("apify_token") or None,
        apify_actor=cfg.get("apify_actor") or None,
        should_stop=should_stop,
    )
    return BoardScanResult(
        leads=result.leads,
        usage=result.usage,
        errors=result.errors,
    )
