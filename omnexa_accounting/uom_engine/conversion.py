# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt
"""Centralized UOM conversion engine.

Core invariant: ``base_qty = entered_qty * conversion_factor``

All arithmetic uses :class:`decimal.Decimal` — never float — so quantities
and prices stay exact. Conversion factors are always relative to the item's
base (stock) UOM.
"""

from decimal import Decimal, InvalidOperation

import frappe

ZERO = Decimal("0")
ONE = Decimal("1")

ROUNDING_MAP = {
	"Half Up": "ROUND_HALF_UP",
	"Half Down": "ROUND_HALF_DOWN",
	"Up": "ROUND_UP",
	"Down": "ROUND_DOWN",
}


class UOMError(Exception):
	"""Raised when a unit cannot be resolved or converted for an item."""


def to_decimal(value):
	"""Coerce int/float/str/Decimal to Decimal without binary float error."""
	if value is None or value == "":
		return ZERO
	if isinstance(value, Decimal):
		return value
	try:
		return Decimal(str(value))
	except (InvalidOperation, ValueError) as exc:
		raise UOMError(f"Invalid decimal value: {value!r}") from exc


def _row_rate(row):
	"""Unit price or None. Empty Currency fields come back as 0.0, which must
	mean 'not set' so pricing can fall back to base rate x factor."""
	value = row.get("rate")
	if value in (None, ""):
		return None
	dec = to_decimal(value)
	return dec if dec != ZERO else None


def _get_item_doc(item):
	if hasattr(item, "item_units") or hasattr(item, "stock_uom"):
		return item
	return frappe.get_doc("Item", item)


def get_unit_rows(item):
	"""Return enabled unit rows for an Item (doc or name) as plain dicts.

	Falls back to a synthetic base-unit row built from ``stock_uom`` when the
	item has no ``item_units`` rows yet (legacy items).
	"""
	doc = _get_item_doc(item)
	rows = []
	for row in doc.get("item_units") or []:
		if not row.get("enabled", 1):
			continue
		rows.append(
			{
				"unit": row.unit,
				"conversion_factor": to_decimal(row.conversion_factor),
				"is_base_unit": bool(row.is_base_unit),
				"allow_purchase": bool(row.allow_purchase),
				"allow_sales": bool(row.allow_sales),
				"is_default_purchase": bool(row.is_default_purchase),
				"is_default_sales": bool(row.is_default_sales),
				"allow_fraction": bool(row.allow_fraction),
				"decimal_precision": int(row.decimal_precision or 0),
				"rounding_method": row.rounding_method or "Half Up",
				"barcode": row.barcode,
				"rate": _row_rate(row),
			}
		)
	if rows:
		return rows
	stock_uom = doc.get("stock_uom")
	if stock_uom:
		return [
			{
				"unit": stock_uom,
				"conversion_factor": ONE,
				"is_base_unit": True,
				"allow_purchase": True,
				"allow_sales": True,
				"is_default_purchase": True,
				"is_default_sales": True,
				"allow_fraction": False,
				"decimal_precision": 0,
				"rounding_method": "Half Up",
				"barcode": None,
				"rate": None,
			}
		]
	return []


def get_base_uom(item):
	"""Base (stock) UOM for the item."""
	doc = _get_item_doc(item)
	for row in get_unit_rows(doc):
		if row["is_base_unit"]:
			return row["unit"]
	return doc.get("stock_uom")


def _find_unit_row(item, unit):
	"""Find the enabled unit row matching ``unit`` (exact match)."""
	unit = (unit or "").strip()
	if not unit:
		return None
	for row in get_unit_rows(item):
		if row["unit"] == unit:
			return row
	return None


def factor_for(item, unit):
	"""Conversion factor for ``unit`` relative to base UOM.

	Returns Decimal(1) when ``unit`` equals the base UOM even if no explicit
	row exists. Raises :class:`UOMError` for unknown units.
	"""
	row = _find_unit_row(item, unit)
	if row:
		return row["conversion_factor"]
	base = get_base_uom(item)
	if base and unit == base:
		return ONE
	raise UOMError(f"Unit '{unit}' is not configured for item '{item}'.")


def to_base_qty(item, qty, unit):
	"""Convert an entered quantity in ``unit`` to base-UOM quantity."""
	return to_decimal(qty) * factor_for(item, unit)


def from_base_qty(item, base_qty, unit):
	"""Convert a base-UOM quantity into ``unit``."""
	factor = factor_for(item, unit)
	if factor == ZERO:
		raise UOMError(f"Unit '{unit}' has a zero conversion factor.")
	return to_decimal(base_qty) / factor


def convert(item, qty, from_unit, to_unit):
	"""Convert ``qty`` from one unit to another via base UOM."""
	base = to_base_qty(item, qty, from_unit)
	return from_base_qty(item, base, to_unit)
