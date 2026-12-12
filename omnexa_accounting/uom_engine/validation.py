# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt
"""Server-side validation for item unit configuration and quantities."""

from decimal import Decimal

import frappe
from frappe import _

from omnexa_accounting.uom_engine.conversion import (
	ONE,
	UOMError,
	get_base_uom,
	get_unit_rows,
	to_decimal,
)


def sync_default_uom_links(item_doc):
	"""Keep legacy sales_uom/purchase_uom links aligned with unit defaults.

	Only overrides when the unit table defines an explicit default, so items
	without configured units behave exactly as before.
	"""
	rows = item_doc.get("item_units") or []
	sales_default = next((r.unit for r in rows if r.is_default_sales and r.enabled), None)
	purchase_default = next((r.unit for r in rows if r.is_default_purchase and r.enabled), None)
	if sales_default:
		item_doc.sales_uom = sales_default
	if purchase_default:
		item_doc.purchase_uom = purchase_default


def validate_item_units(item_doc):
	"""Validate the ``item_units`` child table of an Item document.

	Rules:
	- at most one enabled base unit, and it must have factor == 1
	- no duplicate enabled units
	- conversion_factor must be > 0
	- a default purchase/sales unit must allow that purpose
	- at most one default purchase and one default sales unit
	"""
	rows = [r for r in (item_doc.get("item_units") or []) if r.get("enabled", 1)]
	if not rows:
		return

	seen = set()
	base_count = 0
	default_purchase = 0
	default_sales = 0
	item_label = item_doc.name or item_doc.item_code or "Item"

	for row in rows:
		unit = (row.unit or "").strip()
		if not unit:
			frappe.throw(_("Unit is required in the Units table."), title=_("Item Units"))
		if unit in seen:
			frappe.throw(
				_("Duplicate unit '{0}' in Units table.").format(unit),
				title=_("Item Units"),
			)
		seen.add(unit)

		factor = to_decimal(row.conversion_factor)
		if factor <= 0:
			frappe.throw(
				_("Conversion factor for unit '{0}' must be greater than zero.").format(unit),
				title=_("Item Units"),
			)

		if row.is_base_unit:
			base_count += 1
			if factor != ONE:
				frappe.throw(
					_("Base unit '{0}' must have conversion factor 1.").format(unit),
					title=_("Item Units"),
				)

		if row.is_default_purchase:
			default_purchase += 1
			if not row.allow_purchase:
				frappe.throw(
					_("Default purchase unit '{0}' must allow purchase.").format(unit),
					title=_("Item Units"),
				)
		if row.is_default_sales:
			default_sales += 1
			if not row.allow_sales:
				frappe.throw(
					_("Default sales unit '{0}' must allow sales.").format(unit),
					title=_("Item Units"),
				)

	if base_count > 1:
		frappe.throw(
			_("Item '{0}' cannot have more than one base unit.").format(item_label),
			title=_("Item Units"),
		)
	if base_count == 1 and item_doc.stock_uom:
		base_row = next(r for r in rows if r.is_base_unit)
		if base_row.unit != item_doc.stock_uom:
			frappe.throw(
				_("Base unit '{0}' must match Stock UOM '{1}'.").format(
					base_row.unit, item_doc.stock_uom
				),
				title=_("Item Units"),
			)
	if default_purchase > 1 or default_sales > 1:
		frappe.throw(
			_("Only one default purchase and one default sales unit are allowed."),
			title=_("Item Units"),
		)


def assert_unit_allowed(item, unit, purpose):
	"""Ensure ``unit`` is enabled for ``item`` and allowed for ``purpose``.

	``purpose`` is ``"purchase"`` or ``"sales"``. Raises ``frappe.ValidationError``.
	"""
	purpose = (purpose or "").lower()
	flag = "allow_purchase" if purpose == "purchase" else "allow_sales"
	try:
		rows = get_unit_rows(item)
	except Exception:
		rows = []
	row = next((r for r in rows if r["unit"] == (unit or "").strip()), None)
	if not row:
		frappe.throw(
			_("Unit '{0}' is not configured for this item.").format(unit),
			title=_("Unit"),
		)
	if not row.get(flag):
		frappe.throw(
			_("Unit '{0}' is not allowed for {1}.").format(unit, purpose),
			title=_("Unit"),
		)
	return row


def assert_qty_precision(item, unit, qty):
	"""Validate entered quantity against the unit's fraction/precision rules."""
	rows = get_unit_rows(item)
	row = next((r for r in rows if r["unit"] == (unit or "").strip()), None)
	if not row:
		return
	value = to_decimal(qty)
	if not row["allow_fraction"] and value != value.to_integral_value():
		frappe.throw(
			_("Fractional quantity is not allowed for unit '{0}'.").format(unit),
			title=_("Quantity"),
		)
	precision = row["decimal_precision"] or 0
	quant = Decimal("1").scaleb(-precision) if precision else Decimal("1")
	if value != value.quantize(quant):
		frappe.throw(
			_("Quantity exceeds {0} decimal places for unit '{1}'.").format(
				precision, unit
			),
			title=_("Quantity"),
		)
