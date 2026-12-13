from __future__ import annotations

import frappe
from frappe.utils import flt


def _posting_ref(doctype: str, docname: str) -> str:
	return f"{doctype}:{docname}"


def _find_linked_stock_entry(doctype: str, docname: str, company: str, branch: str | None = None) -> str | None:
	filters = {"company": company, "reference": _posting_ref(doctype, docname)}
	if branch and frappe.get_meta("Stock Entry").has_field("branch"):
		filters["branch"] = branch
	return frappe.db.get_value("Stock Entry", filters, "name")


def _issue_rate(item: str, warehouse: str, company: str, qty: float, fallback: float) -> float:
	"""COGS/valuation rate for outbound stock — engine rate, transaction fallback."""
	from omnexa_accounting.inventory import valuation
	return valuation.issue_rate(item, warehouse, company, qty) or flt(fallback)


def _apply_stock_entry_scope(se, source_doc, warehouse: str) -> None:
	"""Align a generated Stock Entry's org dimensions with its warehouse.

	Stock Entry validation rejects a doc activity that differs from a
	dynamic warehouse activity, and system/static warehouse activities can
	never appear on documents — so the warehouse's dynamic activity wins,
	falling back to the source document's activity. Branch/company already
	come from the source document. Scope guards are bypassed because these
	are system postings triggered by an already-validated invoice.
	"""
	wh_activity = frappe.db.get_value("Warehouse", warehouse, "activity")
	if wh_activity and frappe.db.get_value("Activity", wh_activity, "is_system"):
		wh_activity = None
	if getattr(se, "meta", None) and se.meta.has_field("activity"):
		se.activity = wh_activity or getattr(source_doc, "activity", None) or None
	se.flags.ignore_org_scope = True
	se.flags.ignore_branch_access = True


def _stock_items(rows) -> list[dict]:
	items = []
	for row in rows or []:
		if not row.item:
			continue
		if not frappe.db.get_value("Item", row.item, "is_stock_item"):
			continue
		qty = flt(row.qty)
		if qty <= 0:
			continue
		items.append({
			"item": row.item,
			"item_code": row.item_code,
			"qty": qty,
			"rate": row.rate,
			"batch_no": getattr(row, "batch_no", None),
			"serial_no": getattr(row, "serial_no", None),
		})
	return items


def post_sales_invoice_stock(sales_invoice) -> str | None:
	if not sales_invoice or int(sales_invoice.docstatus or 0) != 1:
		return None
	# DN-linked invoices: the Delivery Note already moved stock at its submit —
	# never issue twice for the same goods.
	if getattr(sales_invoice, "delivery_note", None):
		dn_se = frappe.db.get_value(
			"Stock Entry",
			{"reference": f"Delivery Note:{sales_invoice.delivery_note}", "docstatus": 1},
			"name",
		)
		if dn_se:
			return dn_se
	if not int(getattr(sales_invoice, "update_stock", 0) or 0):
		return None
	warehouse = getattr(sales_invoice, "set_warehouse", None)
	if not warehouse:
		return None
	existing = _find_linked_stock_entry("Sales Invoice", sales_invoice.name, sales_invoice.company, sales_invoice.branch)
	if existing:
		return existing

	items = _stock_items(sales_invoice.get("items"))
	if not items:
		return None

	se = frappe.new_doc("Stock Entry")
	se.company = sales_invoice.company
	if getattr(sales_invoice, "branch", None) and se.meta.has_field("branch"):
		se.branch = sales_invoice.branch
	se.purpose = "Material Issue"
	se.posting_date = sales_invoice.posting_date
	se.reference = _posting_ref("Sales Invoice", sales_invoice.name)
	se.from_warehouse = warehouse
	_apply_stock_entry_scope(se, sales_invoice, warehouse)
	for item in items:
		se.append("items", {
			"item": item["item"],
			"item_code": item["item_code"],
			"s_warehouse": warehouse,
			"qty": item["qty"],
			# COGS must be inventory cost, not the sales price.
			"rate": _issue_rate(item["item"], warehouse, sales_invoice.company, item["qty"], item["rate"]),
		})
	se.insert(ignore_permissions=True)
	se.submit()
	return se.name


