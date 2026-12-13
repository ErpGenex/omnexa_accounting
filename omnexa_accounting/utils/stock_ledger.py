# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Persistent Stock Ledger — immutable movement rows per voucher line.

Every submitted stock voucher writes SLE rows; cancellation flags them
is_cancelled (rows are never deleted → full audit trail).
"""

import frappe
from frappe.utils import flt


def _sle_exists(voucher_type: str, voucher_no: str) -> bool:
	return bool(
		frappe.db.exists(
			"Stock Ledger Entry",
			{"voucher_type": voucher_type, "voucher_no": voucher_no, "is_cancelled": 0},
		)
	)


def _warehouse_activity_map(doc, warehouses) -> dict:
	"""Warehouse -> activity for transfer legs (inter-activity moves).

	System/static activities are filtered out — they can never be stamped on
	transactional rows (Stock Ledger Entry included).
	"""
	result = {}
	for wh in {w for w in warehouses if w}:
		act = frappe.db.get_value("Warehouse", wh, "activity")
		if act and frappe.db.get_value("Activity", act, "is_system"):
			act = None
		result[wh] = act
	return result


def _insert_sle(row: dict) -> None:
	sle = frappe.new_doc("Stock Ledger Entry")
	sle.update(row)
	sle.insert(ignore_permissions=True)


def _is_periodic() -> bool:
	from omnexa_accounting.inventory import settings as inv_settings
	return inv_settings.get_inventory_settings().get("inventory_mode") == "Periodic"


def _outbound_rate(doc, row, qty: float) -> float:
	"""IAS 2 valuation rate for an outbound leg (Issue / Transfer-out).

	Engine order: item valuation_method → Omnexa Stock Settings default.
	Falls back to the transaction rate when no valuation history exists.
	"""
	from omnexa_accounting.inventory import valuation
	source = row.s_warehouse or doc.from_warehouse
	rate = valuation.issue_rate(
		row.item, source, doc.company, qty, getattr(doc, "posting_date", None)
	)
	return rate or flt(row.rate)


def post_stock_entry_ledger(doc) -> int:
	"""Write SLE rows for a submitted Stock Entry. Idempotent per voucher.

	Valuation-aware: outbound legs carry the engine rate (FIFO / weighted
	average / standard cost); transfer-in legs carry the same rate so value
	is preserved across the move. Periodic mode writes quantities only.
	Rows are inserted per voucher line so sequential same-item lines see
	correct running valuation state.
	"""
	if _sle_exists("Stock Entry", doc.name):
		return 0
	periodic = _is_periodic()
	count = 0
	for row in doc.items:
		source = row.s_warehouse or doc.from_warehouse
		target = row.t_warehouse or doc.to_warehouse
		qty = flt(row.qty)
		rate = flt(row.rate)
		base = {
			"posting_date": doc.posting_date,
			"voucher_type": "Stock Entry",
			"voucher_no": doc.name,
			"voucher_detail_no": row.name,
			"item": row.item,
			"item_code": row.item_code,
			"batch_no": row.batch_no,
			"serial_no": row.serial_no,
			"company": doc.company,
			"branch": doc.branch,
			"activity": getattr(doc, "activity", None),
			"project": getattr(row, "project", None) or getattr(doc, "project", None),
			"custodian_type": getattr(doc, "custodian_type", None),
			"custodian": getattr(doc, "custodian", None),
		}
		if doc.purpose == "Material Receipt" and target:
			# Standard-cost items carry inventory at standard rate; the
			# purchase-vs-standard difference is booked as PPV in the JE.
			receipt_rate = rate
			if not periodic:
				from omnexa_accounting.inventory import valuation
				if valuation.valuation_method_for(row.item, doc.company) == valuation.METHOD_STANDARD:
					std = flt(frappe.db.get_value("Item", row.item, "standard_buying_rate") or 0)
					if std > 0:
						receipt_rate = std
			_insert_sle({**base, "warehouse": target, "qty_in": qty, "qty_out": 0,
						 "valuation_rate": 0 if periodic else receipt_rate,
						 "stock_value": 0 if periodic else qty * receipt_rate})
			count += 1
		elif doc.purpose == "Material Issue" and source:
			out_rate = 0 if periodic else _outbound_rate(doc, row, qty)
			_insert_sle({**base, "warehouse": source, "qty_in": 0, "qty_out": qty,
						 "valuation_rate": out_rate, "stock_value": -qty * out_rate})
			count += 1
		elif doc.purpose == "Material Transfer" and source and target:
			out_rate = 0 if periodic else _outbound_rate(doc, row, qty)
			wh_activity = _warehouse_activity_map(doc, (source, target))
			out_activity = wh_activity.get(source) or getattr(doc, "activity", None)
			in_activity = wh_activity.get(target) or getattr(doc, "activity", None)
			_insert_sle({**base, "activity": out_activity, "warehouse": source,
						 "qty_in": 0, "qty_out": qty,
						 "valuation_rate": out_rate, "stock_value": -qty * out_rate,
						 "voucher_detail_no": f"{row.name}:out"})
			_insert_sle({**base, "activity": in_activity, "warehouse": target,
						 "qty_in": qty, "qty_out": 0,
						 "valuation_rate": out_rate, "stock_value": qty * out_rate,
						 "voucher_detail_no": f"{row.name}:in"})
			count += 2
	return count


def cancel_stock_entry_ledger(doc) -> int:
	"""Flag all active SLE rows of a voucher as cancelled."""
	return frappe.db.sql(
		"UPDATE `tabStock Ledger Entry` SET is_cancelled = 1 "
		"WHERE voucher_type = 'Stock Entry' AND voucher_no = %s AND is_cancelled = 0",
		(doc.name,),
	)


def repost_stock_entry_ledger(doc):
	"""Amendment path: cancel old rows then post fresh ones."""
	cancel_stock_entry_ledger(doc)
	return post_stock_entry_ledger(doc)


def get_stock_balance(item: str, warehouse: str, company: str | None = None) -> float:
	"""Net stock qty for item+warehouse from active ledger rows."""
	conditions = ["item = %s", "warehouse = %s", "is_cancelled = 0"]
	params = [item, warehouse]
	if company:
		conditions.append("company = %s")
		params.append(company)
	row = frappe.db.sql(
		"SELECT COALESCE(SUM(qty_in - qty_out), 0) FROM `tabStock Ledger Entry` "
		f"WHERE {' AND '.join(conditions)}",
		params,
	)[0][0]
	return flt(row)


def get_project_stock(project: str, company: str | None = None) -> list:
	"""Per-item/warehouse net qty allocated to a project (T6.3)."""
	conditions = ["project = %s", "is_cancelled = 0"]
	params = [project]
	if company:
		conditions.append("company = %s")
		params.append(company)
	return frappe.db.sql(
		"SELECT item, item_code, warehouse, SUM(qty_in - qty_out) AS qty "
		f"FROM `tabStock Ledger Entry` WHERE {' AND '.join(conditions)} "
		"GROUP BY item, item_code, warehouse HAVING qty <> 0 ORDER BY item, warehouse",
		params,
		as_dict=True,
	)


def get_activity_stock(activity: str, company: str | None = None) -> list:
	"""Per-item/warehouse net qty allocated to an activity (T6.3)."""
	conditions = ["activity = %s", "is_cancelled = 0"]
	params = [activity]
	if company:
		conditions.append("company = %s")
		params.append(company)
	return frappe.db.sql(
		"SELECT item, item_code, warehouse, SUM(qty_in - qty_out) AS qty "
		f"FROM `tabStock Ledger Entry` WHERE {' AND '.join(conditions)} "
		"GROUP BY item, item_code, warehouse HAVING qty <> 0 ORDER BY item, warehouse",
		params,
		as_dict=True,
	)


def get_stock_value(item: str, warehouse: str, company: str | None = None) -> float:
	"""Net stock value for item+warehouse from active ledger rows."""
	conditions = ["item = %s", "warehouse = %s", "is_cancelled = 0"]
	params = [item, warehouse]
	if company:
		conditions.append("company = %s")
		params.append(company)
	row = frappe.db.sql(
		"SELECT COALESCE(SUM(stock_value), 0) FROM `tabStock Ledger Entry` "
		f"WHERE {' AND '.join(conditions)}",
		params,
	)[0][0]
	return flt(row)
