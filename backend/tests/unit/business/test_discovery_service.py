import asyncio
from types import SimpleNamespace
from unittest import mock

from discovery.service import DiscoveryService


def test_discovery_service_skips_disabled_free_sources():
    service = DiscoveryService()

    result = asyncio.run(service.scan_free_sources({"free_sources_enabled": "false"}))

    assert result.leads == []
    assert result.usage == {}
    assert result.errors == []


def test_discovery_service_runs_free_sources_with_profile_targets():
    service = DiscoveryService()
    fake_lead = {"title": "Junior Builder", "url": "https://example.com/job"}

    with mock.patch("automation.free_scout.run", return_value=[fake_lead]) as run, \
         mock.patch("automation.free_scout.LAST_USAGE", {"executed": 1}), \
         mock.patch("automation.free_scout.LAST_ERRORS", []):
        result = asyncio.run(service.scan_free_sources(
            {"free_sources_enabled": "true"},
            profile={"s": "Python developer", "skills": [{"n": "FastAPI"}]},
        ))

    assert result.leads == [fake_lead]
    assert result.usage == {"executed": 1}
    assert result.errors == []
    kwargs = run.call_args.kwargs
    assert kwargs["raw_targets"]
    assert kwargs["kind_filter"] == "job"


def test_discovery_service_does_not_scan_free_sources_without_profile_or_targets():
    service = DiscoveryService()

    with mock.patch("automation.source_adapters.run_free_scout") as run:
        result = asyncio.run(service.scan_free_sources({"free_sources_enabled": "true"}, profile={}))

    run.assert_not_called()
    assert result.leads == []
    assert result.usage == {}
    assert result.errors == ["Free-source scan skipped: add a target role, profile skills, source targets, or a company watchlist."]


def test_discovery_service_skips_x_without_token():
    service = DiscoveryService()

    result = asyncio.run(service.scan_x({}))

    assert result.leads == []
    assert result.usage == {}
    assert result.errors == []


def test_discovery_service_runs_x_through_source_adapter():
    service = DiscoveryService()
    fake_lead = {"title": "X hiring post", "url": "https://x.com/i/web/status/1"}

    with mock.patch("discovery.sources.x_twitter.run_x_scan") as scan:
        scan.return_value.leads = [fake_lead]
        scan.return_value.usage = {"executed_queries": 1}
        scan.return_value.errors = []
        result = asyncio.run(service.scan_x({"x_bearer_token": "tok", "x_search_queries": "hiring"}))

    assert result.leads == [fake_lead]
    assert result.usage == {"executed_queries": 1}
    assert result.errors == []
    assert scan.call_args.kwargs["bearer_token"] == "tok"


def test_discovery_service_plans_board_targets():
    service = DiscoveryService()

    with mock.patch("discovery.query_gen.generate", return_value=["site:jobs.example Python"]) as generate:
        result = asyncio.run(service.plan_board_targets({"s": "Python"}, ["site:jobs.example"], "global"))

    assert result == ["site:jobs.example Python"]
    generate.assert_called_once_with({"s": "Python"}, ["site:jobs.example"], "global")


def test_discovery_service_scans_job_boards():
    service = DiscoveryService()
    fake_lead = {"title": "Backend Engineer", "url": "https://example.com/backend"}

    with mock.patch("discovery.sources.apify.run_board_scan") as scan:
        scan.return_value.leads = [fake_lead]
        scan.return_value.usage = {"targets": 1}
        scan.return_value.errors = []
        result = asyncio.run(service.scan_job_boards(["site:jobs.example Python"], {"apify_token": "tok"}))

    assert result.leads == [fake_lead]
    assert result.usage == {"targets": 1}
    scan.assert_called_once_with(["site:jobs.example Python"], {"apify_token": "tok"}, None)


