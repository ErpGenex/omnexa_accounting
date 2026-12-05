# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.utils import flt


def execute(filters=None):
	filters = frappe._dict(filters or {})
	conditions = ["ict.status IN ('Posted','Partially Settled','Settled')"]
	params = {}
	if filters.get("company"):
		conditions.append("(ict.company = %(company)s OR ict.counterparty_company = %(company)s)")
		params["company"] = filters.company
	if filters.get("counterparty_company"):
		conditions.append("ict.counterparty_company = %(cp)s")
		params["cp"] = filters.counterparty_company
	if filters.get("only_open"):
		conditions.append("(ict.total_amount - ict.settled_amount) > 0.009")

	rows = frappe.db.sql(
		f"""
		SELECT
			ict.name AS transaction,
			ict.transaction_type,
			ict.direction,
			ict.company,
			ict.counterparty_company,
			ict.posting_date,
			ict.total_amount,
			ict.settled_amount,
			(ict.total_amount - ict.settled_amount) AS open_balance,
			ict.fx_difference,
			ict.status,
			ict.journal_entry_primary,
			ict.journal_entry_counterparty,
			ict.last_settlement_date
		FROM `tabIntercompany Transaction` ict
		WHERE {' AND '.join(conditions)}
		ORDER BY ict.posting_date DESC, ict.name DESC
		LIMIT 1000
		""",
		params,
		as_dict=True,
	)
	columns = [
		{"label": _("Transaction"), "fieldname": "transaction", "fieldtype": "Link",
		 "options": "Intercompany Transaction", "width": 160},
		{"label": _("Type"), "fieldname": "transaction_type", "fieldtype": "Data", "width": 120},
		{"label": _("Direction"), "fieldname": "direction", "fieldtype": "Data", "width": 100},
		{"label": _("Company"), "fieldname": "company", "fieldtype": "Link", "options": "Company", "width": 160},
		{"label": _("Counterparty"), "fieldname": "counterparty_company", "fieldtype": "Link",
		 "options": "Company", "width": 160},
		{"label": _("Posting Date"), "fieldname": "posting_date", "fieldtype": "Date", "width": 110},
		{"label": _("Total"), "fieldname": "total_amount", "fieldtype": "Currency", "width": 120},
		{"label": _("Settled"), "fieldname": "settled_amount", "fieldtype": "Currency", "width": 120},
		{"label": _("Open Balance"), "fieldname": "open_balance", "fieldtype": "Currency", "width": 120},
		{"label": _("FX Diff"), "fieldname": "fx_difference", "fieldtype": "Currency", "width": 110},
		{"label": _("Status"), "fieldname": "status", "fieldtype": "Data", "width": 120},
		{"label": _("JE (co)"), "fieldname": "journal_entry_primary", "fieldtype": "Link",
		 "options": "Journal Entry", "width": 140},
		{"label": _("JE (cp)"), "fieldname": "journal_entry_counterparty", "fieldtype": "Link",
		 "options": "Journal Entry", "width": 140},
		{"label": _("Last Settlement"), "fieldname": "last_settlement_date", "fieldtype": "Date", "width": 110},
	]
	return columns, rows, None, None
