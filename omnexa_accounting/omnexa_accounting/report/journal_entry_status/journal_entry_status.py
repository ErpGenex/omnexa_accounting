# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.utils import flt

from omnexa_core.omnexa_core.branch_access import get_allowed_branches

_DOCSTATUS = {0: "Draft", 1: "Submitted", 2: "Cancelled"}


def execute(filters=None):
	filters = frappe._dict(filters or {})
	company = filters.get("company")
	if not company:
		frappe.throw(_("Company is required."), title=_("Filters"))

	conditions = ["je.company = %(company)s"]
	params = {"company": company}
	if filters.get("from_date"):
		conditions.append("je.posting_date >= %(from_date)s")
	if filters.get("to_date"):
		conditions.append("je.posting_date <= %(to_date)s")
	if filters.get("branch"):
		conditions.append("je.branch = %(branch)s")
	if filters.get("activity"):
		conditions.append("je.activity = %(activity)s")
	if filters.get("entry_type"):
		conditions.append("je.entry_type = %(entry_type)s")

	docstatus = filters.get("docstatus")
	if docstatus in ("Draft", "Submitted", "Cancelled"):
		conditions.append("je.docstatus = %(docstatus)s")
		params["docstatus"] = {"Draft": 0, "Submitted": 1, "Cancelled": 2}[docstatus]

	allowed = get_allowed_branches(company=company)
	if allowed is not None:
		if not allowed:
			return columns(), []
		params["allowed_branches"] = tuple(allowed)
		conditions.append("je.branch in %(allowed_branches)s")

	rows = frappe.db.sql(
		f"""
		SELECT
			je.name AS voucher,
			je.posting_date,
			je.company,
			je.branch,
			je.activity,
			je.entry_type,
			je.reference,
			je.external_reference,
			je.remarks,
			je.docstatus,
			je.workflow_state,
			je.owner,
			je.creation,
			COALESCE(t.total_debit, 0) AS total_debit,
			COALESCE(t.n_lines, 0) AS line_count
		FROM `tabJournal Entry` je
		LEFT JOIN (
			SELECT parent, SUM(debit) total_debit, COUNT(*) AS n_lines
			FROM `tabJournal Entry Account` GROUP BY parent
		) t ON t.parent = je.name
		WHERE {' AND '.join(conditions)}
		ORDER BY je.posting_date DESC, je.name DESC
		LIMIT 5000
		""",
		params,
		as_dict=True,
	)

	data = []
	for r in rows:
		data.append(
			{
				**r,
				"status": _DOCSTATUS.get(r.docstatus, str(r.docstatus)),
				"total_debit": flt(r.total_debit),
				"line_count": int(r.line_count or 0),
			}
		)
	return columns(), data


def columns():
	return [
		{"fieldname": "voucher", "label": _("Journal Entry"), "fieldtype": "Link", "options": "Journal Entry", "width": 170},
		{"fieldname": "posting_date", "label": _("Date"), "fieldtype": "Date", "width": 100},
		{"fieldname": "company", "label": _("Company"), "fieldtype": "Link", "options": "Company", "width": 130},
		{"fieldname": "branch", "label": _("Branch"), "fieldtype": "Link", "options": "Branch", "width": 120},
		{"fieldname": "activity", "label": _("Activity"), "fieldtype": "Link", "options": "Activity", "width": 120},
		{"fieldname": "entry_type", "label": _("Entry Type"), "fieldtype": "Data", "width": 110},
		{"fieldname": "reference", "label": _("Reference"), "fieldtype": "Data", "width": 130},
		{"fieldname": "external_reference", "label": _("External Ref"), "fieldtype": "Data", "width": 130},
		{"fieldname": "remarks", "label": _("Remarks"), "fieldtype": "Text", "width": 220},
		{"fieldname": "total_debit", "label": _("Total Debit"), "fieldtype": "Currency", "width": 130},
		{"fieldname": "line_count", "label": _("Lines"), "fieldtype": "Int", "width": 70},
		{"fieldname": "status", "label": _("Status"), "fieldtype": "Data", "width": 100},
		{"fieldname": "workflow_state", "label": _("Workflow"), "fieldtype": "Data", "width": 110},
		{"fieldname": "owner", "label": _("Created By"), "fieldtype": "Data", "width": 110},
		{"fieldname": "creation", "label": _("Created On"), "fieldtype": "Datetime", "width": 140},
	]
