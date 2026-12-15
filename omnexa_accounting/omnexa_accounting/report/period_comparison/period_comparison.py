# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.utils import flt, getdate, add_days

from omnexa_accounting.accounting_workspace_api import (
	_je_class_totals,
	_class_balance,
	_cash_bank_split,
	_party_outstanding,
	_inventory_value,
	_period_net_cashflow,
)


def _metrics(company, branch, activity, frm, to):
	"""Core financial metrics for one period — same engine as the dashboard."""
	rev_d, rev_c = _je_class_totals(company, branch, activity, frm, to, "Revenue")
	exp_d, exp_c = _je_class_totals(company, branch, activity, frm, to, "Expense")
	assets = _class_balance(company, branch, activity, "Asset", as_of=to)
	liab = -_class_balance(company, branch, activity, "Liability", as_of=to)
	equity = -_class_balance(company, branch, activity, "Equity", as_of=to)
	cash, bank = _cash_bank_split(company, branch, activity, as_of=to)
	_, debtors = _party_outstanding("Sales Invoice", company, branch, activity, as_of=to)
	_, creditors = _party_outstanding("Purchase Invoice", company, branch, activity, as_of=to)
	inv = _inventory_value(company, branch, activity, as_of=to)
	net_cf = _period_net_cashflow(company, branch, activity, frm, to)
	revenue = rev_c - rev_d
	expenses = exp_d - exp_c
	return {
		"revenue": revenue,
		"expenses": expenses,
		"net_profit": revenue - expenses,
		"total_assets": assets,
		"total_liabilities": liab,
		"total_equity": equity,
		"cash": cash,
		"bank": bank,
		"debtors": debtors or 0,
		"creditors": creditors or 0,
		"inventory": inv or 0,
		"net_cash_flow": net_cf,
	}


_METRIC_LABELS = {
	"revenue": ("Revenue", "الإيرادات"),
	"expenses": ("Expenses", "المصروفات"),
	"net_profit": ("Net Profit", "صافي الربح"),
	"total_assets": ("Total Assets", "إجمالي الأصول"),
	"total_liabilities": ("Total Liabilities", "إجمالي الالتزامات"),
	"total_equity": ("Total Equity", "حقوق الملكية"),
	"cash": ("Cash", "النقدية"),
	"bank": ("Bank", "البنوك"),
	"debtors": ("Trade Receivables", "الذمم المدينة"),
	"creditors": ("Trade Payables", "الذمم الدائنة"),
	"inventory": ("Inventory Value", "قيمة المخزون"),
	"net_cash_flow": ("Net Cash Flow", "صافي التدفق النقدي"),
}


def _default_prev(frm, to):
	"""Equivalent-length window immediately before period 1."""
	span = (getdate(to) - getdate(frm)).days + 1
	prev_to = add_days(getdate(frm), -1)
	prev_from = add_days(prev_to, -(span - 1))
	return prev_from, prev_to


def execute(filters=None):
	filters = frappe._dict(filters or {})
	company = filters.get("company")
	if not company:
		frappe.throw(_("Company is required."), title=_("Filters"))

	p1_from = filters.get("p1_from") or filters.get("from_date")
	p1_to = filters.get("p1_to") or filters.get("to_date")
	if not p1_from or not p1_to:
		frappe.throw(_("Period 1 dates are required."), title=_("Filters"))

	branch = filters.get("branch") or None
	activity = filters.get("activity") or None

	p2_from = filters.get("p2_from")
	p2_to = filters.get("p2_to")
	if p2_from and p2_to:
		pass
	else:
		p2_from, p2_to = _default_prev(p1_from, p1_to)

	m1 = _metrics(company, branch, activity, p1_from, p1_to)
	m2 = _metrics(company, branch, activity, p2_from, p2_to)

	lang_ar = frappe.local.lang == "ar"
	data = []
	for key, (en, ar) in _METRIC_LABELS.items():
		v1, v2 = flt(m1[key]), flt(m2[key])
		diff = v1 - v2
		pct = round((diff / abs(v2)) * 100, 1) if v2 else None
		data.append(
			{
				"metric": ar if lang_ar else en,
				"metric_en": en,
				"period1": v1,
				"period2": v2,
				"difference": diff,
				"difference_pct": pct,
			}
		)
	return columns(p1_from, p1_to, p2_from, p2_to), data


def columns(p1_from, p1_to, p2_from, p2_to):
	return [
		{"fieldname": "metric", "label": _("Metric"), "fieldtype": "Data", "width": 200},
		{"fieldname": "period1", "label": f"{p1_from} ← {p1_to}", "fieldtype": "Currency", "width": 160},
		{"fieldname": "period2", "label": f"{p2_from} ← {p2_to}", "fieldtype": "Currency", "width": 160},
		{"fieldname": "difference", "label": _("Difference"), "fieldtype": "Currency", "width": 140},
		{"fieldname": "difference_pct", "label": _("Change %"), "fieldtype": "Percent", "width": 110},
	]
