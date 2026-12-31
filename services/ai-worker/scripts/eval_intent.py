"""Compare regex-only and regex + Gemini decisions on labelled synthetic comments (M13.3).

Offline by default. --allow-ai sends the comments that need AI to Gemini through
gemini_rest, the client shipped in the Lambda ZIP, spaced --interval seconds apart
to stay under the free-tier request rate.

    python -X utf8 -B services/ai-worker/scripts/eval_intent.py
    python -X utf8 -B services/ai-worker/scripts/eval_intent.py --allow-ai --out <result.json>

Labels state what a careful seller would decide, not what the worker returns today.
"""

import argparse
from collections import Counter
import json
import os
from pathlib import Path
import sys
import time

SERVICE_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE_DIR))

import gemini_rest  # noqa: E402
import parse_intent  # noqa: E402

CASES_FILE = SERVICE_DIR / "examples/ai-eval-cases.json"
BUY = "purchase_candidate"


def evaluate(cases, *, use_ai, interval=0.0, sleep=time.sleep):
    """Run every case; return one row per case. Only cases that reach the AI wait."""
    rows, calls = [], []
    original = parse_intent._try_ai

    def paced(content, *args):
        if calls:
            sleep(interval)
        started = time.monotonic()
        try:
            return original(content, *args)
        finally:
            calls.append(round((time.monotonic() - started) * 1000, 1))

    parse_intent._try_ai = paced
    try:
        for case in cases:
            before = len(calls)
            result = parse_intent.parse_purchase_intent(case["content"], use_ai=use_ai)
            decision = result["decision"]
            correct = decision == case["decision"]
            if correct and decision == BUY:
                correct = all(result[key] == case[key] for key in ("product_code", "quantity"))
            rows.append({
                "id": case["id"], "group": case["group"], "expected": case["decision"],
                "decision": decision, "correct": correct,
                "ai_ms": calls[before] if len(calls) > before else None,
                "ai_unavailable": result.get("error_type") == "ai_unavailable",
            })
    finally:
        parse_intent._try_ai = original
    return rows


def summarize(rows):
    """Count what matters to a seller: wrong orders created and real orders missed."""
    latencies = sorted(row["ai_ms"] for row in rows if row["ai_ms"] is not None)
    groups = Counter(row["group"] for row in rows)
    correct = Counter(row["group"] for row in rows if row["correct"])
    return {
        "cases": len(rows),
        "correct": sum(correct.values()),
        "false_orders": sum(r["decision"] == BUY and r["expected"] != BUY for r in rows),
        "missed_orders": sum(r["decision"] != BUY and r["expected"] == BUY for r in rows),
        "ai_calls": len(latencies),
        "ai_unavailable": sum(row["ai_unavailable"] for row in rows),
        "ai_ms_median": latencies[len(latencies) // 2] if latencies else None,
        "ai_ms_max": latencies[-1] if latencies else None,
        "by_group": {name: f"{correct[name]}/{total}" for name, total in groups.items()},
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--allow-ai", action="store_true", help="Permit real Gemini calls")
    parser.add_argument("--interval", type=float, default=4.0, help="Seconds between AI calls")
    parser.add_argument("--out", type=Path, help="Also write the JSON report here")
    args = parser.parse_args(argv)
    if args.allow_ai and not os.environ.get("GEMINI_API_KEY", "").strip():
        print("GEMINI_API_KEY is not set in the process environment.", file=sys.stderr)
        return 2

    cases = json.loads(CASES_FILE.read_text(encoding="utf-8"))
    offline = evaluate(cases, use_ai=False)
    report = {"regex_only": summarize(offline)}
    if args.allow_ai:
        sys.modules["gemini_client"] = None  # force gemini_rest, as on Lambda
        os.environ.pop("OPENAI_API_KEY", None)  # it would take precedence over Gemini
        os.environ["GEMINI_MIN_INTERVAL_SECONDS"] = "0"  # this script does the pacing
        with_ai = evaluate(cases, use_ai=True, interval=args.interval)
        report["model"] = gemini_rest.get_gemini_model()
        report["regex_and_ai"] = summarize(with_ai)
        report["rows"] = with_ai
    else:
        report["rows"] = offline
    text = json.dumps(report, ensure_ascii=False, indent=2)
    print(text)
    if args.out:
        args.out.write_text(text + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
