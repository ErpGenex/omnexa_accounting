# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt, today


def execute(filters=None):
	filters = frappe._dict(filters or {})
	as_on = filters.get("as_on_date") or today()
	conditions = [
		"si.docstatus = 1",
		"si.outstanding_amount > 0.01",
		"COALESCE(si.due_date, si.posting_date) < %(as_on)s",
	]
	params = {"as_on": as_on}
	if filters.get("company"):
		conditions.append("si.company = %(company)s")
		params["company"] = filters.company
	if filters.get("customer"):
		conditions.append("si.customer = %(customer)s")
		params["customer"] = filters.customer

	rows = frappe.db.sql(
		f"""
		SELECT si.name, si.customer, si.company, si.posting_date, si.due_date,
		       si.grand_total, si.outstanding_amount, si.currency
		FROM `tabSales Invoice` si
		WHERE {' AND '.join(conditions)}
		ORDER BY COALESCE(si.due_date, si.posting_date)
		""",
		params,
		as_dict=True,
	)

	data = []
	for r in rows:
		due = r.due_date or r.posting_date
		data.append(
			{
				"sales_invoice": r.name,
				"customer": r.customer,
				"company": r.company,
				"posting_date": r.posting_date,
				"due_date": due,
				"grand_total": flt(r.grand_total),
				"outstanding_amount": flt(r.outstanding_amount),
				"days_overdue": (frappe.utils.date_diff(as_on, due)),
				"currency": r.currency,
			}
		)
	return _columns(), data


def _columns():
	return [
		{"fieldname": "sales_invoice", "label": _("Sales Invoice"), "fieldtype": "Link", "options": "Sales Invoice", "width": 140},
		{"fieldname": "customer", "label": _("Customer"), "fieldtype": "Link", "options": "Customer", "width": 140},
		{"fieldname": "posting_date", "label": _("Posting Date"), "fieldtype": "Date", "width": 100},
		{"fieldname": "due_date", "label": _("Due Date"), "fieldtype": "Date", "width": 100},
		{"fieldname": "grand_total", "label": _("Grand Total"), "fieldtype": "Currency", "width": 120},
		{"fieldname": "outstanding_amount", "label": _("Outstanding"), "fieldtype": "Currency", "width": 120},
		{"fieldname": "days_overdue", "label": _("Days Overdue"), "fieldtype": "Int", "width": 100},
		{"fieldname": "currency", "label": _("Currency"), "fieldtype": "Link", "options": "Currency", "width": 80},
	]
