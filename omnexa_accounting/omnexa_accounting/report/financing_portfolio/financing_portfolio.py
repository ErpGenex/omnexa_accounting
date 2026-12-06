# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.utils import flt

from omnexa_core.omnexa_core.utils.report_charts import auto_chart_for_columns


def execute(filters=None):
	filters = frappe._dict(filters or {})
	company = filters.get("company")
	if not company:
		frappe.throw(_("Company filter is required."), title=_("Filters"))

	agreement_filters = {"company": company}
	for f in ("branch", "activity", "project"):
		if filters.get(f):
			agreement_filters[f] = filters[f]

	agreements = frappe.get_all(
		"Financing Agreement",
		filters=agreement_filters,
		fields=[
			"name", "financing_type", "agreement_status", "approved_financing_limit",
			"committed_amount", "disbursed_amount", "outstanding_principal",
			"currency", "effective_date", "maturity_date", "activity", "project",
		],
	)

	stats = {}
	for row in frappe.db.sql(
		"""
		SELECT agreement,
			SUM(CASE WHEN status = 'Disbursed' OR status = 'Completed' THEN amount ELSE 0 END) AS disbursed,
			COUNT(*) AS disbursement_count
		FROM `tabFinancing Disbursement`
		WHERE docstatus = 1 GROUP BY agreement
		""",
		as_dict=True,
	):
		stats.setdefault(row.agreement, {})["disbursed"] = flt(row.disbursed)
		stats[row.agreement]["disbursement_count"] = row.disbursement_count

	for row in frappe.db.sql(
		"""
		SELECT agreement,
			SUM(CASE WHEN status = 'Settled' OR status = 'Completed' THEN principal_amount ELSE 0 END) AS principal_repaid,
			SUM(CASE WHEN status = 'Settled' OR status = 'Completed' THEN profit_amount ELSE 0 END) AS profit_collected,
			COUNT(*) AS repayment_count
		FROM `tabFinancing Repayment`
		WHERE docstatus = 1 GROUP BY agreement
		""",
		as_dict=True,
	):
		stats.setdefault(row.agreement, {}).update(
			{
				"principal_repaid": flt(row.principal_repaid),
				"profit_collected": flt(row.profit_collected),
				"repayment_count": row.repayment_count,
			}
		)

	for row in frappe.db.sql(
		"""
		SELECT agreement, SUM(total_paid) AS profit_paid
		FROM `tabFinancing Profit Distribution`
		WHERE docstatus = 1 AND status = 'Paid' GROUP BY agreement
		""",
		as_dict=True,
	):
		stats.setdefault(row.agreement, {})["profit_paid"] = flt(row.profit_paid)

	data = []
	totals = {
		"approved_financing_limit": 0.0, "committed_amount": 0.0, "disbursed_amount": 0.0,
		"outstanding_principal": 0.0, "principal_repaid": 0.0, "profit_collected": 0.0, "profit_paid": 0.0,
	}
	for a in agreements:
		s = stats.get(a.name, {})
		row = frappe._dict(a)
		row.disbursed_journal = flt(s.get("disbursed"))
		row.principal_repaid = flt(s.get("principal_repaid"))
		row.profit_collected = flt(s.get("profit_collected"))
		row.profit_paid = flt(s.get("profit_paid"))
		row.utilization_percent = (
			flt(a.disbursed_amount) / flt(a.approved_financing_limit) * 100.0
			if flt(a.approved_financing_limit)
			else 0.0
		)
		for k in totals:
			totals[k] += flt(row.get(k) or 0)
		data.append(row)

	columns = [
		{"label": _("Agreement"), "fieldname": "name", "fieldtype": "Link", "options": "Financing Agreement", "width": 170},
		{"label": _("Type"), "fieldname": "financing_type", "fieldtype": "Data", "width": 140},
		{"label": _("Status"), "fieldname": "agreement_status", "fieldtype": "Data", "width": 110},
		{"label": _("Limit"), "fieldname": "approved_financing_limit", "fieldtype": "Currency", "width": 120},
		{"label": _("Committed"), "fieldname": "committed_amount", "fieldtype": "Currency", "width": 120},
		{"label": _("Disbursed"), "fieldname": "disbursed_amount", "fieldtype": "Currency", "width": 120},
		{"label": _("Outstanding Principal"), "fieldname": "outstanding_principal", "fieldtype": "Currency", "width": 140},
		{"label": _("Principal Repaid"), "fieldname": "principal_repaid", "fieldtype": "Currency", "width": 130},
		{"label": _("Profit Collected"), "fieldname": "profit_collected", "fieldtype": "Currency", "width": 130},
		{"label": _("Profit Paid"), "fieldname": "profit_paid", "fieldtype": "Currency", "width": 120},
		{"label": _("Utilization %"), "fieldname": "utilization_percent", "fieldtype": "Percent", "width": 110},
		{"label": _("Activity"), "fieldname": "activity", "fieldtype": "Link", "options": "Activity", "width": 120},
		{"label": _("Project"), "fieldname": "project", "fieldtype": "Link", "options": "Project", "width": 120},
	]
	data.append(frappe._dict({"name": _("TOTAL"), **totals, "utilization_percent": 0}))
	chart = auto_chart_for_columns(data[:-1], columns)
	return columns, data, None, chart
