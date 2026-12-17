"""Validate the deployable ZIP in an isolated, network-blocked interpreter."""

import importlib.util
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import zipfile

import pytest


WORKER = Path(__file__).resolve().parents[1]
SCRIPT = WORKER / "scripts/build_lambda_zip.py"
EXPECTED_MODULES = {
    "lambda_handler.py", "process_comment.py", "parse_intent.py", "intent_policy.py",
    "quantity_parser.py", "product_codes.py", "ai_errors.py", "catalog.py",
    "gemini_rest.py", "prompt_text.py",
}


@pytest.fixture
def builder():
    spec = importlib.util.spec_from_file_location("lambda_zip_builder", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_zip_contains_only_required_source_with_linux_read_permissions(builder, tmp_path):
    output = tmp_path / "worker.zip"
    builder.build_zip(output)
    with zipfile.ZipFile(output) as package:
        assert set(package.namelist()) == EXPECTED_MODULES
        assert package.testzip() is None
        for item in package.infolist():
            assert package.read(item.filename) == (WORKER / item.filename).read_bytes()
            assert stat.S_IMODE(item.external_attr >> 16) == 0o644


def test_build_is_reproducible(builder, tmp_path):
    first, second = tmp_path / "first.zip", tmp_path / "second.zip"
    builder.build_zip(first)
    builder.build_zip(second)
    assert first.read_bytes() == second.read_bytes()


def test_existing_output_is_never_overwritten(builder, tmp_path):
    output = tmp_path / "existing.zip"
    output.write_bytes(b"existing user data")
    with pytest.raises(FileExistsError):
        builder.build_zip(output)
    assert output.read_bytes() == b"existing user data"


def test_missing_source_fails_before_creating_output(builder, tmp_path, monkeypatch):
    source = tmp_path / "incomplete-source"
    source.mkdir()
    for name in EXPECTED_MODULES - {"quantity_parser.py"}:
        shutil.copyfile(WORKER / name, source / name)
    monkeypatch.setattr(builder, "SOURCE_DIR", source)
    output = tmp_path / "incomplete.zip"
    with pytest.raises(FileNotFoundError):
        builder.build_zip(output)
    assert not output.exists()


ISOLATED_RUNNER = r'''
import importlib.abc
import json
import logging
import socket
import sys
import time

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

def blocked(*args, **kwargs):
    raise AssertionError("Subprocess network and sleep are forbidden")

socket.socket.connect = blocked
socket.socket.connect_ex = blocked
socket.create_connection = blocked
socket.getaddrinfo = blocked
time.sleep = blocked

class NoRemoteClients(importlib.abc.MetaPathFinder):
    def find_spec(self, fullname, path=None, target=None):
        # gemini_client is not in the ZIP; on Lambda its import fails with
        # ModuleNotFoundError, so simulate exactly that (still blocked).
        if fullname.split(".")[0] == "gemini_client":
            raise ModuleNotFoundError("No module named 'gemini_client'", name=fullname)
        if fullname.split(".")[0] in {
            "google", "boto3", "botocore", "dotenv", "httpx", "pydantic"
        }:
            raise AssertionError("Remote dependencies must not be imported")

sys.meta_path.insert(0, NoRemoteClients())
assert not any("site-packages" in path for path in sys.path)
sys.path.insert(0, sys.argv[1])
logging.basicConfig(level=logging.INFO, format="%(message)s", stream=sys.stdout)
import lambda_handler
envelope = json.load(sys.stdin)
first = lambda_handler.handler(envelope, None)
second = lambda_handler.handler(envelope, None)
print(json.dumps({"first": first, "second": second, "origin": lambda_handler.__file__, "modules": list(sys.modules.keys())}))
'''


def test_zip_import_and_execution_without_site_packages_or_network(builder, tmp_path):
    output = tmp_path / "offline-worker.zip"
    builder.build_zip(output)
    base = {"schema_version": 1, "event_id": "synthetic-event",
            "event_type": "comment.created", "occurred_at": "2026-10-20T08:00:00Z",
            "comment_id": "synthetic-comment", "session_id": "synthetic-session",
            "customer_id": "PRIVATE-CUSTOMER"}
    comments = ["Chốt A12 màu đen size M 2 cái", "Chốt A12 đỏ hoặc đen 2 cái",
                "Shop đẹp quá", "Lấy A12 2 cái"]
    records = [{"messageId": f"sqs-{n}", "body": json.dumps(dict(base, content=text))}
               for n, text in enumerate(comments)]
    records.append({"messageId": "bad-json", "body": "{"})
    env = {key: value for key, value in os.environ.items()
           if not key.startswith(("AWS_", "GOOGLE_", "GEMINI_", "PYTHONPATH"))}
    env.update(GEMINI_API_KEY="synthetic-key-not-a-credential", PYTHONDONTWRITEBYTECODE="1")
    run = subprocess.run([sys.executable, "-I", "-S", "-B", "-c", ISOLATED_RUNNER, str(output)],
                         input=json.dumps({"Records": records}), capture_output=True,
                         text=True, encoding="utf-8", cwd=tmp_path, env=env, timeout=20)
    assert run.returncode == 0, run.stderr
    assert run.stderr == ""
    entries = [json.loads(line) for line in run.stdout.splitlines()]
    summary = entries.pop()
    assert str(output) in summary["origin"]
    assert summary["first"] == summary["second"] == {
        "batchItemFailures": [{"itemIdentifier": "bad-json"}]}
    assert len(entries) == 10
    for start in (0, 5):
        assert [entry["decision"] for entry in entries[start:start + 4]] == [
            "purchase_candidate", "needs_clarification", "no_purchase", "needs_clarification"]
    for private in comments + ["PRIVATE-CUSTOMER", env["GEMINI_API_KEY"]]:
        assert private not in run.stdout


def test_isolated_zip_with_ai_enabled_routes_to_gemini_rest(builder, tmp_path):
    output = tmp_path / "ai-worker.zip"
    builder.build_zip(output)
    base = {"schema_version": 1, "event_id": "synthetic-event",
            "event_type": "comment.created", "occurred_at": "2026-10-20T08:00:00Z",
            "comment_id": "synthetic-comment", "session_id": "synthetic-session",
            "customer_id": "PRIVATE-CUSTOMER"}
    records = [{"messageId": "sqs-ai-01", "body": json.dumps(dict(base, content="Lấy A12 2 cái"))}]
    env = {key: value for key, value in os.environ.items()
           if not key.startswith(("AWS_", "GOOGLE_", "GEMINI_", "PYTHONPATH"))}
    env.update(
        AI_WORKER_USE_AI="true",
        GEMINI_API_KEY="synthetic-key-not-a-credential",
        PYTHONDONTWRITEBYTECODE="1"
    )
    run = subprocess.run([sys.executable, "-I", "-S", "-B", "-c", ISOLATED_RUNNER, str(output)],
                         input=json.dumps({"Records": records}), capture_output=True,
                         text=True, encoding="utf-8", cwd=tmp_path, env=env, timeout=20)
    assert run.returncode == 0, run.stderr
    assert run.stderr == ""
    entries = [json.loads(line) for line in run.stdout.splitlines() if line.startswith("{")]
    summary = entries.pop()
    assert summary["first"] == summary["second"] == {"batchItemFailures": []}
    assert "gemini_rest" in summary["modules"]
    assert "gemini_client" not in summary["modules"]
    assert any(entry.get("error_type") == "ai_unavailable" for entry in entries)


def test_packaging_cli_works_from_another_directory_and_needs_no_site_packages(tmp_path):
    output = tmp_path / "cli-worker.zip"
    run = subprocess.run([sys.executable, "-I", "-S", "-B", str(SCRIPT), "--output", str(output)],
                         capture_output=True, text=True, cwd=tmp_path, timeout=20)
    assert run.returncode == 0, run.stderr
    summary = json.loads(run.stdout)
    assert summary["handler"] == "lambda_handler.handler"
    assert Path(summary["zip"]) == output
    with zipfile.ZipFile(output) as package:
        assert set(package.namelist()) == EXPECTED_MODULES


def test_packaging_cli_reports_existing_output_safely(tmp_path):
    output = tmp_path / "user-data.zip"
    output.write_bytes(b"user data")
    run = subprocess.run([sys.executable, "-I", "-S", "-B", str(SCRIPT), "--output", str(output)],
                         capture_output=True, text=True, cwd=tmp_path, timeout=20)
    assert run.returncode == 2
    assert run.stdout == ""
    assert "Package error:" in run.stderr
    assert output.read_bytes() == b"user data"


# ---------- M5.2: module closure, size budget, missing optional clients ----------

# Imports in packaged modules that are deliberately NOT in the ZIP, with the
# reason they are safe. A new non-stdlib import fails the closure test below.
OPTIONAL_IMPORTS = {
    ("lambda_handler.py", "boto3"): "provided by the Lambda Python runtime, imported lazily",
    ("parse_intent.py", "catalogue"): "guarded by except ImportError (TD-10)",
    ("parse_intent.py", "gemini_client"): "guarded, falls back to gemini_rest",
    ("parse_intent.py", "openai_client"): "guarded, missing client is ai_configuration (D-19)",
}
# Measured 2026-12-17: 25 100 byte compressed, 67 005 byte uncompressed.
# The budget only has to catch a dependency tree or stray file being packed.
MAX_ZIP_BYTES = 64 * 1024
MAX_UNCOMPRESSED_BYTES = 160 * 1024


def _top_level_imports(path):
    import ast

    tree = ast.parse(path.read_text(encoding="utf-8"))
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            yield from (alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.level == 0:
            yield node.module.split(".")[0]


def test_builder_modules_match_expected(builder):
    assert set(builder.MODULES) == EXPECTED_MODULES
    assert len(builder.MODULES) == len(EXPECTED_MODULES)


def test_every_import_of_packaged_code_is_stdlib_packaged_or_known_optional(builder):
    packaged = {name.removesuffix(".py") for name in builder.MODULES}
    outside = set()
    for name in builder.MODULES:
        for module in _top_level_imports(WORKER / name):
            if module not in packaged and module not in sys.stdlib_module_names:
                outside.add((name, module))
    assert outside == set(OPTIONAL_IMPORTS)


def test_zip_size_stays_within_budget(builder, tmp_path):
    output = tmp_path / "size.zip"
    builder.build_zip(output)
    with zipfile.ZipFile(output) as package:
        uncompressed = sum(item.file_size for item in package.infolist())
    assert output.stat().st_size <= MAX_ZIP_BYTES
    assert uncompressed <= MAX_UNCOMPRESSED_BYTES


def test_isolated_zip_with_openai_key_reports_configuration_error(builder, tmp_path):
    """D-19: openai_client is not packaged; the import error must become a
    typed technical failure, not an uncaught ModuleNotFoundError."""
    output = tmp_path / "openai-worker.zip"
    builder.build_zip(output)
    body = {"schema_version": 1, "event_id": "synthetic-event",
            "event_type": "comment.created", "occurred_at": "2026-10-20T08:00:00Z",
            "comment_id": "synthetic-comment", "session_id": "synthetic-session",
            "customer_id": "synthetic-customer", "content": "Lấy A12 2 cái"}
    records = [{"messageId": "sqs-openai-01", "body": json.dumps(body)}]
    env = {key: value for key, value in os.environ.items()
           if not key.startswith(("AWS_", "GOOGLE_", "GEMINI_", "OPENAI_", "PYTHONPATH"))}
    env.update(AI_WORKER_USE_AI="true", OPENAI_API_KEY="synthetic-key-not-a-credential",
               PYTHONDONTWRITEBYTECODE="1")
    run = subprocess.run([sys.executable, "-I", "-S", "-B", "-c", ISOLATED_RUNNER, str(output)],
                         input=json.dumps({"Records": records}), capture_output=True,
                         text=True, encoding="utf-8", cwd=tmp_path, env=env, timeout=20)
    assert run.returncode == 0, run.stderr
    entries = [json.loads(line) for line in run.stdout.splitlines() if line.startswith("{")]
    summary = entries.pop()
    assert summary["first"] == summary["second"] == {
        "batchItemFailures": [{"itemIdentifier": "sqs-openai-01"}]}
    assert any(entry.get("error_type") == "ai_configuration" for entry in entries)
    assert "ModuleNotFoundError" not in run.stdout + run.stderr
    assert env["OPENAI_API_KEY"] not in run.stdout
