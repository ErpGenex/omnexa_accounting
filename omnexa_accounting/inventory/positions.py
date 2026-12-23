# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""SLE-derived stock positions — balances, values, batch/serial splits.

Every function reads only active (is_cancelled = 0) Stock Ledger Entry
rows. Results are derived projections; the ledger stays the single truth.
"""

from __future__ import annotations

import frappe
from frappe.utils import flt


def _conditions(item: str, warehouse: str | None, company: str | None, extra: str = "") -> tuple[str, list]:
	conditions = ["item = %s", "is_cancelled = 0"]
	params: list = [item]
	if warehouse:
		conditions.append("warehouse = %s")
		params.append(warehouse)
	if company:
		conditions.append("company = %s")
		params.append(company)
	if extra:
		conditions.append(extra)
	return " AND ".join(conditions), params


def default_warehouse(
	company: str,
	activity: str | None = None,
	branch: str | None = None,
) -> str | None:
	"""Deterministic fallback warehouse: active, non-group, prefer Main type.

	When ``activity`` is given, warehouses tagged with a *different* activity
	are excluded (they would fail activity-coherence on save); untagged
	warehouses stay eligible. ``branch`` is only a ranking hint.
	"""
	activity = (activity or "").strip() or None
	branch = (branch or "").strip() or None
	fields = ["name", "warehouse_type"]
	for col in ("activity", "branch"):
		if frappe.db.has_column("Warehouse", col):
			fields.append(col)
	rows = frappe.get_all(
		"Warehouse",
		filters={"company": company, "disabled": 0, "is_group": 0},
		fields=fields,
		order_by="name ASC",
		limit_page_length=50,
	)
	if not rows:
		return None

	def _score(row) -> tuple[int, int, int] | None:
		wh_activity = (row.activity or "").strip()
		if activity:
			if wh_activity and wh_activity != activity:
				return None
			act_score = 0 if wh_activity == activity else 1
		else:
			act_score = 0 if not wh_activity else 1
		wh_branch = (row.branch or "").strip()
		branch_score = 0 if (not branch or not wh_branch or wh_branch == branch) else 1
		main_score = 0 if row.warehouse_type == "Main" else 1
		return (act_score, branch_score, main_score)

	candidates = [(s, r) for r in rows if (s := _score(r)) is not None]
	if not candidates:
		return None
	candidates.sort(key=lambda pair: pair[0])
	return candidates[0][1].name


def net_qty(item: str, warehouse: str | None = None, company: str | None = None) -> float:
	"""Net on-hand quantity for an item (optionally scoped)."""
	where, params = _conditions(item, warehouse, company)
	row = frappe.db.sql(
		f"SELECT COALESCE(SUM(qty_in - qty_out), 0) FROM `tabStock Ledger Entry` WHERE {where}",
		params,
	)[0][0]
	return flt(row)


def net_value(item: str, warehouse: str | None = None, company: str | None = None) -> float:
	"""Net stock value (Σ signed stock_value) for an item.

	Periodic mode stores qty-only SLE rows, so value is derived:
	net_qty × periodic unit rate (standard buying / last valued rate).
	"""
	from omnexa_accounting.inventory import valuation  # lazy: avoids circular import
	if valuation.is_periodic_mode(company):
		qty = net_qty(item, warehouse=warehouse, company=company)
		return flt(qty * valuation.periodic_unit_rate(item, company))
	where, params = _conditions(item, warehouse, company)
	row = frappe.db.sql(
		f"SELECT COALESCE(SUM(stock_value), 0) FROM `tabStock Ledger Entry` WHERE {where}",
		params,
	)[0][0]
	return flt(row)


def qty_by_batch(item: str, warehouse: str, company: str | None = None) -> dict[str, float]:
	"""Net qty per batch for item+warehouse (positive balances only)."""
	where, params = _conditions(item, warehouse, company, "batch_no IS NOT NULL AND batch_no != ''")
	rows = frappe.db.sql(
		f"SELECT batch_no, SUM(qty_in - qty_out) AS qty FROM `tabStock Ledger Entry` "
		f"WHERE {where} GROUP BY batch_no",
		params,
		as_dict=True,
	)
	return {r.batch_no: flt(r.qty) for r in rows if flt(r.qty) > 0}


def qty_by_serial(item: str, warehouse: str, company: str | None = None) -> dict[str, float]:
	"""Net qty per serial for item+warehouse."""
	where, params = _conditions(item, warehouse, company, "serial_no IS NOT NULL AND serial_no != ''")
	rows = frappe.db.sql(
		f"SELECT serial_no, SUM(qty_in - qty_out) AS qty FROM `tabStock Ledger Entry` "
		f"WHERE {where} GROUP BY serial_no",
		params,
		as_dict=True,
	)
	return {r.serial_no: flt(r.qty) for r in rows if flt(r.qty) != 0}


def sle_rows(item: str, warehouse: str | None = None, company: str | None = None,
             posting_date: str | None = None) -> list[dict]:
	"""Chronological active SLE rows for valuation replay (oldest first)."""
	where, params = _conditions(item, warehouse, company)
	if posting_date:
		where += " AND posting_date <= %s"
		params.append(posting_date)
	return frappe.db.sql(
		f"SELECT name, posting_date, voucher_type, voucher_no, item, warehouse, "
		f"qty_in, qty_out, valuation_rate, stock_value, batch_no, serial_no, creation "
		f"FROM `tabStock Ledger Entry` WHERE {where} "
		f"ORDER BY posting_date ASC, creation ASC, name ASC",
		params,
		as_dict=True,
	)
