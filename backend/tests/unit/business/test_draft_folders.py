"""core/draft_folders.py -- each lead finds its own draft folder, never another
lead's. Every link the user pastes in gets an id that starts ``intake_``, so
looking folders up by the first 8 characters handed one job another's answers."""

from __future__ import annotations

import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(REPO_ROOT / "backend"))
sys.path.insert(0, str(REPO_ROOT / "backend" / "scripts"))

import build_packet  # noqa: E402
import generate_drafts  # noqa: E402

from core.draft_folders import find_draft_folder  # noqa: E402
from reporting.service import draft_answers  # noqa: E402

_A = {"company": "Acme", "title": "Backend Engineer", "job_id": "intake_a111111111111111"}
_B = {"company": "Beta", "title": "Platform Engineer", "job_id": "intake_a222222222222222"}


def test_two_pasted_jobs_with_the_same_first_eight_characters_keep_their_own_answers(tmp_path):
    folders = {}
    for lead in (_A, _B):
        folder = build_packet._draft_folder(lead["job_id"], tmp_path, lead)
        (folder / "answers.md").write_text(f"Why {lead['company']}", encoding="utf-8")
        folders[lead["job_id"]] = folder

    assert len(set(folders.values())) == 2
    for lead in (_A, _B):
        assert find_draft_folder(lead["job_id"], tmp_path) == folders[lead["job_id"]]
        assert draft_answers(lead["job_id"], tmp_path) == f"Why {lead['company']}"


def test_a_pasted_job_never_adopts_an_old_short_named_folder(tmp_path):
    (tmp_path / "acme-backend-engineer-intake_a").mkdir()
    assert find_draft_folder(_B["job_id"], tmp_path) is None


def test_old_short_named_folders_of_scraped_jobs_are_still_found(tmp_path):
    old = tmp_path / "acme-backend-engineer-f44c8c13"
    old.mkdir()
    lead = {**_A, "job_id": "f44c8c13aaaaaaaa"}
    assert find_draft_folder(lead["job_id"], tmp_path) == old
    assert build_packet._draft_folder(lead["job_id"], tmp_path, lead) == old


def test_redrafting_writes_into_the_folder_the_job_already_has(tmp_path, monkeypatch):
    monkeypatch.setattr(generate_drafts, "_llm_draft", lambda *a, **k: None)
    old = tmp_path / "acme-backend-engineer-f44c8c13"
    old.mkdir()
    generate_drafts.generate_draft({"n": "Alex", "s": "Engineer."}, {**_A, "job_id": "f44c8c13aaaaaaaa"}, tmp_path)
    assert [p.name for p in tmp_path.iterdir()] == [old.name]


def test_missing_folder_or_id_finds_nothing(tmp_path):
    assert find_draft_folder("", tmp_path) is None
    assert find_draft_folder(_A["job_id"], tmp_path / "nope") is None
