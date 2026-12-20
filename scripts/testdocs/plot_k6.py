#!/usr/bin/env python3
"""Vẽ biểu đồ p50/p95/p99 theo endpoint từ summary k6 của lượt K1.

Nguồn: docs/30-test-execution/perf/k6-load-summary.json (metric
`http_req_duration{endpoint:...}`, khoá `med`, `p(95)`, `p(99)`).
Ngưỡng p95 < 500 ms lấy từ TEST_PLAN mục 6.1 (commit c7a0719, trước lần chạy).

Chạy từ Git root (cần matplotlib, cài ngoài repo: pip install --user matplotlib):
    python -X utf8 scripts/testdocs/plot_k6.py [--src <summary.json>] [--out <png>]
Mặc định ghi docs/50-reports/img/k6-latency.png.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

ENDPOINTS = [
    ("products_read", "GET /products"),
    ("comments_read", "GET /comments?limit=50"),
    ("comments_write", "POST /comments"),
]
# Phân vị là thứ tự tăng dần -> một hue (xanh) nhạt -> đậm, không dùng màu trạng thái.
PERCENTILES = [("med", "p50", "#84b9f3"), ("p(95)", "p95", "#257de0"), ("p(99)", "p99", "#0f4a96")]
P95_THRESHOLD_MS = 500  # TEST_PLAN 6.1


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default="docs/30-test-execution/perf/k6-load-summary.json")
    ap.add_argument("--out", default="docs/50-reports/img/k6-latency.png")
    a = ap.parse_args()

    metrics = json.loads(Path(a.src).read_text(encoding="utf-8"))["metrics"]
    fig, ax = plt.subplots(figsize=(8, 4.2), dpi=150)
    width = 0.26
    for i, (key, label, color) in enumerate(PERCENTILES):
        xs = [j + (i - 1) * (width + 0.02) for j in range(len(ENDPOINTS))]
        ys = [metrics[f"http_req_duration{{endpoint:{ep}}}"][key] for ep, _ in ENDPOINTS]
        bars = ax.bar(xs, ys, width=width, color=color, label=label, zorder=3)
        if label == "p95":  # chỉ ghi số cho p95 (chỉ số có ngưỡng)
            for b, y in zip(bars, ys):
                ax.text(b.get_x() + b.get_width() / 2, y + 8, f"{y:.0f}", ha="center",
                        va="bottom", fontsize=8, color="#191919")
    ax.axhline(P95_THRESHOLD_MS, color="#666666", linestyle="--", linewidth=1.2, zorder=2)
    ax.text(len(ENDPOINTS) - 0.55, P95_THRESHOLD_MS + 8, "Ngưỡng p95 < 500 ms (TEST_PLAN 6.1)",
            ha="right", va="bottom", fontsize=8, color="#666666")
    ax.set_xticks(range(len(ENDPOINTS)), [name for _, name in ENDPOINTS])
    ax.set_ylabel("Thời gian phản hồi (ms)")
    ax.set_xlabel("Endpoint (/api/livestreams/:id/...)")
    ax.set_ylim(0, 680)
    ax.set_title("k6 lượt K1 – độ trễ p50 / p95 / p99 theo endpoint (20 VU × 2 phút mỗi kịch bản)",
                 fontsize=10)
    ax.grid(axis="y", color="#e5e5e5", zorder=0)
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    ax.legend(title="Phân vị", fontsize=8, title_fontsize=8, loc="upper left", ncol=3, frameon=False)
    fig.tight_layout()
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, facecolor="white")
    print(f"-> {out}")


if __name__ == "__main__":
    main()
