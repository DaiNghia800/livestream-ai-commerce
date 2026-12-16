"""Recognize product-code tokens in a comment without checking Commerce.

Rule (D-13, leader 2026-12-16): a code is 1-50 characters of [A-Za-z0-9-]
with at least one digit or '-'. Commerce only requires a trimmed string of
1-50 characters and decides existence by matching the session catalogue, so
an invented code in this format goes on and Commerce answers SKU_NOT_FOUND.

Accepted limitation until ADR-04: unaccented hyphenated words such as
"ship-nhanh" also match and are read as codes. The error is safe: the
customer is asked again or gets SKU_NOT_FOUND; no wrong order is created.
"""

import re
import unicodedata


_TOKEN = re.compile(r"[\w./+−-]+")
_LETTER = re.compile(r"[^\W\d_]")
_DIGIT = re.compile(r"\d")
_SUPPORTED_CODE = re.compile(r"[A-Za-z0-9-]+")
_CODE_MARK = re.compile(r"[\d-]")
_ASCII_HYPHEN_WORD = re.compile(r"[A-Za-z]+(?:-+[A-Za-z]+)+")
_SUPPORTED_MA_CODE = re.compile(r"(?:MÃ|MA)[\s-]+\d+", re.IGNORECASE)
MAX_CODE_LENGTH = 50

_MA_EXTRACTOR = re.compile(
    r"(?<![\w/+−-])(?:mã|ma)(?:\s*(?:số|so))?\s*[:#-]?\s*(\d+)(?:\.|\b)(?![\w/+−-])",
    re.IGNORECASE,
)


def is_supported_product_code(code: str) -> bool:
    """Apply the D-13 code rule (and the `mã <số>` form) to an entire identifier."""
    if not code or len(code) > MAX_CODE_LENGTH:
        return False
    if _SUPPORTED_MA_CODE.fullmatch(code) is not None:
        return True
    return _SUPPORTED_CODE.fullmatch(code) is not None and _CODE_MARK.search(code) is not None


def _looks_like_identifier(token: str) -> bool:
    """Tell identifier-like tokens from words, quantities and prices.

    With a digit, a letter must come first (keeps 2cai, 2e3, 200k, 4XL out).
    Without a digit, only ASCII letters joined by '-' count (AO-SM-LUA);
    accented words such as giao-hàng stay ordinary text.
    """
    letter, digit = _LETTER.search(token), _DIGIT.search(token)
    if digit:
        return letter is not None and letter.start() < digit.start()
    return _ASCII_HYPHEN_WORD.fullmatch(token) is not None


def find_product_identifiers(content: str) -> list[str]:
    """Return distinct complete identifier-like tokens, including unsupported ones.

    See _looks_like_identifier for what counts as identifier-like.
    Only supported codes are uppercased; Unicode folding must not repair an
    unsupported identifier. Surrounding sentence periods are punctuation.
    """
    normalized = unicodedata.normalize("NFC", content)
    identifiers = []

    # First extract Vietnamese 'mã <số>' / 'ma <số>' patterns
    for match in _MA_EXTRACTOR.finditer(normalized):
        identifiers.append(f"MÃ {match.group(1)}")

    # Mask Vietnamese mã patterns to prevent false tokens, then extract standard tokens
    token_text = _MA_EXTRACTOR.sub(lambda m: " " * len(m.group()), normalized)
    for match in _TOKEN.finditer(token_text):
        token = match.group().rstrip(".")
        if _looks_like_identifier(token):
            identifiers.append(token.upper() if is_supported_product_code(token) else token)
    return list(dict.fromkeys(identifiers))


def mask_product_codes(content: str) -> str:
    """Hide supported code spans only in a normalized attribute-reading copy.

    Non-word, non-whitespace markers keep separate color words from joining
    across a hidden code. Sentence punctuation and external attributes remain.
    """
    def mask(match: re.Match[str]) -> str:
        token = match.group().rstrip(".")
        if _looks_like_identifier(token) and is_supported_product_code(token):
            return "#" * len(token) + match.group()[len(token):]
        return match.group()

    normalized = unicodedata.normalize("NFC", content)
    text = _MA_EXTRACTOR.sub(lambda m: "#" * len(m.group()), normalized)
    return _TOKEN.sub(mask, text)
