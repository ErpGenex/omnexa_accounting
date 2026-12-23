# Copyright (c) 2026, ErpGenEx and contributors
# License: MIT. See license.txt

"""Party pickers for transaction screens.

Customers/Suppliers/Items are shared masters: they must be selectable
regardless of the company/branch/activity tags stored on the master record
(see ``ORG_UNSCOPED_MASTERS`` in omnexa_core.org_scope). Only Projects keep
the company+branch+activity scope filter. The desk-wide PQC chain no longer
filters these masters either, but pickers that need a dedicated search call
these whitelisted helpers instead of the standard search.
"""

from __future__ import annotations

import frappe
from frappe import _


def _scope_company(company: str | None = None) -> str:
	company = (company or "").strip()
	if company:
		return company
	try:
		from omnexa_core.omnexa_core.session_context import get_view_context

		ctx = get_view_context()
		return (ctx.get("company") or "").strip()
	except Exception:
		return ""


@frappe.whitelist()
def search_customers(company: str | None = None, txt: str | None = None, page_length: int = 20):
	"""Customer search for invoice/party pickers.

	Returns ``[{name, customer_name, customer_type}]`` — NOT filtered by
	company/branch/activity (customers are shared masters usable on any
	invoice). ``company`` is accepted for backward compatibility and ignored.
	"""
	if frappe.session.user == "Guest":
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	or_filters = None
	needle = (txt or "").strip()
	if needle:
		or_filters = [
			["name", "like", f"%{needle}%"],
			["customer_name", "like", f"%{needle}%"],
		]
	rows = frappe.get_all(
		"Customer",
		or_filters=or_filters,
		fields=["name", "customer_name", "customer_type"],
		order_by="customer_name asc, name asc",
		limit_page_length=max(1, min(int(page_length or 20), 50)),
	)
	return [
		{
			"name": r.name,
			"customer_name": r.customer_name or r.name,
			"customer_type": r.customer_type,
		}
		for r in rows
	]


@frappe.whitelist()
def search_suppliers(company: str | None = None, txt: str | None = None, page_length: int = 20):
	"""Supplier search for invoice/party pickers.

	Suppliers are shared masters (ORG_UNSCOPED_MASTERS): NOT filtered by
	company/branch/activity. ``company`` is accepted for backward
	compatibility and ignored.
	"""
	if frappe.session.user == "Guest":
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	or_filters = None
	needle = (txt or "").strip()
	if needle:
		or_filters = [
			["name", "like", f"%{needle}%"],
			["supplier_name", "like", f"%{needle}%"],
		]
	rows = frappe.get_all(
		"Supplier",
		or_filters=or_filters,
		fields=["name", "supplier_name", "supplier_group"],
		order_by="supplier_name asc, name asc",
		limit_page_length=max(1, min(int(page_length or 20), 50)),
	)
	return [
		{
			"name": r.name,
			"supplier_name": r.supplier_name or r.name,
			"supplier_group": r.supplier_group,
		}
		for r in rows
	]


@frappe.whitelist()
def get_default_warehouse(
	company: str | None = None,
	activity: str | None = None,
	branch: str | None = None,
):
	"""Default (non-group, prefer Main) warehouse for automatic stock posting.

	``activity``/``branch`` keep the pick coherent with the document's org
	scope — a warehouse tagged with another activity would fail save-time
	activity-coherence validation.
	"""
	company = (company or "").strip() or _scope_company()
	if not company:
		return None
	from omnexa_accounting.inventory.positions import default_warehouse
	return default_warehouse(company, activity=activity, branch=branch)


@frappe.whitelist()
def get_print_format(doctype: str):
	"""Approved print format for a doctype.

	Resolution order: ``ERPGENEX Default - <DocType>`` → ``Omnexa Universal -
	<DocType>`` → ``Standard``. Keeps studio print/preview aligned with the
	system-wide print system instead of hardcoding a format.
	"""
	doctype = (doctype or "").strip()
	if not doctype:
		return "Standard"
	for prefix in ("ERPGENEX Default - ", "Omnexa Universal - "):
		name = f"{prefix}{doctype}"
		if frappe.db.exists("Print Format", name):
			return name
	return "Standard"
