# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Stock availability helpers — balance minus active reservations."""

from __future__ import annotations

import frappe
from frappe.utils import flt

from omnexa_accounting.inventory import positions


def reserved_qty(item: str, warehouse: str, company: str | None = None) -> float:
	"""Qty currently reserved (Active / Partially Consumed rows)."""
	conditions = [
		"r.parenttype = 'Stock Reservation'",
		"r.item = %s",
		"r.warehouse = %s",
		"sr.status IN ('Active', 'Partially Consumed')",
	]
	params = [item, warehouse]
	if company:
		conditions.append("sr.company = %s")
		params.append(company)
	row = frappe.db.sql(
		f"""SELECT COALESCE(SUM(r.qty - r.consumed_qty - r.released_qty), 0)
		    FROM `tabStock Reservation Item` r
		    JOIN `tabStock Reservation` sr ON sr.name = r.parent
		    WHERE {' AND '.join(conditions)}""",
		params,
	)[0][0]
	return flt(row)


def available_qty(item: str, warehouse: str, company: str | None = None) -> float:
	"""On-hand minus active reservations."""
	return flt(positions.net_qty(item, warehouse=warehouse, company=company)) - reserved_qty(item, warehouse, company)


def _reserved_qty_item(item: str, company: str | None = None) -> float:
	"""All active reserved qty for an item across warehouses."""
	conditions = [
		"r.parenttype = 'Stock Reservation'",
		"r.item = %s",
		"sr.status IN ('Active', 'Partially Consumed')",
	]
	params = [item]
	if company:
		conditions.append("sr.company = %s")
		params.append(company)
	row = frappe.db.sql(
		f"""SELECT COALESCE(SUM(r.qty - r.consumed_qty - r.released_qty), 0)
		    FROM `tabStock Reservation Item` r
		    JOIN `tabStock Reservation` sr ON sr.name = r.parent
		    WHERE {' AND '.join(conditions)}""",
		params,
	)[0][0]
	return flt(row)


def available_for_voucher(item: str, warehouse: str | None, company: str | None) -> float | None:
	"""Availability provider for omnexa_core compliance_guard (via hooks).

	Returns SLE net − active reservations, or None when the ledger tables
	do not exist (inventory app absent) so the caller can fall back.
	"""
	if not frappe.db.has_table("Stock Ledger Entry"):
		return None
	balance = positions.net_qty(item, warehouse=warehouse, company=company)
	if warehouse:
		return flt(balance) - reserved_qty(item, warehouse, company)
	return flt(balance) - _reserved_qty_item(item, company)


def available_qty_map(items: list[dict], company: str | None = None) -> dict:
	"""Batch availability lookup: {(item, warehouse): available}.

	Used by pickers/UIs that need availability for many lines at once.
	"""
	result = {}
	for i in items:
		item, warehouse = i.get("item"), i.get("warehouse")
		if item and warehouse:
			result[(item, warehouse)] = available_qty(item, warehouse, company)
	return result
