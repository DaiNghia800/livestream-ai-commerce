"""The Docker image is an offline demo and rejects --allow-ai (REQ traceability).

CI does not build the image (leader 2026-12-16: do not touch workflows), so
these tests cover the logic the image relies on:
  - the Dockerfile ENTRYPOINT always passes ``--offline`` and runs ``-S``;
  - ``--offline`` plus a user-supplied ``--allow-ai`` is rejected by the CLI
    before any event is processed;
  - the files the Dockerfile COPYs are enough to run the CLI from an
    isolated copy of the image layout, without site-packages.
Building and running the real image stays a manual check (TEST_PLAN).
"""

import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
from unittest.mock import Mock

import pytest

import read_example


ROOT = Path(__file__).resolve().parents[3]
DOCKERFILE = ROOT / "services/ai-worker/Dockerfile"


def _instructions():
    """Dockerfile instructions with line continuations joined."""
    joined, current = [], ""
    for line in DOCKERFILE.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not current and (not stripped or stripped.startswith("#")):
            continue
        if stripped.endswith("\\"):
            current += stripped[:-1] + " "
            continue
        joined.append(current + stripped)
        current = ""
    return joined


def _entrypoint():
    lines = [i for i in _instructions() if i.startswith("ENTRYPOINT ")]
    assert len(lines) == 1
    return json.loads(lines[0][len("ENTRYPOINT "):])


def _container_args(user_args):
    """argv that read_example.main sees for `docker run <image> <user_args>`."""
    entry = _entrypoint()
    script = entry.index("services/ai-worker/read_example.py")
    return entry[script + 1:] + list(user_args)


def test_entrypoint_is_exec_form_offline_and_isolated():
    entry = _entrypoint()
    assert entry[0] == "python"
    assert "-S" in entry[:entry.index("services/ai-worker/read_example.py")]
    assert _container_args([]) == ["--offline"]
    cmd = [i for i in _instructions() if i.startswith("CMD ")]
    assert cmd == ["CMD []"]


@pytest.mark.parametrize("user_args", [
    ["--allow-ai"],
    ["--allow-ai", "--file", "contracts/examples/comment-created.v1.json"],
    ["--file", "contracts/examples/comment-created.v1.json", "--allow-ai"],
])
def test_user_allow_ai_is_rejected_before_processing(monkeypatch, capsys, user_args):
    processor = Mock(side_effect=AssertionError("must not process"))
    monkeypatch.setattr(read_example, "process_comment_event", processor)
    with pytest.raises(SystemExit) as caught:
        read_example.main(_container_args(user_args))
    assert caught.value.code == 2
    assert "not allowed with argument" in capsys.readouterr().err
    processor.assert_not_called()


def _build_image_tree(app):
    """Copy what the Dockerfile COPYs into ``app`` (stands for /app)."""
    for instruction in _instructions():
        if not instruction.startswith("COPY "):
            continue
        *sources, dest = shlex.split(instruction[len("COPY "):])
        target = app / dest.removeprefix("/app/")
        target.mkdir(parents=True, exist_ok=True)
        for source in sources:
            shutil.copy2(ROOT / source, target)


def test_image_layout_runs_offline_and_rejects_allow_ai(tmp_path):
    app = tmp_path / "app"
    _build_image_tree(app)
    entry = _entrypoint()
    env = {k: v for k, v in os.environ.items() if not k.startswith(("GEMINI", "OPENAI", "PYTHON"))}
    command = [sys.executable, *entry[1:]]

    ok = subprocess.run(command, cwd=app, env=env, capture_output=True, timeout=60)
    assert ok.returncode == 0, ok.stderr.decode("utf-8", "replace")
    assert json.loads(ok.stdout)["status"] == "ok"

    rejected = subprocess.run(
        [*command, "--allow-ai"], cwd=app, env=env, capture_output=True, timeout=60
    )
    assert rejected.returncode == 2
    assert rejected.stdout == b""
