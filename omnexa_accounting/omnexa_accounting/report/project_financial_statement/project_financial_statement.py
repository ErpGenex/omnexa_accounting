# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Per-project financial statement (K3): P&L-style view of JE lines tagged
with a Project (and optionally Activity), plus balance-sheet totals."""

import frappe
from frappe import _
from frappe.utils import flt

from omnexa_core.omnexa_core.utils.report_charts import auto_chart_for_columns


def execute(filters=None):
	filters = frappe._dict(filters or {})
	if not filters.get("company"):
		frappe.throw(_("Company filter is required."), title=_("Filters"))

	conditions = ["je.company = %(company)s", "je.docstatus = 1"]
	params = {"company": filters.company}
	if filters.get("from_date"):
		conditions.append("je.posting_date >= %(from_date)s")
		params["from_date"] = filters.from_date
	if filters.get("to_date"):
		conditions.append("je.posting_date <= %(to_date)s")
		params["to_date"] = filters.to_date
	if filters.get("project"):
		conditions.append("jea.project = %(project)s")
		params["project"] = filters.project
	if filters.get("activity"):
		conditions.append("COALESCE(NULLIF(jea.activity, ''), ga.activity) = %(activity)s")
		params["activity"] = filters.activity

	rows = frappe.db.sql(
		f"""
		SELECT jea.account, ga.account_name, ga.account_class,
			SUM(jea.debit) AS debit, SUM(jea.credit) AS credit
		FROM `tabJournal Entry` je
		INNER JOIN `tabJournal Entry Account` jea ON jea.parent = je.name
		LEFT JOIN `tabChart of Account` ga ON ga.name = jea.account
		WHERE {' AND '.join(conditions)}
		GROUP BY jea.account, ga.account_name, ga.account_class
		ORDER BY ga.account_class, ga.account_name
		""",
		params,
		as_dict=True,
	)

	sections = {"Income": [], "Expense": [], "Asset": [], "Liability": [], "Equity": [], "Other": []}
	totals = {"Income": 0.0, "Expense": 0.0, "Asset": 0.0, "Liability": 0.0, "Equity": 0.0}
	for r in rows:
		cls = (r.account_class or "Other").strip()
		key = cls if cls in sections else "Other"
		net = flt(r.credit) - flt(r.debit) if cls in ("Revenue", "Income", "Liability", "Equity") else flt(r.debit) - flt(r.credit)
		if cls in ("Revenue", "Income"):
			net = flt(r.credit) - flt(r.debit)
			sections["Income"].append((r, net))
			totals["Income"] += net
		elif cls in ("Expense", "Cost of Goods Sold", "Operating Expenses") or "Expense" in cls or "Cost" in cls:
			net = flt(r.debit) - flt(r.credit)
			sections["Expense"].append((r, net))
			totals["Expense"] += net
		elif cls == "Asset":
			net = flt(r.debit) - flt(r.credit)
			sections["Asset"].append((r, net))
			totals["Asset"] += net
		elif cls == "Liability":
			net = flt(r.credit) - flt(r.debit)
			sections["Liability"].append((r, net))
			totals["Liability"] += net
		elif cls == "Equity":
			net = flt(r.credit) - flt(r.debit)
			sections["Equity"].append((r, net))
			totals["Equity"] += net
		else:
			sections["Other"].append((r, flt(r.debit) - flt(r.credit)))

	columns = [
		{"label": _("Account"), "fieldname": "account", "fieldtype": "Link", "options": "Chart of Account", "width": 200},
		{"label": _("Account Name"), "fieldname": "account_name", "fieldtype": "Data", "width": 220},
		{"label": _("Class"), "fieldname": "account_class", "fieldtype": "Data", "width": 110},
		{"label": _("Debit"), "fieldname": "debit", "fieldtype": "Currency", "width": 120},
		{"label": _("Credit"), "fieldtype": "Currency", "fieldname": "credit", "width": 120},
		{"label": _("Net"), "fieldname": "net", "fieldtype": "Currency", "width": 120},
	]

	data = []
	for section in ("Income", "Expense", "Asset", "Liability", "Equity", "Other"):
		items = sections[section]
		if not items:
			continue
		data.append(frappe._dict({"account_name": f"── {section} ──", "debit": "", "credit": "", "net": ""}))
		for r, net in items:
			row = frappe._dict(r)
			row.net = net
			data.append(row)
		data.append(frappe._dict({"account_name": f"{section} Total", "debit": "", "credit": "", "net": totals.get(section, sum(n for _, n in items))}))

	profit = totals["Income"] - totals["Expense"]
	data.append(frappe._dict({"account_name": _("Project Net Result (Income - Expense)"), "debit": "", "credit": "", "net": profit}))

	chart = auto_chart_for_columns(data, columns)
	return columns, data, None, chart
