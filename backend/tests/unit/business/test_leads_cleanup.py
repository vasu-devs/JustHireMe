"""cleanup_bad_leads must never throw away a lead the user is already working.

Real SQLite, so it runs out-of-process: regression_support.py fakes sqlite3."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[4]

_SCRIPT = """
import sqlite3, sys
sys.path.insert(0, "backend")
from typing import get_args
from core.types import LeadStatus
from data.sqlite.connection import init_sql, DEFAULT_DB_PATH
init_sql()
from data.sqlite import leads

# Every status a lead can hold, plus "offer", which reporting counts as applied.
statuses = [*get_args(LeadStatus), "offer"]
conn = sqlite3.connect(DEFAULT_DB_PATH)
for status in statuses:
    leads.save_lead({"job_id": status, "title": "Engineer", "company": "Acme", "platform": "x",
                     "url": f"https://x/{status}", "kind": "job"})
    conn.execute("UPDATE leads SET status=? WHERE job_id=?", (status, status))
    conn.commit()

moved = []
def reasons(lead):
    # The user approves "matched" after cleanup has read the leads but before it writes.
    if not moved:
        moved.append(1)
        conn.execute("UPDATE leads SET status='approved' WHERE job_id='matched'")
        conn.commit()
    return ["junk"]
leads.lead_cleanup_reasons = reasons

result = leads.cleanup_bad_leads()
after = dict(conn.execute("SELECT job_id, status FROM leads"))
expected = {s: s for s in statuses}
expected.update(discovered="discarded", evaluating="discarded", matched="approved")
assert after == expected, after
assert result["discarded"] == 2, result
assert sorted(i["job_id"] for i in result["items"]) == ["discovered", "evaluating"], result
notes = conn.execute("SELECT COUNT(*) FROM events WHERE action LIKE 'DB cleanup:%'").fetchone()[0]
assert notes == 2, notes
print("CLEANUP_OK")
"""


def test_cleanup_only_discards_leads_nobody_has_acted_on(tmp_path):
    result = subprocess.run(
        [sys.executable, "-c", _SCRIPT], cwd=str(REPO_ROOT),
        env=dict(os.environ, JHM_APP_DATA_DIR=str(tmp_path)), capture_output=True, text=True, timeout=180,
    )
    assert result.returncode == 0, result.stderr
    assert "CLEANUP_OK" in result.stdout
