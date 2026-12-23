"""scripts/bench_offline.py (M11.2) runs offline and reports sane numbers."""

import json
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(SCRIPTS))

import bench_offline  # noqa: E402


def test_bench_reports_percentiles_and_never_uses_ai(monkeypatch, tmp_path, capsys):
    out = tmp_path / "bench.json"
    monkeypatch.setattr(sys, "argv", ["bench_offline.py", "--count", "60", "--warmup", "2", "--out", str(out)])
    bench_offline.main()
    report = json.loads(out.read_text(encoding="utf-8"))
    assert json.loads(capsys.readouterr().out) == report
    assert report["count"] == 60 and report["use_ai"] is False
    assert report["status"] == {"ok": 60}
    assert 0 <= report["p50_ms"] <= report["p95_ms"] <= report["p99_ms"] <= report["max_ms"]
    assert set(report["decision"]) == {"no_purchase", "needs_clarification", "purchase_candidate"}


def test_percentile_interpolates_between_ranks():
    assert bench_offline.percentile([1.0, 2.0, 3.0, 4.0], 50) == 2.5
    assert bench_offline.percentile([5.0], 99) == 5.0
