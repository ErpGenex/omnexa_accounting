# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt
"""Barcode resolution across item-level and unit-level barcodes.

Precedence:
1. ``ERPGenex Item Unit.barcode`` — identifies item AND unit.
2. ``Item.barcode`` — identifies item only (base/default unit).
"""

import frappe


def resolve_barcode(code):
    """Resolve a scanned barcode.

    Returns ``{"item": <item name>, "unit": <uom or None>}`` or ``None``.
    Unit-level barcodes win over the item-level barcode.
    """
    code = (code or "").strip()
    if not code:
        return None

    rows = frappe.db.sql(
        """
        SELECT parent, unit
        FROM `tabERPGenex Item Unit`
        WHERE barcode = %s AND enabled = 1
        LIMIT 1
        """,
        code,
    )
    if rows:
        return {"item": rows[0][0], "unit": rows[0][1]}

    item = frappe.db.get_value("Item", {"barcode": code, "disabled": 0}, "name")
    if item:
        return {"item": item, "unit": None}
    return None
