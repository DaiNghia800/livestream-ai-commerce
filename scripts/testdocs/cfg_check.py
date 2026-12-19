"""Check the hand-drawn CFGs in docs/20-test-design/cfg (M11.4).

For each function: V(G) = E - N + 2, V(G) = decisions + 1, and the basis paths
are linearly independent (rank of the path/edge matrix == V(G)). Also prints
radon's number for comparison. Pure stdlib except radon (dev only, optional).
Run from Git root:  python scripts/testdocs/cfg_check.py
"""
from fractions import Fraction

CFG = {
    "quantity_parser._validate_number": {
        "decisions": ["D1", "D2", "D3"],
        "edges": "S-D1 D1-R1 D1-D2 R1-X D2-R2 R2-X D2-V V-D3 D3-Q0 D3-QN Q0-R R-X QN-R",
        "paths": {
            "P1 regex fail": "S D1 R1 X",
            "P2 > 100 chữ số": "S D1 D2 R2 X",
            "P3 value <= 0": "S D1 D2 V D3 Q0 R X",
            "P4 hợp lệ": "S D1 D2 V D3 QN R X",
        },
    },
    "intent_policy.apply_decision": {
        "decisions": ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8"],
        "edges": ("S-D1 D1-A D1-D2 D2-B D2-C B-C C-D3 D3-E D3-F E-F F-D4 D4-G D4-D5 "
                  "D5-H D5-D6 G-D6 H-D6 D6-I D6-D7 I-D7 D7-J D7-K J-D8 K-D8 D8-L D8-M L-M A-M"),
        "paths": {
            "B1 R2": "S D1 D2 C D3 F D4 D5 D6 D7 K D8 M",
            "B2 R1": "S D1 A M",
            "B3 R10": "S D1 D2 B C D3 F D4 D5 D6 D7 J D8 M",
            "B4 R3": "S D1 D2 C D3 E F D4 D5 D6 D7 J D8 M",
            "B5 R5": "S D1 D2 C D3 F D4 G D6 D7 J D8 M",
            "B6 R6": "S D1 D2 C D3 F D4 D5 H D6 D7 J D8 L M",
            "B7 R9": "S D1 D2 C D3 F D4 D5 D6 I D7 J D8 M",
            "B8 R11": "S D1 D2 B C D3 F D4 D5 D6 D7 J D8 L M",
            "B9 R13": "S D1 D2 C D3 E F D4 G D6 I D7 J D8 M",
        },
    },
    "lambda_handler._failure_kind": {
        "decisions": ["D1", "D2", "D3", "D4"],
        "edges": "D1-N D1-D2 N-X D2-I D2-D3 I-X D3-T D3-D4 T-X D4-K D4-U K-X U-X",
        "paths": {
            "P1 informational": "D1 N X",
            "P2 input": "D1 D2 I X",
            "P3 transient": "D1 D2 D3 T X",
            "P4 technical": "D1 D2 D3 D4 K X",
            "P5 unexpected": "D1 D2 D3 D4 U X",
        },
    },
}


def rank(rows):
    m = [[Fraction(x) for x in r] for r in rows]
    r = 0
    for c in range(len(m[0]) if m else 0):
        piv = next((i for i in range(r, len(m)) if m[i][c] != 0), None)
        if piv is None:
            continue
        m[r], m[piv] = m[piv], m[r]
        for i in range(len(m)):
            if i != r and m[i][c] != 0:
                f = m[i][c] / m[r][c]
                m[i] = [a - f * b for a, b in zip(m[i], m[r])]
        r += 1
    return r


def radon_cc():
    try:
        from radon.complexity import cc_visit
    except ImportError:
        return {}
    out = {}
    for mod in ("quantity_parser", "intent_policy", "lambda_handler"):
        src = open(f"services/ai-worker/{mod}.py", encoding="utf-8").read()
        for b in cc_visit(src):
            out[f"{mod}.{b.name}"] = b.complexity
    return out


def main():
    radon = radon_cc()
    ok = True
    for name, g in CFG.items():
        edges = [tuple(e.split("-")) for e in g["edges"].split()]
        nodes = {n for e in edges for n in e}
        v_edges = len(edges) - len(nodes) + 2
        v_dec = len(g["decisions"]) + 1
        vectors = []
        for label, path in g["paths"].items():
            seq = path.split()
            taken = list(zip(seq, seq[1:]))
            missing = [t for t in taken if t not in edges]
            assert not missing, (name, label, missing)
            vectors.append([taken.count(e) for e in edges])
        r = rank(vectors)
        good = v_edges == v_dec == r == len(g["paths"])
        ok &= good
        print(f"{name}: E={len(edges)} N={len(nodes)} E-N+2={v_edges} "
              f"decisions+1={v_dec} paths={len(g['paths'])} rank={r} radon={radon.get(name, '?')} "
              f"{'OK' if good else 'MISMATCH'}")
    raise SystemExit(0 if ok else 1)


if __name__ == "__main__":
    main()