def test_discovery_service_forwards_should_stop_to_scouts():
    service = DiscoveryService()
    stop = lambda: False  # noqa: E731

    with mock.patch("automation.free_scout.run", return_value=[]) as free_run, \
         mock.patch("automation.free_scout.LAST_USAGE", {}), \
         mock.patch("automation.free_scout.LAST_ERRORS", []):
        asyncio.run(service.scan_free_sources(
            {"free_sources_enabled": "true"},
            profile={"s": "Python developer", "skills": [{"n": "FastAPI"}]},
            should_stop=stop,
        ))
    assert free_run.call_args.kwargs["should_stop"] is stop

    with mock.patch("automation.scout.run", return_value=[]) as board_run, \
         mock.patch("automation.scout.LAST_USAGE", {}), \
         mock.patch("automation.scout.LAST_ERRORS", []):
        asyncio.run(service.scan_job_boards(["site:jobs.example"], {}, should_stop=stop))
    assert board_run.call_args.kwargs["should_stop"] is stop


class _StopAfterChecks:
    """should_stop stub: returns False for the first ``allowed`` checks."""

    def __init__(self, allowed: int) -> None:
        self.checks = 0
        self.allowed = allowed

    def __call__(self) -> bool:
        self.checks += 1
        return self.checks > self.allowed


def test_free_scout_run_stops_between_targets():
    from automation.source_adapters import run_free_scout

    with mock.patch("automation.free_scout._scrape_target", new=mock.AsyncMock(return_value=[])) as scrape:
        result = run_free_scout(
            targets=["reddit:forhire", "hn", "remoteok"],
            should_stop=_StopAfterChecks(1),
        )

    assert scrape.await_count == 1  # stopped before the 2nd target
    assert result.leads == []
    assert result.usage["executed"] == 1
    assert "stopped by user" in result.errors


def test_scout_run_stops_before_targets_and_skips_apify_fallback():
    from automation.source_adapters import run_apify_scout

    with mock.patch("automation.scout.scrape") as scrape, \
         mock.patch("automation.scout.apify", new=mock.AsyncMock(return_value=[])) as apify:
        result = run_apify_scout(
            urls=["site:jobs.example python"],
            apify_token="tok",
            apify_actor="actor",
            should_stop=lambda: True,
        )

    scrape.assert_not_called()
    apify.assert_not_awaited()  # fallback is gated by should_stop too
    assert result.leads == []
    assert result.usage["executed"] == 0
    assert "stopped by user" in result.errors


def test_run_scan_continues_when_board_scan_batch_fails():
    from discovery import orchestrator as discovery

    broadcasts = []

    class Manager:
        async def broadcast(self, payload):
            broadcasts.append(payload)

    class JobStore:
        def create(self, *_args, **_kwargs):
            return SimpleNamespace(job_id="scan-1")

        def update(self, *_args, **_kwargs):
            return None

    repo = SimpleNamespace(
        settings=SimpleNamespace(
            get_settings=lambda: {
                "job_boards": "site:jobs.example\nsite:slow.example",
                "free_sources_enabled": "false",
                "board_scan_batch_size": "1",
            },
            save_settings=lambda _settings: None,
        ),
        profile=SimpleNamespace(get_profile=lambda: {"s": "Python engineer"}),
        leads=SimpleNamespace(get_discovered_leads=lambda: [{
            "job_id": "job-1",
            "title": "Junior AI Engineer",
            "company": "Acme",
            "url": "https://example.com/job",
            "platform": "manual",
            "description": "Python role",
        }], update_lead_score=lambda *_args, **_kwargs: None),
    )
    service = SimpleNamespace(
        scan_x=mock.AsyncMock(return_value=SimpleNamespace(leads=[], usage={}, errors=[])),
        scan_free_sources=mock.AsyncMock(return_value=SimpleNamespace(leads=[], usage={}, errors=[])),
        plan_board_targets=mock.AsyncMock(return_value=["site:jobs.example", "site:slow.example"]),
        scan_job_boards=mock.AsyncMock(side_effect=RuntimeError("discovery service timed out")),
    )
    ranking = SimpleNamespace(
        evaluate_lead=mock.AsyncMock(return_value={
            "score": 82,
            "reason": "good match",
            "match_points": [],
            "gaps": [],
        }),
        select_llm_eval_ids=mock.AsyncMock(
            side_effect=lambda leads, profile, **kw: {str(x.get("job_id") or "") for x in leads}
        ),
    )

    with mock.patch.object(discovery, "get_job_store", return_value=JobStore()):
        asyncio.run(discovery.run_scan(
            Manager(),
            repo=repo,
            discovery_service=service,
            ranking_service=ranking,
        ))

    assert ranking.evaluate_lead.await_count == 1
    service.scan_free_sources.assert_not_called()
    messages = [payload["msg"] for payload in broadcasts if payload.get("event") in {"scout_source_detail", "eval_done"}]
    assert any("discovery service timed out" in msg for msg in messages)
    assert messages[-1] == "Evaluation cycle complete"


