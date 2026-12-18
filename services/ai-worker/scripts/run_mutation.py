"""Run mutmut on parse_intent.py and intent_policy.py and print the mutation score.

Automates TEST_PLAN.md appendix F so the run never touches the repo:

1. ``git archive <rev> services/ai-worker contracts`` into a fresh temp dir, then
   copy ``contracts/`` to ``services/contracts/`` and ``services/ai-worker/`` to
   ``services/services/ai-worker/``. Tests resolve files through
   ``Path(__file__).parents[3]``, which is one level off inside ``mutants/tests/``.
2. Keep only the test files that exercise the two target modules.
3. Write ``setup.cfg`` with the ``[mutmut]`` section.
4. ``mutmut run --max-children N``, then ``mutmut results --all true``, and count.
5. Recheck timeouts (D-20): set a longer ``timeout_multiplier``/``timeout_constant``
   and ``mutmut run --max-children 1``. mutmut resets only the timeout verdicts on a
   timeout-config change, so only those mutants run again, one at a time.

Prints raw counts for both runs and two scores:
- normal: mutmut's own formula on the main run, (killed + timeout) / (total - skipped);
- strict: killed / total after the recheck; a timeout that is still a timeout is
  unverified and counts as survived.

The temp dir is removed afterwards unless ``--keep`` is given. Only committed code
(``--rev``, default ``HEAD``) is mutated; uncommitted edits are ignored.

Usage (from the Git root, after ``pip install -r services/ai-worker/requirements-dev.txt``):

    python -X utf8 services/ai-worker/scripts/run_mutation.py
    python -X utf8 services/ai-worker/scripts/run_mutation.py --rev 5bb6777 --keep
"""

from __future__ import annotations

import argparse
import io
import os
import re
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
from collections import Counter
from pathlib import Path

TARGETS = ("parse_intent.py", "intent_policy.py")

# Tests that exercise the target modules (TEST_PLAN.md appendix F, step 2).
# Doc tests are left out: they read docs/, which mutmut does not copy.
# Measurement config v2 (M7.0): + test_ai_provider, the only in-process test
# of the D-19 branch in parse_intent._try_openai (9 mutants). v1 = first 20.
MEASUREMENT_CONFIG = "v2"
TEST_FILES = (
    "test_accent_free",
    "test_ai_first",
    "test_boundaries",
    "test_catalog",
    "test_decision_table",
    "test_equivalence_classes",
    "test_intent_decision",
    "test_parse_intent",
    "test_product_code_rule",
    "test_product_identifiers",
    "test_quantity_validation",
    "test_regex_confidence",
    "test_variant_choice",
    "test_white_box_branches",
    "test_process_comment",
    "test_ai_unavailable",
    "test_ai_evidence",
    "test_variant_identifiers",
    "test_processing_integration",
    "test_log_privacy",
    "test_ai_provider",
)

_RESULT_LINE = re.compile(r"^\s*(\S+__mutmut_\d+):\s*(.+?)\s*$")


def _git_root() -> Path:
    out = subprocess.run(
        ["git", "rev-parse", "--show-toplevel"],
        cwd=Path(__file__).resolve().parent,
        check=True,
        capture_output=True,
        text=True,
    )
    return Path(out.stdout.strip())


def _export(git_root: Path, rev: str, dest: Path) -> None:
    archive = subprocess.run(
        ["git", "archive", "--format=tar", rev, "services/ai-worker", "contracts"],
        cwd=git_root,
        check=True,
        capture_output=True,
    )
    with tarfile.open(fileobj=io.BytesIO(archive.stdout)) as tar:
        tar.extractall(dest, filter="data")


def _prepare(root: Path, basetemp: Path) -> Path:
    """Lay out the copy as described in appendix F; return the mutmut working dir."""
    services = root / "services"
    worker = services / "ai-worker"
    shutil.copytree(root / "contracts", services / "contracts")
    shutil.copytree(worker, services / "services" / "ai-worker")

    tests = worker / "tests"
    keep = {f"{name}.py" for name in TEST_FILES}
    missing = sorted(keep - {p.name for p in tests.glob("test_*.py")})
    if missing:
        raise SystemExit(f"Test files listed in TEST_FILES not found at the chosen commit: {missing}")
    for path in tests.glob("test_*.py"):
        if path.name not in keep:
            path.unlink()

    also_copy = sorted(
        p.name for p in worker.glob("*.py") if p.name not in TARGETS
    ) + ["examples"]
    lines = [
        "[mutmut]",
        "source_paths=",
        *(f"    {name}" for name in TARGETS),
        "also_copy=",
        *(f"    {name}" for name in also_copy),
        "tests_dir=tests/",
        "process_isolation=spawn",
        "pytest_add_cli_args=",
        "    -p",
        "    no:cacheprovider",
        f"    --basetemp={basetemp.as_posix()}",
        "",
    ]
    (worker / "setup.cfg").write_text("\n".join(lines), encoding="utf-8")
    return worker


def _mutmut() -> str:
    # `python -m mutmut` breaks under spawn isolation; the console script works.
    exe = shutil.which("mutmut")
    if exe is None:
        raise SystemExit("mutmut not found on PATH: pip install -r services/ai-worker/requirements-dev.txt")
    return exe


