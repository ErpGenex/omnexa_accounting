# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt


def execute(filters=None):
	filters = frappe._dict(filters or {})
	conditions = ["so.docstatus = 1"]
	params = {}
	if filters.get("company"):
		conditions.append("so.company = %(company)s")
		params["company"] = filters.company
	if filters.get("customer"):
		conditions.append("so.customer = %(customer)s")
		params["customer"] = filters.customer

	orders = frappe.db.sql(
		f"""
		SELECT so.name, so.customer, so.company, so.branch, so.transaction_date
		FROM `tabSales Order` so
		WHERE {' AND '.join(conditions)}
		ORDER BY so.transaction_date
		""",
		params,
		as_dict=True,
	)
	if not orders:
		return _columns(), []

	order_names = [o["name"] for o in orders]
	placeholders = ", ".join(["%s"] * len(order_names))
	invoiced = frappe.db.sql(
		f"""
		SELECT si.sales_order AS so, sii.item_code,
		       SUM(sii.qty) AS qty
		FROM `tabSales Invoice` si
		JOIN `tabSales Invoice Item` sii ON sii.parent = si.name
		WHERE si.docstatus = 1 AND si.is_return = 0
		  AND si.sales_order IN ({placeholders})
		GROUP BY si.sales_order, sii.item_code
		""",
		tuple(order_names),
		as_dict=True,
	)
	inv_map = {}
	for r in invoiced:
		inv_map[(r.so, r.item_code)] = flt(r.qty)

	data = []
	for so in orders:
		items = frappe.get_all(
			"Sales Order Item",
			filters={"parent": so.name},
			fields=["item_code", "item_name", "qty", "rate", "amount"],
		)
		for it in items:
			key = (so.name, it.item_code)
			billed = inv_map.get(key, 0.0)
			remaining = flt(it.qty) - billed
			if remaining <= 0.001:
				continue
			data.append(
				{
					"sales_order": so.name,
					"customer": so.customer,
					"company": so.company,
					"branch": so.branch,
					"order_date": so.transaction_date,
					"item_code": it.item_code,
					"item_name": it.item_name,
					"ordered_qty": flt(it.qty),
					"invoiced_qty": billed,
					"remaining_qty": remaining,
					"rate": flt(it.rate),
					"remaining_amount": remaining * flt(it.rate),
				}
			)
	return _columns(), data


def _columns():
	return [
		{"fieldname": "sales_order", "label": _("Sales Order"), "fieldtype": "Link", "options": "Sales Order", "width": 140},
		{"fieldname": "customer", "label": _("Customer"), "fieldtype": "Link", "options": "Customer", "width": 140},
		{"fieldname": "order_date", "label": _("Order Date"), "fieldtype": "Date", "width": 100},
		{"fieldname": "item_code", "label": _("Item"), "fieldtype": "Data", "width": 140},
		{"fieldname": "item_name", "label": _("Item Name"), "fieldtype": "Data", "width": 180},
		{"fieldname": "ordered_qty", "label": _("Ordered Qty"), "fieldtype": "Float", "width": 100},
		{"fieldname": "invoiced_qty", "label": _("Invoiced Qty"), "fieldtype": "Float", "width": 100},
		{"fieldname": "remaining_qty", "label": _("Remaining Qty"), "fieldtype": "Float", "width": 100},
		{"fieldname": "rate", "label": _("Rate"), "fieldtype": "Currency", "width": 110},
		{"fieldname": "remaining_amount", "label": _("Remaining Amount"), "fieldtype": "Currency", "width": 130},
	]