def test_run_scan_only_scores_unscored_leads():
    """A scan must score new ('discovered') leads only — already-scored
    ('matched') leads are re-ranked via the explicit re-evaluate action, not
    re-paid for on every scan."""
    from discovery import orchestrator as discovery

    class Manager:
        async def broadcast(self, _payload):
            return None

    class JobStore:
        def create(self, *_args, **_kwargs):
            return SimpleNamespace(job_id="scan-1")

        def update(self, *_args, **_kwargs):
            return None

    repo = SimpleNamespace(
        settings=SimpleNamespace(
            get_settings=lambda: {
                "job_boards": "site:jobs.example",
                "free_sources_enabled": "false",
                "board_scan_batch_size": "1",
            },
            save_settings=lambda _settings: None,
        ),
        profile=SimpleNamespace(get_profile=lambda: {"s": "Python engineer"}),
        leads=SimpleNamespace(
            get_discovered_leads=lambda: [
                {"job_id": "new-1", "title": "New", "url": "https://e.com/1", "status": "discovered"},
                {"job_id": "old-1", "title": "Old", "url": "https://e.com/2", "status": "matched"},
            ],
            update_lead_score=lambda *_args, **_kwargs: None,
        ),
    )
    service = SimpleNamespace(
        scan_x=mock.AsyncMock(return_value=SimpleNamespace(leads=[], usage={}, errors=[])),
        scan_free_sources=mock.AsyncMock(return_value=SimpleNamespace(leads=[], usage={}, errors=[])),
        plan_board_targets=mock.AsyncMock(return_value=["site:jobs.example"]),
        scan_job_boards=mock.AsyncMock(return_value=SimpleNamespace(leads=[], usage={}, errors=[])),
    )
    ranking = SimpleNamespace(
        evaluate_lead=mock.AsyncMock(return_value={
            "score": 82, "reason": "ok", "match_points": [], "gaps": [],
        }),
        select_llm_eval_ids=mock.AsyncMock(
            side_effect=lambda leads, profile, **kw: {str(x.get("job_id") or "") for x in leads}
        ),
    )

    with mock.patch.object(discovery, "get_job_store", return_value=JobStore()):
        asyncio.run(discovery.run_scan(
            Manager(), repo=repo, discovery_service=service, ranking_service=ranking,
        ))

    assert ranking.evaluate_lead.await_count == 1
    scored_ids = [call.args[0]["job_id"] for call in ranking.evaluate_lead.await_args_list]
    assert scored_ids == ["new-1"]  # the already-'matched' lead was not re-scored