def _remove_tree(path: Path) -> None:
    def make_writable_and_retry(func, target, _exc):
        os.chmod(target, stat.S_IWRITE)
        func(target)

    shutil.rmtree(path, onexc=make_writable_and_retry)


def _results(mutmut: str, workdir: Path) -> dict[str, str]:
    out = subprocess.run(
        [mutmut, "results", "--all", "true"],
        cwd=workdir, check=True, capture_output=True, text=True, encoding="utf-8",
    )
    status_by_mutant = {}
    for line in out.stdout.splitlines():
        match = _RESULT_LINE.match(line)
        if match:
            status_by_mutant[match.group(1)] = match.group(2)
    return status_by_mutant


def _set_timeouts(workdir: Path, multiplier: float, constant: float) -> None:
    # Changing only the timeout settings makes mutmut 3.10 reset just the
    # timeout verdicts and rerun those mutants (_apply_config_change_invalidation).
    cfg = workdir / "setup.cfg"
    text = cfg.read_text(encoding="utf-8").rstrip("\n")
    cfg.write_text(f"{text}\ntimeout_multiplier={multiplier}\ntimeout_constant={constant}\n", encoding="utf-8")


def _print_counts(title: str, counts: Counter[str]) -> None:
    print(title)
    for status, n in sorted(counts.items()):
        print(f"  {status:<12} {n}")
    print(f"  {'total':<12} {sum(counts.values())}")


def _pct(part: int, whole: int) -> str:
    return f"{part}/{whole} = {part / whole:.1%}" if whole else f"{part}/0"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--rev", default="HEAD", help="commit to mutate (default HEAD)")
    parser.add_argument("--max-children", type=int, default=4, help="parallel mutmut workers (default 4)")
    parser.add_argument("--no-recheck", action="store_true",
                        help="skip re-running timeout mutants one at a time with a longer limit")
    parser.add_argument("--recheck-multiplier", type=float, default=60.0,
                        help="timeout_multiplier for the recheck (mutmut default 15)")
    parser.add_argument("--recheck-constant", type=float, default=10.0,
                        help="timeout_constant in seconds for the recheck (mutmut default 1)")
    parser.add_argument("--keep", action="store_true", help="keep the temp copy for `mutmut show` / browsing")
    args = parser.parse_args(argv)

    git_root = _git_root()
    mutmut = _mutmut()
    sha = _head_sha(git_root, args.rev)
    tmp = Path(tempfile.mkdtemp(prefix="ai-worker-mutation-"))
    print(f"Temp copy: {tmp}  (commit {sha})", flush=True)
    try:
        _export(git_root, args.rev, tmp / "repo")
        workdir = _prepare(tmp / "repo", tmp / "pytest-tmp")

        run = subprocess.run([mutmut, "run", "--max-children", str(args.max_children)], cwd=workdir)
        if run.returncode != 0:
            print(f"mutmut run exited with {run.returncode}", file=sys.stderr)
            return run.returncode
        first = _results(mutmut, workdir)
        if not first:
            print("No mutant results found", file=sys.stderr)
            return 1
        final = first

        timed_out = sorted(k for k, v in first.items() if v == "timeout")
        if timed_out and not args.no_recheck:
            print(f"\nRechecking {len(timed_out)} timeout mutants one at a time "
                  f"(timeout_multiplier={args.recheck_multiplier}, timeout_constant={args.recheck_constant})",
                  flush=True)
            _set_timeouts(workdir, args.recheck_multiplier, args.recheck_constant)
            run = subprocess.run([mutmut, "run", "--max-children", "1"], cwd=workdir)
            if run.returncode != 0:
                print(f"mutmut recheck exited with {run.returncode}", file=sys.stderr)
                return run.returncode
            final = _results(mutmut, workdir)

        c1, c2 = Counter(first.values()), Counter(final.values())
        total = len(final)
        tested = total - c1["skipped"]
        print()
        print(f"Targets: {', '.join(TARGETS)}  (commit {sha}, measurement config {MEASUREMENT_CONFIG}, "
              f"{len(TEST_FILES)} test files)")
        _print_counts("Main run (raw):", c1)
        if timed_out and not args.no_recheck:
            _print_counts("After timeout recheck (raw):", c2)
            moved = Counter(f"timeout -> {final[k]}" for k in timed_out)
            for change, n in sorted(moved.items()):
                print(f"  {change}: {n}")
        print("Normal score (mutmut default, main run): (killed + timeout) / (total - skipped) = "
              + _pct(c1["killed"] + c1["timeout"], tested))
        print("Strict score (after recheck; unverified timeout counts as survived): killed / total = "
              + _pct(c2["killed"], total))
        survivors = sorted(k for k, v in final.items() if v != "killed")
        if survivors:
            print("Not killed after recheck:")
            for name in survivors:
                print(f"    {name}: {final[name]}")
        return 0
    finally:
        if args.keep:
            print(f"Kept temp copy: {tmp}")
        else:
            _remove_tree(tmp)


def _head_sha(git_root: Path, rev: str = "HEAD") -> str:
    out = subprocess.run(
        ["git", "rev-parse", "--short", f"{rev}^{{commit}}"], cwd=git_root, check=True, capture_output=True, text=True
    )
    return out.stdout.strip()


if __name__ == "__main__":
    sys.exit(main())
