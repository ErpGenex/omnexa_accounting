# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt


def execute(filters=None):
	filters = frappe._dict(filters or {})
	conditions = ["po.docstatus = 1"]
	params = {}
	if filters.get("company"):
		conditions.append("po.company = %(company)s")
		params["company"] = filters.company
	if filters.get("supplier"):
		conditions.append("po.supplier = %(supplier)s")
		params["supplier"] = filters.supplier

	orders = frappe.db.sql(
		f"""
		SELECT po.name, po.supplier, po.company, po.branch, po.posting_date
		FROM `tabPurchase Order` po
		WHERE {' AND '.join(conditions)}
		ORDER BY po.posting_date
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
		SELECT pi.po_reference AS po, pii.item_code, SUM(pii.qty) AS qty
		FROM `tabPurchase Invoice` pi
		JOIN `tabPurchase Invoice Item` pii ON pii.parent = pi.name
		WHERE pi.docstatus = 1 AND pi.is_return = 0
		  AND pi.po_reference IN ({placeholders})
		GROUP BY pi.po_reference, pii.item_code
		""",
		tuple(order_names),
		as_dict=True,
	)
	inv_map = {}
	for r in invoiced:
		inv_map[(r.po, r.item_code)] = flt(r.qty)

	item_names = _item_names()
	data = []
	for po in orders:
		items = frappe.get_all(
			"Purchase Order Item",
			filters={"parent": po.name},
			fields=["item_code", "qty", "rate", "amount"],
		)
		for it in items:
			billed = inv_map.get((po.name, it.item_code), 0.0)
			remaining = flt(it.qty) - billed
			if remaining <= 0.001:
				continue
			data.append(
				{
					"purchase_order": po.name,
					"supplier": po.supplier,
					"company": po.company,
					"branch": po.branch,
					"order_date": po.posting_date,
					"item_code": it.item_code,
					"item_name": item_names.get(it.item_code),
					"ordered_qty": flt(it.qty),
					"invoiced_qty": billed,
					"remaining_qty": remaining,
					"rate": flt(it.rate),
					"remaining_amount": remaining * flt(it.rate),
				}
			)
	return _columns(), data


def _item_names() -> dict:
	if not frappe.db.exists("DocType", "Item"):
		return {}
	return {r.name: r.item_name for r in frappe.get_all("Item", fields=["name", "item_name"])}


def _columns():
	return [
		{"fieldname": "purchase_order", "label": _("Purchase Order"), "fieldtype": "Link", "options": "Purchase Order", "width": 140},
		{"fieldname": "supplier", "label": _("Supplier"), "fieldtype": "Link", "options": "Supplier", "width": 140},
		{"fieldname": "order_date", "label": _("Order Date"), "fieldtype": "Date", "width": 100},
		{"fieldname": "item_code", "label": _("Item"), "fieldtype": "Data", "width": 140},
		{"fieldname": "item_name", "label": _("Item Name"), "fieldtype": "Data", "width": 180},
		{"fieldname": "ordered_qty", "label": _("Ordered Qty"), "fieldtype": "Float", "width": 100},
		{"fieldname": "invoiced_qty", "label": _("Invoiced Qty"), "fieldtype": "Float", "width": 100},
		{"fieldname": "remaining_qty", "label": _("Remaining Qty"), "fieldtype": "Float", "width": 100},
		{"fieldname": "rate", "label": _("Rate"), "fieldtype": "Currency", "width": 110},
		{"fieldname": "remaining_amount", "label": _("Remaining Amount"), "fieldtype": "Currency", "width": 130},
	]