def test_run_scan_passes_baselines_to_llm_and_deterministic_leads():
    """The deterministic ScoreResult computed during top-K selection must be
    handed back to evaluate_lead for EVERY lead (llm-gated and deterministic),
    so the scan doesn't pay for the same rubric + embedding pass twice."""
    from discovery import orchestrator as discovery

    class Manager:
        async def broadcast(self, _payload):
            return None

    class JobStore:
        def create(self, *_args, **_kwargs):
            return SimpleNamespace(job_id="scan-1")

        def update(self, *_args, **_kwargs):
            return None

    baseline_llm, baseline_det = object(), object()
    repo = SimpleNamespace(
        settings=SimpleNamespace(
            get_settings=lambda: {
                "job_boards": "site:jobs.example",
                "free_sources_enabled": "false",
            },
            save_settings=lambda _settings: None,
        ),
        profile=SimpleNamespace(get_profile=lambda: {"s": "Python engineer"}),
        leads=SimpleNamespace(
            get_discovered_leads=lambda: [
                {"job_id": "new-1", "title": "A", "url": "https://e.com/1", "status": "discovered"},
                {"job_id": "new-2", "title": "B", "url": "https://e.com/2", "status": "discovered"},
            ],
            update_lead_score=lambda *_args, **_kwargs: None,
        ),
    )
    service = SimpleNamespace(
        scan_x=mock.AsyncMock(return_value=SimpleNamespace(leads=[], usage={}, errors=[])),
        scan_free_sources=mock.AsyncMock(return_value=SimpleNamespace(leads=[], usage={}, errors=[])),
        plan_board_targets=mock.AsyncMock(return_value=["site:jobs.example"]),
        scan_job_boards=mock.AsyncMock(return_value=SimpleNamespace(leads=[], usage={}, errors=[])),
    )
    ranking = SimpleNamespace(
        evaluate_lead=mock.AsyncMock(return_value={
            "score": 82, "reason": "ok", "match_points": [], "gaps": [],
        }),
        select_llm_eval_targets=mock.AsyncMock(
            return_value=({"new-1"}, {"new-1": baseline_llm, "new-2": baseline_det})
        ),
    )

    with mock.patch.object(discovery, "get_job_store", return_value=JobStore()):
        asyncio.run(discovery.run_scan(
            Manager(), repo=repo, discovery_service=service, ranking_service=ranking,
        ))

    calls = {call.args[0]["job_id"]: call for call in ranking.evaluate_lead.await_args_list}
    assert calls["new-1"].kwargs["use_llm"] is True
    assert calls["new-1"].kwargs["baseline"] is baseline_llm
    assert calls["new-2"].kwargs["use_llm"] is False
    assert calls["new-2"].kwargs["baseline"] is baseline_det


def test_run_reevaluate_passes_baselines_from_shared_selection():
    from discovery import orchestrator as discovery

    class Manager:
        async def broadcast(self, _payload):
            return None

    class JobStore:
        def create(self, *_args, **_kwargs):
            return SimpleNamespace(job_id="reeval-1")

        def update(self, *_args, **_kwargs):
            return None

    baseline_llm, baseline_det = object(), object()
    repo = SimpleNamespace(
        settings=SimpleNamespace(get_settings=lambda: {}),
        profile=SimpleNamespace(get_profile=lambda: {"s": "Python engineer"}),
        leads=SimpleNamespace(
            get_job_leads_for_evaluation=lambda: [
                {"job_id": "old-1", "title": "A", "status": "matched"},
                {"job_id": "old-2", "title": "B", "status": "matched"},
            ],
            update_lead_score=lambda *_args, **_kwargs: None,
            get_lead_by_id=lambda _jid: None,
        ),
    )
    ranking = SimpleNamespace(
        evaluate_lead=mock.AsyncMock(return_value={
            "score": 70, "reason": "ok", "match_points": [], "gaps": [],
        }),
        select_llm_eval_targets=mock.AsyncMock(
            return_value=({"old-1"}, {"old-1": baseline_llm, "old-2": baseline_det})
        ),
    )

    with mock.patch.object(discovery, "get_job_store", return_value=JobStore()):
        asyncio.run(discovery.run_reevaluate_jobs(
            Manager(), repo=repo, ranking_service=ranking,
        ))

    calls = {call.args[0]["job_id"]: call for call in ranking.evaluate_lead.await_args_list}
    assert calls["old-1"].kwargs["baseline"] is baseline_llm
    assert calls["old-2"].kwargs["use_llm"] is False
    assert calls["old-2"].kwargs["baseline"] is baseline_det


