"""Measure process_comment_event(use_ai=False) latency offline (M11.2).

No network, no AI: the same path the Lambda runs by default. Comments come from
the repo fixtures (contract example, examples/*.json, smoke cases) plus the
equivalence-class representatives of TEST_PLAN C.2, cycled to --count events,
each with its own IDs. Reports p50/p95/p99 per call and comments per second.

    python -X utf8 -B services/ai-worker/scripts/bench_offline.py --count 10000 --out <result.json>
"""

import argparse
import json
import platform
import statistics
import sys
import time
from collections import Counter
from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parents[1]
REPO = SERVICE_DIR.parents[1]
sys.path.insert(0, str(SERVICE_DIR))

from process_comment import process_comment_event  # noqa: E402

# TEST_PLAN appendix C.2 representatives (regex path).
CLASS_COMMENTS = [
    "Chốt A12 2 cái", "Chốt SP-POLO-012 1 cái", "Chốt AO-SM-LUA 2 cái", "chốt mã 5 2 cái",
    "Chốt A12/RED 2 cái", "Chốt 2 cái", "Chốt A12 B05", "Chốt A12 sl: 3", "Chốt A12 3",
    "Chốt A12", "Chốt A12 0 cái", "Chốt A12 -2 cái", "Chốt A12 1.5 cái", "Chốt A12 2 cái 3 cái",
    "Chốt A12 giá 200k 2 cái", "Chốt A12 hai cái", "A12 2 cái", "lấy A12 2 cái",
    "Chốt A12 màu đen 2 cái", "Chốt A12 xanh dương 1 cái", "Chốt A12 đỏ hoặc đen 1 cái",
    "chot a12 mau den 2 cai", "Chốt A12 size M 1 cái", "Chốt A12 size M hay XL 1 cái",
    "không lấy A12 nha", "A12 còn không shop?", "nếu rẻ thì chốt A12 2 cái", "shop ơi đẹp quá",
]


def fixture_comments():
    out = list(CLASS_COMMENTS)
    base = json.loads((REPO / "contracts/examples/comment-created.v1.json").read_text(encoding="utf-8"))
    out.append(base["content"])
    for name in ("needs-clarification.json", "no-purchase.json"):
        out.append(json.loads((SERVICE_DIR / "examples" / name).read_text(encoding="utf-8"))["content"])
    out += [c["content"] for c in json.loads((SERVICE_DIR / "examples/gemini-smoke-cases.json").read_text(encoding="utf-8"))]
    return base, out


def percentile(sorted_values, p):
    k = (len(sorted_values) - 1) * p / 100
    lo, hi = int(k), min(int(k) + 1, len(sorted_values) - 1)
    return sorted_values[lo] + (sorted_values[hi] - sorted_values[lo]) * (k - lo)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--count", type=int, default=10000)
    ap.add_argument("--warmup", type=int, default=200)
    ap.add_argument("--out")
    args = ap.parse_args()

    base, comments = fixture_comments()
    events = []
    for i in range(args.count + args.warmup):
        e = dict(base)
        e.update(event_id=f"bench-evt-{i}", comment_id=f"bench-cmt-{i}", content=comments[i % len(comments)])
        events.append(e)

    for e in events[:args.warmup]:
        process_comment_event(e, use_ai=False)

    latencies, decisions, statuses = [], Counter(), Counter()
    start = time.perf_counter()
    for e in events[args.warmup:]:
        t0 = time.perf_counter()
        result = process_comment_event(e, use_ai=False)
        latencies.append((time.perf_counter() - t0) * 1000)
        statuses[result.get("status")] += 1
        decisions[(result.get("intent") or {}).get("decision")] += 1
    wall = time.perf_counter() - start

    lat = sorted(latencies)
    report = {
        "count": args.count, "distinct_comments": len(comments), "warmup": args.warmup,
        "p50_ms": round(percentile(lat, 50), 4), "p95_ms": round(percentile(lat, 95), 4),
        "p99_ms": round(percentile(lat, 99), 4), "max_ms": round(lat[-1], 4),
        "mean_ms": round(statistics.fmean(lat), 4), "wall_s": round(wall, 3),
        "comments_per_s": round(args.count / wall, 1),
        "status": dict(statuses), "decision": {str(k): v for k, v in decisions.items()},
        "python": platform.python_version(), "machine": platform.platform(), "use_ai": False,
    }
    text = json.dumps(report, ensure_ascii=False, indent=2)
    print(text)
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