def post_delivery_note_stock(delivery_note) -> str | None:
	"""Material Issue at Delivery Note submit — goods leave when delivered."""
	if not delivery_note or int(delivery_note.docstatus or 0) != 1:
		return None
	warehouse = getattr(delivery_note, "warehouse", None)
	if not warehouse:
		return None
	existing = frappe.db.get_value(
		"Stock Entry",
		{"reference": _posting_ref("Delivery Note", delivery_note.name), "docstatus": 1},
		"name",
	)
	if existing:
		return existing

	items = _stock_items(delivery_note.get("items"))
	if not items:
		return None

	se = frappe.new_doc("Stock Entry")
	se.company = delivery_note.company
	if getattr(delivery_note, "branch", None) and se.meta.has_field("branch"):
		se.branch = delivery_note.branch
	se.purpose = "Material Issue"
	se.posting_date = getattr(delivery_note, "posting_date", None) or delivery_note.transaction_date
	se.reference = _posting_ref("Delivery Note", delivery_note.name)
	se.from_warehouse = warehouse
	_apply_stock_entry_scope(se, delivery_note, warehouse)
	for item in items:
		se.append("items", {
			"item": item["item"],
			"item_code": item["item_code"],
			"s_warehouse": warehouse,
			"qty": item["qty"],
			"rate": _issue_rate(item["item"], warehouse, delivery_note.company, item["qty"], item["rate"]),
			"batch_no": item.get("batch_no"),
			"serial_no": item.get("serial_no"),
		})
	se.insert(ignore_permissions=True)
	se.submit()
	return se.name


def cancel_delivery_note_stock(delivery_note) -> str | None:
	se_name = frappe.db.get_value(
		"Stock Entry",
		{"reference": _posting_ref("Delivery Note", delivery_note.name)},
		"name",
	)
	if not se_name:
		return None
	se = frappe.get_doc("Stock Entry", se_name)
	if int(se.docstatus or 0) == 1:
		se.cancel()
	return se_name


def post_purchase_invoice_stock(purchase_invoice) -> str | None:
	if not purchase_invoice or int(purchase_invoice.docstatus or 0) != 1:
		return None
	if not int(getattr(purchase_invoice, "update_stock", 0) or 0):
		return None
	warehouse = getattr(purchase_invoice, "set_warehouse", None)
	if not warehouse:
		return None
	existing = _find_linked_stock_entry(
		"Purchase Invoice", purchase_invoice.name, purchase_invoice.company, purchase_invoice.branch
	)
	if existing:
		return existing

	items = _stock_items(purchase_invoice.get("items"))
	if not items:
		return None

	se = frappe.new_doc("Stock Entry")
	se.company = purchase_invoice.company
	if getattr(purchase_invoice, "branch", None) and se.meta.has_field("branch"):
		se.branch = purchase_invoice.branch
	se.purpose = "Material Receipt"
	se.posting_date = purchase_invoice.posting_date
	se.reference = _posting_ref("Purchase Invoice", purchase_invoice.name)
	se.to_warehouse = warehouse
	_apply_stock_entry_scope(se, purchase_invoice, warehouse)
	for item in items:
		se.append("items", {
			"item": item["item"],
			"item_code": item["item_code"],
			"t_warehouse": warehouse,
			"qty": item["qty"],
			"rate": item["rate"],
			"batch_no": item.get("batch_no"),
			"serial_no": item.get("serial_no"),
		})
	se.insert(ignore_permissions=True)
	se.submit()
	return se.name


def cancel_invoice_stock(doctype: str, docname: str, company: str, branch: str | None = None) -> str | None:
	stock_entry = _find_linked_stock_entry(doctype, docname, company, branch)
	if not stock_entry:
		return None
	doc = frappe.get_doc("Stock Entry", stock_entry)
	if int(doc.docstatus or 0) == 1:
		doc.cancel()
	return stock_entry