def test_run_scan_skips_empty_profile_without_explicit_sources():
    from discovery import orchestrator as discovery

    broadcasts = []
    job_updates = []

    class Manager:
        async def broadcast(self, payload):
            broadcasts.append(payload)

    class JobStore:
        def create(self, *_args, **_kwargs):
            return SimpleNamespace(job_id="scan-empty")

        def update(self, *args, **kwargs):
            job_updates.append((args, kwargs))

    repo = SimpleNamespace(
        settings=SimpleNamespace(get_settings=lambda: {}),
        profile=SimpleNamespace(get_profile=lambda: {}),
        leads=SimpleNamespace(),
    )
    service = SimpleNamespace(
        scan_x=mock.AsyncMock(),
        scan_free_sources=mock.AsyncMock(),
        plan_board_targets=mock.AsyncMock(),
        scan_job_boards=mock.AsyncMock(),
    )
    ranking = SimpleNamespace(
        evaluate_lead=mock.AsyncMock(),
        select_llm_eval_ids=mock.AsyncMock(
            side_effect=lambda leads, profile, **kw: {str(x.get("job_id") or "") for x in leads}
        ),
    )

    with mock.patch.object(discovery, "get_job_store", return_value=JobStore()):
        asyncio.run(discovery.run_scan(
            Manager(),
            repo=repo,
            discovery_service=service,
            ranking_service=ranking,
        ))

    assert any(payload.get("event") == "scan_skipped" for payload in broadcasts)
    assert job_updates[-1][1]["status"] == "cancelled"
    service.plan_board_targets.assert_not_called()
    service.scan_job_boards.assert_not_called()
    ranking.evaluate_lead.assert_not_called()


def test_run_scan_uses_target_role_as_profile_signal():
    from discovery import orchestrator as discovery

    class Manager:
        async def broadcast(self, _payload):
            return None

    class JobStore:
        def create(self, *_args, **_kwargs):
            return SimpleNamespace(job_id="scan-target-role")

        def update(self, *_args, **_kwargs):
            return None

    repo = SimpleNamespace(
        settings=SimpleNamespace(
            get_settings=lambda: {"desired_position": "Backend Engineer"},
            save_settings=lambda _settings: None,
        ),
        profile=SimpleNamespace(get_profile=lambda: {}),
        leads=SimpleNamespace(get_discovered_leads=lambda: []),
    )
    service = SimpleNamespace(
        scan_x=mock.AsyncMock(return_value=SimpleNamespace(leads=[], usage={}, errors=[])),
        scan_free_sources=mock.AsyncMock(return_value=SimpleNamespace(leads=[], usage={}, errors=[])),
        plan_board_targets=mock.AsyncMock(return_value=[]),
        scan_job_boards=mock.AsyncMock(),
    )
    ranking = SimpleNamespace(
        evaluate_lead=mock.AsyncMock(),
        select_llm_eval_ids=mock.AsyncMock(
            side_effect=lambda leads, profile, **kw: {str(x.get("job_id") or "") for x in leads}
        ),
    )

    with mock.patch.object(discovery, "get_job_store", return_value=JobStore()):
        asyncio.run(discovery.run_scan(
            Manager(),
            repo=repo,
            discovery_service=service,
            ranking_service=ranking,
        ))

    planned_profile = service.plan_board_targets.call_args.args[0]
    assert planned_profile["desired_position"] == "Backend Engineer"
    assert "Backend Engineer" in planned_profile["s"]
    service.scan_job_boards.assert_not_called()


def test_cleanup_bad_leads_skips_already_discarded_rows():
    from data.sqlite.leads import cleanup_bad_leads

    queries = []

    class Cursor:
        def fetchall(self):
            return []

    class Conn:
        def execute(self, query, *_args):
            queries.append(query)
            return Cursor()

        def commit(self):
            return None

        def close(self):
            return None

    with mock.patch("data.sqlite.leads.get_connection", return_value=Conn()):
        cleanup_bad_leads()

    cleanup_query = queries[0]
    assert "status IN ('discovered','evaluating','matched')" in cleanup_query
    assert "'discarded'" not in cleanup_query
