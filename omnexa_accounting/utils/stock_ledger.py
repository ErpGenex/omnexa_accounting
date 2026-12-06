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
	"""Warehouse -> activity for transfer legs (inter-activity moves)."""
	result = {}
	for wh in {w for w in warehouses if w}:
		result[wh] = frappe.db.get_value("Warehouse", wh, "activity")
	return result


def post_stock_entry_ledger(doc) -> int:
	"""Write SLE rows for a submitted Stock Entry. Idempotent per voucher."""
	if _sle_exists("Stock Entry", doc.name):
		return 0
	rows = []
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
			rows.append({**base, "warehouse": target, "qty_in": qty, "qty_out": 0,
						 "valuation_rate": rate, "stock_value": qty * rate})
		elif doc.purpose == "Material Issue" and source:
			rows.append({**base, "warehouse": source, "qty_in": 0, "qty_out": qty,
						 "valuation_rate": rate, "stock_value": -qty * rate})
		elif doc.purpose == "Material Transfer" and source and target:
			wh_activity = _warehouse_activity_map(doc, (source, target))
			out_activity = wh_activity.get(source) or getattr(doc, "activity", None)
			in_activity = wh_activity.get(target) or getattr(doc, "activity", None)
			rows.append({**base, "activity": out_activity, "warehouse": source,
						 "qty_in": 0, "qty_out": qty,
						 "valuation_rate": rate, "stock_value": -qty * rate,
						 "voucher_detail_no": f"{row.name}:out"})
			rows.append({**base, "activity": in_activity, "warehouse": target,
						 "qty_in": qty, "qty_out": 0,
						 "valuation_rate": rate, "stock_value": qty * rate,
						 "voucher_detail_no": f"{row.name}:in"})
	count = 0
	for r in rows:
		sle = frappe.new_doc("Stock Ledger Entry")
		sle.update(r)
		sle.insert(ignore_permissions=True)
		count += 1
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
