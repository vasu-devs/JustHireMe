"""Names and finds a lead's draft folder, so every caller agrees on whose it is."""

from __future__ import annotations

import re
from pathlib import Path


def folder_suffix(job_id: object) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]+", "-", str(job_id or ""))


def find_draft_folder(job_id: object, drafts_dir: Path) -> Path | None:
    """The folder that belongs to this lead, or None.

    Older folders end in only the first 8 characters of the job_id. That still
    identifies a scraped lead (its id is a hash), but not a pasted link: those
    ids all start ``intake_``, so a short folder may hold another job's answers.
    """
    suffix = folder_suffix(job_id)
    if not suffix or not drafts_dir.exists():
        return None
    suffixes = [suffix]
    if re.match(r"[0-9a-f]{8}", suffix):
        suffixes.append(suffix[:8])
    folders = sorted(drafts_dir.iterdir())
    return next((p for s in suffixes for p in folders if p.name.endswith(f"-{s}") and p.is_dir()), None)
