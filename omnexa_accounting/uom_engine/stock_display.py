# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt
"""Display-only stock decomposition.

The stock ledger always stores base-UOM quantities. This module decomposes a
base quantity into the item's configured units for *display* purposes only —
it never writes to the ledger.

Example: 91 bottles with Carton = 12 bottles → ``7 Carton + 7 Bottle``.
"""

from decimal import ROUND_FLOOR, Decimal

from omnexa_accounting.uom_engine.conversion import get_unit_rows, to_decimal


def decompose_stock(item, base_qty):
    """Decompose a base-UOM quantity into configured units, largest first.

    Returns a list of ``{"qty": Decimal, "unit": str, "base_qty": Decimal}``
    ordered by descending unit size. Integer quantities are used for units
    that do not allow fractions; the remainder falls to smaller units.
    """
    remaining = to_decimal(base_qty)
    if remaining <= 0:
        return []

    rows = [
        r
        for r in get_unit_rows(item)
        if r["conversion_factor"] and r["conversion_factor"] > 0
    ]
    rows.sort(key=lambda r: r["conversion_factor"], reverse=True)

    result = []
    for row in rows:
        factor = row["conversion_factor"]
        if factor <= 0:
            continue
        units_here = remaining / factor
        if row["allow_fraction"]:
            qty = units_here
        else:
            qty = units_here.to_integral_value(rounding=ROUND_FLOOR)
        if qty <= 0:
            continue
        qty_base = qty * factor
        result.append({"qty": qty, "unit": row["unit"], "base_qty": qty_base})
        remaining -= qty_base
        if remaining <= 0:
            break

    # Any tiny remainder (rounding dust) is absorbed into the last entry or
    # reported on the base unit.
    if remaining > 0:
        base_unit = next((r for r in rows if r["is_base_unit"]), rows[-1] if rows else None)
        if base_unit:
            last = next((e for e in result if e["unit"] == base_unit["unit"]), None)
            if last is not None:
                last["qty"] += remaining / base_unit["conversion_factor"]
                last["base_qty"] += remaining
            else:
                result.append(
                    {
                        "qty": remaining / base_unit["conversion_factor"],
                        "unit": base_unit["unit"],
                        "base_qty": remaining,
                    }
                )
    return result


def format_stock(item, base_qty):
    """Human-readable decomposition, e.g. ``'7 Carton + 7 Bottle'``."""
    parts = decompose_stock(item, base_qty)
    if not parts:
        return "0"
    out = []
    for part in parts:
        qty = part["qty"]
        qty_str = format(qty.normalize(), "f") if isinstance(qty, Decimal) else str(qty)
        out.append(f"{qty_str} {part['unit']}")
    return " + ".join(out)
