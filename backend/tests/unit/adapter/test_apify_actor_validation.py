import asyncio

import pytest

from discovery.sources.apify import run_actor, validate_actor


@pytest.mark.parametrize("actor", ["apify/web-scraper", "apify~web-scraper", "owner.name/actor_v2", "solo-actor"])
def test_valid_actor_ids_pass(actor):
    assert validate_actor(actor) == actor


@pytest.mark.parametrize(
    "actor",
    ["", "..", "../x", "apify/", "/apify", "a/b/c", "apify/x?token=y", "apify/x#frag", "apify/../../users/me", "a b"],
)
def test_url_reshaping_actor_ids_are_rejected(actor):
    with pytest.raises(ValueError, match="APIFY_ACTOR_INVALID"):
        validate_actor(actor)


def test_run_actor_rejects_before_any_request():
    # A bad id must fail fast with ValueError, never reach httpx (no retry, no network).
    with pytest.raises(ValueError, match="APIFY_ACTOR_INVALID"):
        asyncio.run(run_actor("../../v2/users/me", {}, "token"))
