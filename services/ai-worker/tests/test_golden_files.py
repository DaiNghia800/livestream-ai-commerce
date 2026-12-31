"""Golden files read by Commerce (M11.3) must equal the worker's current output.

If this fails after a worker change, regenerate with
`python -X utf8 -B services/ai-worker/scripts/generate_golden.py` and rerun the
Commerce integration test tests/integration/orders/ai-worker-golden.integration.test.ts.
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import generate_golden  # noqa: E402


def test_golden_files_match_current_worker_output():
    assert generate_golden.stale_files() == []


def test_only_the_valid_order_is_a_purchase_candidate():
    decisions = {}
    for path in sorted(generate_golden.GOLDEN_DIR.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        assert data["message"]["schema_name"] == "ai-worker.intent-result"
        decisions[data["case"]] = (data["message"]["intent"]["decision"], data["expected_commerce_outcome"])
    assert len(decisions) == len(generate_golden.CASES)
    assert {c for c, (d, _) in decisions.items() if d == "purchase_candidate"} == {"valid-order"}
    assert {c for c, (_, e) in decisions.items() if e == "order"} == {"valid-order"}


def test_check_mode_reports_stale_and_extra_files(tmp_path, capsys):
    assert generate_golden.main(["--dir", str(tmp_path)]) == 0
    assert generate_golden.main(["--check", "--dir", str(tmp_path)]) == 0
    (tmp_path / "valid-order.json").write_text("{}", encoding="utf-8")
    (tmp_path / "extra.json").write_text("{}", encoding="utf-8")
    assert generate_golden.main(["--check", "--dir", str(tmp_path)]) == 1
    assert "extra.json, valid-order.json" in capsys.readouterr().out
