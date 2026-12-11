"""Prompt text and validation without external dependencies (stdlib only)."""

from typing import Any

SYSTEM_PROMPT = (
    "You are the purchase intent reader for a Vietnamese livestream commerce platform.\n"
    "Viewers comment in Vietnamese, often without accents, with slang, typos and\n"
    "teasing. Read the WHOLE comment in context and decide what the viewer wants.\n\n"
    "Return ONLY a JSON object with this shape:\n"
    "{\n"
    '  "has_intent": true/false,\n'
    '  "kind": "purchase" | "question" | "other",\n'
    '  "items": [ { "product_code": "string or null", "quantity": integer or null,\n'
    '               "color": "string or null", "size": "string or null" } ],\n'
    '  "product_code": null, "quantity": null, "color": null, "size": null\n'
    "}\n"
    'The four top-level fields after "items" are legacy: always leave them null\n'
    'and put everything in "items".\n\n'
    'How to decide "kind":\n'
    '- "purchase": the viewer wants to buy now ("ch\\u1ed1t", "mua", "l\\u1ea5y", "cho em",\n'
    '  "order", "\\u0111\\u1eb7t", or any phrasing that clearly means buying), even when\n'
    '  wrapped in jokes or extra words ("tao se vi em ma mua 5 cai ...").\n'
    '- "question": the viewer is asking the shop something ("c\\u00f2n h\\u00e0ng kh\\u00f4ng?",\n'
    '  "gi\\u00e1 bao nhi\\u00eau", "ship v\\u1ec1 X \\u0111\\u01b0\\u1ee3c kh\\u00f4ng") and has NOT committed to buy.\n'
    '  A purchase phrased as a question ("mua A12 2 c\\u00e1i \\u0111\\u01b0\\u1ee3c kh\\u00f4ng?") is still a\n'
    "  question.\n"
    '- "other": chatter, compliments, complaints, explicit refusal ("kh\\u00f4ng mua"),\n'
    '  or a purchase that depends on a condition ("n\\u1ebfu c\\u00f2n h\\u00e0ng th\\u00ec l\\u1ea5y").\n\n'
    'How to fill "items":\n'
    "- One entry per product the viewer wants; several products in one comment\n"
    "  give several entries, each with its own quantity.\n"
    "- You receive the livestream's product list (product code, SKU code, name,\n"
    "  variant). Map what the viewer says to that list: a code typed by the\n"
    '  viewer, or a product NAME / description ("\\u00e1o thun demo", "c\\u00e1i \\u00e1o \\u0111en size M").\n'
    "  When the viewer types a SKU code, return that exact SKU code. When the\n"
    "  colour/size they mention identify one SKU, return that SKU code. Otherwise\n"
    "  return the product code. If nothing in the list matches, set product_code\n"
    "  to null.\n"
    '- quantity: only when the viewer states a number ("2 c\\u00e1i", "hai c\\u00e1i", "x3",\n'
    '  "sl 5"). Never default to 1. Never take prices, product-code digits,\n'
    "  sizes or phone numbers as quantities. Must be a JSON integer or null.\n"
    "- color/size: only if mentioned, as written in Vietnamese.\n"
    '- Corrections like "nh\\u1ea7m, 10 c\\u00e1i" or "th\\u00eam 5 c\\u00e1i n\\u1eefa" refer to a previous\n'
    '  comment you cannot see: return kind "purchase" with the quantity stated and\n'
    "  product_code null unless the product is named in this comment.\n"
    '- For "question"/"other", items may still list products mentioned, with\n'
    "  quantity only if stated.\n"
)


def _catalogue_lines(catalogue: list[dict[str, Any]]) -> str:
    """Render the product list the AI must map names to."""
    if not catalogue:
        return "(no product list available for this livestream)"
    rows = []
    for p in catalogue:
        code = p.get("productCode") or "?"
        sku = p.get("skuCode") or ""
        name = p.get("productName") or ""
        variant = p.get("variantName") or ""
        rows.append(
            f"- product_code={code}"
            + (f" sku_code={sku}" if sku else "")
            + f' name="{name}"'
            + (f' variant="{variant}"' if variant else "")
        )
    return "\n".join(rows)


