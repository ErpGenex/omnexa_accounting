# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _


def execute(filters=None):
	filters = frappe._dict(filters or {})
	company = filters.get("company")
	branch = filters.get("branch")
	activity = filters.get("activity")

	conditions = ["ta.status != 'Closed'"]
	params = {}
	if company:
		conditions.append("ta.company = %(company)s")
		params["company"] = company
	if branch:
		conditions.append("ta.branch = %(branch)s")
		params["branch"] = branch
	if activity:
		conditions.append("ta.activity = %(activity)s")
		params["activity"] = activity

	rows = frappe.db.sql(
		f"""
		SELECT
			ta.name AS treasury,
			ta.treasury_name,
			ta.type,
			ta.status,
			ta.company,
			ta.branch,
			ta.activity,
			ta.project,
			ta.currency,
			ga.account_number,
			ga.account_name AS gl_account,
			ta.opening_balance,
			ta.max_balance,
			ta.custodian,
			ta.last_reconciled_on,
			COALESCE(tstat.in_transit_amount, 0) AS in_transit_amount,
			COALESCE(tstat.pending_transfers, 0) AS pending_transfers
		FROM `tabTreasury Account` ta
		LEFT JOIN `tabChart of Account` ga ON ga.name = ta.linked_gl_account
		LEFT JOIN (
			SELECT
				destination_treasury AS ta_name,
				SUM(amount) AS in_transit_amount,
				COUNT(*) AS pending_transfers
			FROM `tabTreasury Transfer`
			WHERE status IN ('In Transit', 'Source Disbursement')
			GROUP BY destination_treasury
		) tstat ON tstat.ta_name = ta.name
		WHERE {' AND '.join(conditions)}
		ORDER BY ta.company, ta.branch, ta.treasury_name
		""",
		params,
		as_dict=True,
	)

	data = []
	for r in rows:
		out = dict(r)
		for k, v in list(out.items()):
			if hasattr(v, "strftime"):
				out[k] = str(v)
		data.append(out)

	columns = [
		{"label": _("Treasury"), "fieldname": "treasury", "fieldtype": "Link", "options": "Treasury Account", "width": 140},
		{"label": _("Name"), "fieldname": "treasury_name", "width": 160},
		{"label": _("Type"), "fieldname": "type", "width": 110},
		{"label": _("Status"), "fieldname": "status", "width": 90},
		{"label": _("Company"), "fieldname": "company", "width": 110},
		{"label": _("Branch"), "fieldname": "branch", "width": 110},
		{"label": _("Activity"), "fieldname": "activity", "width": 110},
		{"label": _("Chart of Account"), "fieldname": "gl_account", "width": 160},
		{"label": _("Acct #"), "fieldname": "account_number", "width": 90},
		{"label": _("Currency"), "fieldname": "currency", "width": 80},
		{"label": _("Opening"), "fieldname": "opening_balance", "fieldtype": "Currency", "width": 110},
		{"label": _("Max"), "fieldname": "max_balance", "fieldtype": "Currency", "width": 110},
		{"label": _("In Transit"), "fieldname": "in_transit_amount", "fieldtype": "Currency", "width": 110},
		{"label": _("Pending"), "fieldname": "pending_transfers", "fieldtype": "Int", "width": 80},
		{"label": _("Last Recon"), "fieldname": "last_reconciled_on", "width": 110},
	]
	return columns, data
