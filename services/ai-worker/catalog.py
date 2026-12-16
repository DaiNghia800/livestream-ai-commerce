"""Catalog provider foundation for product attributes (colors and sizes)."""

import re
import unicodedata
from typing import Protocol, runtime_checkable

DEFAULT_COLORS: tuple[str, ...] = (
    "xanh dương", "xanh lá",
    "đen", "trắng", "đỏ", "xanh", "hồng",
    "vàng", "nâu", "xám", "tím", "cam",
    "be", "kem",
)

DEFAULT_SIZES: tuple[str, ...] = (
    "XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"
)


# Unaccented spellings that are also everyday words (D-15): "do" (do/đỏ),
# "be" (bé), "den" (đến), "trang" (trang phục), "vang" (vâng), "tim" (tìm),
# "nau" (nấu), "hong" (hông = không), "xam" (xàm), "cam" (cảm ơn), "kem"
# (kém). They only count as a colour right after "màu"/"mau", or chained
# after another colour ("mau do hay den"). Applies to the accented-equal
# forms "be", "cam", "kem" too (leader decision 2026-12-16).
CONFUSABLE_COLOR_FORMS = frozenset({
    "do", "be", "den", "trang", "vang", "tim", "nau", "hong", "xam", "cam", "kem",
})
_COLOR_LABEL = re.compile(r"(?:màu|mau)\s*[:(\[]?\s*$")
_COLOR_CHAIN = re.compile(r"\s*[,/]?\s*(?:(?:hoặc|hoac|hay|và|va)\s+)?(?:(?:màu|mau)\s+)?")


def _fold(text: str) -> str:
    return " ".join(unicodedata.normalize("NFC", text).casefold().split())


def strip_accents(text: str) -> str:
    """Vietnamese text without tone marks or diacritics ("đỏ" -> "do")."""
    decomposed = unicodedata.normalize("NFD", text)
    bare = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return unicodedata.normalize("NFC", bare.replace("đ", "d").replace("Đ", "D"))


def find_colors(text: str, known_colors: list[str]) -> list[str]:
    """Known colours in text order, in the catalogue's own spelling.

    Matches whole words only (never inside product codes such as CAM-12),
    longest form first so "xanh dương" is not read as "xanh". Each colour is
    accepted with or without accents; confusable forms need the colour label.
    """
    folded = _fold(text)
    forms: dict[str, str] = {}
    for color in known_colors:
        key = _fold(color)
        forms.setdefault(key, color)
        forms.setdefault(strip_accents(key), color)
    if not forms:
        return []
    pattern = "|".join(re.escape(f) for f in sorted(forms, key=len, reverse=True))
    found: list[str] = []
    previous_end = None
    for match in re.finditer(rf"(?<![\w-])(?:{pattern})(?![\w-])", folded):
        form = match.group()
        if form in CONFUSABLE_COLOR_FORMS:
            labelled = _COLOR_LABEL.search(folded, 0, match.start()) is not None
            chained = previous_end is not None and _COLOR_CHAIN.fullmatch(
                folded, previous_end, match.start()
            ) is not None
            if not (labelled or chained):
                continue
        found.append(forms[form])
        previous_end = match.end()
    return found


@runtime_checkable
class CatalogProvider(Protocol):
    """Protocol defining the read-only catalog interface."""

    @property
    def known_colors(self) -> list[str]:
        """Return a copy of known color names."""
        ...

    @property
    def known_sizes(self) -> list[str]:
        """Return a copy of known size labels."""
        ...


class StaticCatalog:
    """In-memory immutable catalog provider for offline processing and testing."""

    def __init__(
        self,
        colors: list[str] | tuple[str, ...] | None = None,
        sizes: list[str] | tuple[str, ...] | None = None,
    ) -> None:
        if colors is None:
            self._colors: tuple[str, ...] = DEFAULT_COLORS
        else:
            # Defensive tuple copy, sorted longest-first so multi-word colors match before single-word
            self._colors = tuple(sorted(colors, key=len, reverse=True))

        if sizes is None:
            self._sizes: tuple[str, ...] = DEFAULT_SIZES
        else:
            self._sizes = tuple(sizes)

    @property
    def known_colors(self) -> list[str]:
        """Return a defensive copy of known colors to guarantee immutability."""
        return list(self._colors)

    @property
    def known_sizes(self) -> list[str]:
        """Return a defensive copy of known sizes to guarantee immutability."""
        return list(self._sizes)


DEFAULT_CATALOG = StaticCatalog()