def build_user_prompt(content: str, catalogue: list[dict[str, Any]] | None = None) -> str:
    """Build the user message: product list first, then the comment."""
    return (
        "Products in this livestream:\n"
        f"{_catalogue_lines(catalogue or [])}\n\n"
        f'Viewer comment:\n"{content}"'
    )


def validate_intent_dict(data: Any) -> dict[str, Any]:
    """Validate raw parsed JSON dictionary strictly without external libraries."""
    if not isinstance(data, dict):
        raise ValueError("Response root must be a JSON object")

    if "has_intent" not in data:
        raise ValueError("Missing 'has_intent'")
    if type(data["has_intent"]) is not bool:
        raise ValueError("'has_intent' must be a boolean")

    kind = data.get("kind")
    if kind is not None and kind not in ("purchase", "question", "other"):
        raise ValueError(f"Invalid kind: {kind}")

    items_raw = data.get("items")
    if items_raw is None:
        items = []
    elif isinstance(items_raw, list):
        items = []
        for idx, item in enumerate(items_raw):
            if not isinstance(item, dict):
                raise ValueError(f"Item at index {idx} must be an object")
            p_code = item.get("product_code")
            if p_code is not None and not isinstance(p_code, str):
                raise ValueError("product_code must be a string or null")
            qty = item.get("quantity")
            if qty is not None and (type(qty) is not int or type(qty) is bool):
                raise ValueError("quantity must be an integer or null")
            color = item.get("color")
            if color is not None and not isinstance(color, str):
                raise ValueError("color must be a string or null")
            size = item.get("size")
            if size is not None and not isinstance(size, str):
                raise ValueError("size must be a string or null")
            items.append({
                "product_code": p_code,
                "quantity": qty,
                "color": color,
                "size": size,
            })
    else:
        raise ValueError("'items' must be a list")

    for f in ("product_code", "color", "size"):
        val = data.get(f)
        if val is not None and not isinstance(val, str):
            raise ValueError(f"Legacy field {f} must be a string or null")
    legacy_qty = data.get("quantity")
    if legacy_qty is not None and (type(legacy_qty) is not int or type(legacy_qty) is bool):
        raise ValueError("Legacy quantity must be an integer or null")

    return {
        "has_intent": data["has_intent"],
        "kind": kind,
        "items": items,
        "product_code": data.get("product_code"),
        "quantity": legacy_qty,
        "color": data.get("color"),
        "size": data.get("size"),
    }


def to_result(parsed: Any) -> dict[str, Any]:
    """Flatten the schema into the dict shape the worker passes around."""
    if isinstance(parsed, dict):
        has_intent = parsed["has_intent"]
        kind = parsed.get("kind")
        items_list = parsed.get("items") or []
        items = [
            {
                "product_code": i.get("product_code"),
                "quantity": i.get("quantity"),
                "color": i.get("color"),
                "size": i.get("size"),
            }
            for i in items_list
        ]
        legacy = {
            "product_code": parsed.get("product_code"),
            "quantity": parsed.get("quantity"),
            "color": parsed.get("color"),
            "size": parsed.get("size"),
        }
    else:
        # Pydantic model (backward compatibility)
        has_intent = parsed.has_intent
        kind = parsed.kind
        items = [
            {
                "product_code": i.product_code,
                "quantity": i.quantity,
                "color": i.color,
                "size": i.size,
            }
            for i in parsed.items
        ]
        legacy = {
            "product_code": parsed.product_code,
            "quantity": parsed.quantity,
            "color": parsed.color,
            "size": parsed.size,
        }

    if not items and (has_intent or any(v is not None for v in legacy.values())):
        items = [legacy]

    first = items[0] if items else {
        "product_code": None,
        "quantity": None,
        "color": None,
        "size": None,
    }

    return {
        "has_intent": has_intent,
        "kind": kind or ("purchase" if has_intent else "other"),
        "items": items,
        "product_code": first["product_code"],
        "quantity": first["quantity"],
        "color": first["color"],
        "size": first["size"],
    }
