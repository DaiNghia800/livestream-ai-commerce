"""Keep docs/ARCHITECTURE.md in step with the code it describes.

These checks only read files; they never import provider SDKs.
"""

from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parents[1]
ARCHITECTURE = SERVICE_DIR / "docs" / "ARCHITECTURE.md"


def _doc() -> str:
    return ARCHITECTURE.read_text(encoding="utf-8")


def test_every_root_module_is_described():
    doc = _doc()
    modules = sorted(p.name for p in SERVICE_DIR.glob("*.py"))
    assert modules, "no modules found"
    missing = [name for name in modules if f"`{name}`" not in doc]
    assert missing == []


def test_component_and_flow_sections_are_filled():
    doc = _doc()
    for heading in ("## 2. Thành phần", "## 3. Luồng xử lý"):
        section = doc.split(heading, 1)[1].split("\n## ", 1)[0]
        assert "TODO" not in section, heading
