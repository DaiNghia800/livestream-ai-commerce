"""Write real AI Worker outputs as golden files for Commerce integration tests (M11.3).

Each case runs process_comment_event(use_ai=False) (the Lambda default) and is
wrapped by lambda_handler._result_message, i.e. the exact `ai-worker.intent-result`
v1 envelope the Lambda publishes. Commerce reads these files in
tests/integration/orders/ai-worker-golden.integration.test.ts.

    python -X utf8 -B services/ai-worker/scripts/generate_golden.py          # write
    python -X utf8 -B services/ai-worker/scripts/generate_golden.py --check  # exit 1 if stale

tests/test_golden_files.py runs the --check logic in pytest, so changing the
worker without regenerating the files turns the suite red.
"""

import argparse
import json
import sys
from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parents[1]
REPO = SERVICE_DIR.parents[1]
GOLDEN_DIR = REPO / "services" / "commerce" / "tests" / "fixtures" / "ai-worker-golden"
sys.path.insert(0, str(SERVICE_DIR))

from lambda_handler import _result_message  # noqa: E402
from process_comment import process_comment_event  # noqa: E402

# name, content, expected business outcome in Commerce ("order" or "no_order"), why
CASES = [
    ("valid-order", "Chốt A12 2 cái", "order", "mua hợp lệ: đủ mã, số lượng, từ chốt"),
    ("several-sizes", "Chốt A12 size M hay XL 1 cái", "no_order", "D-14: nhiều size phải hỏi lại"),
    ("several-colors", "Chốt A12 đỏ đen 1 cái", "no_order", "D-14: nhiều màu phải hỏi lại"),
    ("quantity-zero", "Chốt A12 0 cái", "no_order", "D-17: số lượng 0, quantity=null"),
    ("quantity-101", "Chốt A12 101 cái", "no_order", "D-16/D-17: vượt 100, quantity=null"),
    ("conditional", "nếu rẻ thì chốt A12 2 cái", "no_order", "guard: câu điều kiện"),
    ("several-codes", "Chốt A12 B05 2 cái", "no_order", "guard: nhiều mã"),
    ("no-purchase", "shop ơi áo A12 đẹp quá", "no_order", "không có từ mua"),
]


def _uuid(case_index: int, field: int) -> str:
    return f"{field:08x}-0000-4000-8000-{case_index:012x}"


def build_case(index: int, name: str, content: str, expected: str, why: str) -> dict:
    event = {
        "schema_version": 1,
        "event_id": _uuid(index, 1),
        "event_type": "comment.created",
        "occurred_at": "2026-12-19T12:00:00Z",
        "comment_id": _uuid(index, 2),
        "session_id": _uuid(index, 3),
        "customer_id": _uuid(index, 4),
        "content": content,
    }
    result = process_comment_event(event, use_ai=False)
    assert result["status"] == "ok", (name, result)
    return {
        "case": name,
        "expected_commerce_outcome": expected,
        "why": why,
        "generated_by": "services/ai-worker/scripts/generate_golden.py (process_comment_event use_ai=False)",
        "message": _result_message(event, result),
    }


def render_all() -> dict:
    return {
        f"{name}.json": json.dumps(build_case(i, name, content, exp, why), ensure_ascii=False, indent=2) + "\n"
        for i, (name, content, exp, why) in enumerate(CASES, 1)
    }


def stale_files(directory: Path = GOLDEN_DIR) -> list:
    rendered = render_all()
    on_disk = {p.name for p in directory.glob("*.json")} if directory.exists() else set()
    stale = sorted(on_disk - set(rendered))
    for name, text in rendered.items():
        path = directory / name
        if not path.exists() or path.read_text(encoding="utf-8") != text:
            stale.append(name)
    return stale


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--dir", type=Path, default=GOLDEN_DIR)
    args = ap.parse_args(argv)
    if args.check:
        stale = stale_files(args.dir)
        print("stale golden files: " + (", ".join(stale) or "none"))
        return 1 if stale else 0
    args.dir.mkdir(parents=True, exist_ok=True)
    for name, text in render_all().items():
        (args.dir / name).write_text(text, encoding="utf-8", newline="\n")
    print(f"wrote {len(CASES)} golden files to {args.dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
