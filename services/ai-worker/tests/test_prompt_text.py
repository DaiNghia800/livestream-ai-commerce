"""The prompt sent to the AI must carry real Vietnamese text, not escapes."""

from prompt_text import SYSTEM_PROMPT


def test_system_prompt_has_real_vietnamese():
    assert "chốt" in SYSTEM_PROMPT
    assert "còn hàng không" in SYSTEM_PROMPT


def test_system_prompt_has_no_unicode_escapes():
    assert "\\u" not in SYSTEM_PROMPT
