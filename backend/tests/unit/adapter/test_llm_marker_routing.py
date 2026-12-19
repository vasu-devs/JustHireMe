"""The evaluator's cache marker must not knock non-Anthropic providers out.

Regression: stripping the \\x1e marker was written as `if ...: strip` followed by
the provider `elif` chain, so any marked prompt (every evaluator call) skipped
every non-Anthropic branch and _call_llm_once returned None without a request.
"""
from types import SimpleNamespace

import instructor
import pytest
from pydantic import BaseModel

import llm.client as c


class _Out(BaseModel):
    answer: str


def _fake_instructor(captured):
    def from_openai(client, mode=None, **kw):
        captured["mode"] = mode

        def create(**kwargs):
            captured["messages"] = kwargs["messages"]
            return _Out(answer="ok")

        return SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))

    return from_openai


@pytest.mark.parametrize("provider", ["groq", "ollama"])
def test_marked_prompt_still_reaches_the_provider(monkeypatch, provider):
    captured = {}
    monkeypatch.setattr(c, "_resolve", lambda step: (provider, "k", "some-model"))
    monkeypatch.setattr(c.instructor, "from_openai", _fake_instructor(captured))
    out = c._call_llm_once("sys", "PROFILE" + c.CACHE_BOUNDARY + "JD", _Out, step="evaluator")
    assert out is not None and out.answer == "ok"
    sent = captured["messages"][1]["content"]
    assert c.CACHE_BOUNDARY not in sent and sent == "PROFILEJD"


def test_groq_uses_json_mode(monkeypatch):
    # Groq's tool calling rejects many structured-output schemas; JSON mode is
    # the reliable path. Idea from community PR #32 by @siavashh.
    captured = {}
    monkeypatch.setattr(c, "_resolve", lambda step: ("groq", "k", "llama-3.3-70b-versatile"))
    monkeypatch.setattr(c.instructor, "from_openai", _fake_instructor(captured))
    c._call_llm_once("sys", "plain prompt", _Out, step="evaluator")
    assert captured["mode"] == instructor.Mode.JSON
