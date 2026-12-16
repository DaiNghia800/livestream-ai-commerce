"""
ai_prompt.py — Prompt, output schema and result shaping shared by every AI
provider (Gemini, OpenAI).

The AI is the decision maker for anything the regex fast path cannot settle:
it reads the whole comment, the livestream's product list, and returns what
the customer wants as a list of items. The worker never invents a quantity
or a product code on the AI's behalf.
"""

from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field

# Re-export pure string prompt and utilities from prompt_text
from prompt_text import (
    SYSTEM_PROMPT,
    _catalogue_lines,
    build_user_prompt,
    to_result,
    validate_intent_dict,
)


class PurchaseItem(BaseModel):
    """One product the customer named, as the AI read it."""

    model_config = ConfigDict(strict=True)

    product_code: str | None = Field(
        None, description="Product or SKU code from the catalogue, else null"
    )
    quantity: int | None = Field(
        None, description="Explicit quantity as an integer, else null"
    )
    color: str | None = Field(None, description="Colour mentioned, else null")
    size: str | None = Field(None, description="Size mentioned, else null")


class PurchaseIntentSchema(BaseModel):
    """Structured answer the AI must return."""

    model_config = ConfigDict(strict=True)

    has_intent: bool = Field(description="True if the customer wants to buy")
    kind: Literal["purchase", "question", "other"] | None = Field(
        None, description="purchase = wants to buy now; question = asking the shop; other = chatter, negation, condition"
    )
    items: list[PurchaseItem] = Field(
        default_factory=list, description="Products the customer wants, empty if none"
    )
    product_code: str | None = Field(None, description="Legacy single product code; prefer items")
    quantity: int | None = Field(None, description="Legacy single quantity; prefer items")
    color: str | None = Field(None, description="Legacy single colour; prefer items")
    size: str | None = Field(None, description="Legacy single size; prefer items")
