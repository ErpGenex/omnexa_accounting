# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt
"""Unit-aware pricing helpers.

Price precedence (documented for FRAPPE_CUSTOMIZATION_MAP):
1. ``ERPGenex Item Unit.rate`` — explicit price per unit (wins).
2. Item ``standard_selling_rate`` / ``standard_buying_rate`` × conversion factor.
3. 0 when nothing is configured.

Customer/supplier-specific price lists do not exist in this installation
(no Item Price / Price List DocTypes); this engine does not invent one.
"""

from decimal import Decimal

from omnexa_accounting.uom_engine.conversion import (
	ZERO,
	UOMError,
	factor_for,
	get_unit_rows,
	to_decimal,
)


def unit_rate(item, unit, side="sales"):
    """Return the price per ``unit`` for ``item`` as Decimal.

    ``side`` is ``"sales"`` or ``"purchase"``. Falls back to the item's
    standard rate multiplied by the conversion factor when the unit row has
    no explicit ``rate``.
    """
    side = (side or "sales").lower()
    doc = item if hasattr(item, "stock_uom") else None
    rows = get_unit_rows(item)
    row = next((r for r in rows if r["unit"] == (unit or "").strip()), None)
    if row and row.get("rate") is not None:
        return row["rate"]

    if doc is None:
        import frappe

        doc = frappe.get_doc("Item", item)
    base_field = "standard_selling_rate" if side == "sales" else "standard_buying_rate"
    base_rate = to_decimal(doc.get(base_field))
    if base_rate == ZERO:
        return ZERO
    try:
        factor = factor_for(item, unit)
    except UOMError:
        return ZERO
    return base_rate * factor
