# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""IFRS 18 — Statement of Profit or Loss (readiness).

Classifies P&L accounts into IFRS 18 categories — Operating,
Investing, Financing — using the ``ifrs18_category`` field on Chart
of Account, falling back to ``cash_flow_section`` for investing /
financing classification. Accounts flagged ``MPM`` are presented
as Management-defined Performance Measures. Required IFRS 18
subtotals are shown: operating profit, profit before financing
and income taxes, profit before tax, and profit or loss.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt

from omnexa_accounting.utils.ifrs_disclosure import (
	credit_normal_for,
	gl_movements,
)


def execute(filters=None):
	filters = frappe._dict(filters or {})
	if not filters.get("company"):
		frappe.throw(_("Company filter is required."), title=_("Filters"))
	if not filters.get("from_date") or not filters.get("to_date"):
		frappe.throw(_("From Date and To Date are required."), title=_("Filters"))

	columns = [
		{"label": _("Section"), "fieldname": "section", "fieldtype": "Data", "width": 220
	},
		{"label": _("Category"), "fieldname": "category", "fieldtype": "Data", "width": 130
	},
		{"label": _("Account"), "fieldname": "account", "fieldtype": "Link", "options": "Chart of Account", "width": 160
	},
		{"label": _("Account Name"), "fieldname": "account_name", "fieldtype": "Data", "width": 280
	},
		{"label": _("Amount"), "fieldname": "amount", "fieldtype": "Currency", "width": 150
	},
	]
	data = _build_rows(filters)
	return columns, data


def _category(row) -> str:
	explicit = (row.get("ifrs18_category") or "").strip()
	if explicit:
		return explicit
	cf = (row.get("cash_flow_section") or "").strip()
	if cf == "Investing Activities":
		return "Investing"
	if cf == "Financing Activities":
		return "Financing"
	return "Operating"


def _signed(row) -> float:
	"""P&L-natural sign: revenue/income positive, expenses positive as costs."""
	cn = credit_normal_for(row.get("account_type"))
	dc = flt(row.get("period_dc"))
	return -dc if cn else dc


def _is_tax(row) -> bool:
	name = (row.get("account_name") or "").lower()
	return "income tax" in name or "zakat" in name or (row.get("sub_account_type") or "") in (
		"Tax",
		"Taxes & Zakat",
	)


def _build_rows(filters):
	rows = gl_movements(
		filters,
		extra_where="ga.account_type IN ('Revenue', 'Income', 'Expense') "
		"AND COALESCE(ga.is_group, 0) = 0",
	)

	categories: dict[str, list] = {"Operating": [], "Investing": [], "Financing": [], "MPM": []}
	tax_rows = []
	for row in rows:
		if _is_tax(row):
			tax_rows.append(row)
			continue
		cat = _category(row)
		if cat not in categories:
			cat = "Operating"
		categories[cat].append(row)

	data = [
		{
			"section": _("IFRS 18 — Statement of Profit or Loss"),
			"account_name": _("Categories of income and expenses"),
			"bold": 1,
			"year_header": 1,
		}
	]

	def emit(section_label, cat_rows, subtotal_label=None):
		total = 0.0
		for row in sorted(cat_rows, key=lambda r: r.account_name or ""):
			amt = _signed(row)
			total += amt
			data.append(
				{
					"section": _(section_label),
					"category": cat,
					"account": row.account,
					"account_name": row.account_name,
					"amount": amt,
				}
			)
		if subtotal_label:
			data.append(
				{
					"section": _(section_label),
					"category": cat,
					"account_name": _(subtotal_label),
					"amount": total,
					"bold": 1,
					"is_total_row": 1,
				}
			)
		return total

	# Operating category split: income vs expenses for the operating profit subtotal.
	def split(rows_):
		income = [r for r in rows_ if credit_normal_for(r.get("account_type"))]
		expenses = [r for r in rows_ if not credit_normal_for(r.get("account_type"))]
		return income, expenses

	op_income, op_expenses = split(categories["Operating"])
	op_income_total = emit(_("Operating — income"), op_income)
	op_expense_total = emit(_("Operating — expenses"), op_expenses)
	operating_profit = op_income_total - op_expense_total
	data.append(
		{
			"section": _("Operating profit"),
			"category": "Operating",
			"account_name": _("Operating profit"),
			"amount": operating_profit,
			"bold": 1,
			"is_total_row": 1,
		}
	)

	inv_income, inv_expenses = split(categories["Investing"])
	inv_total = emit(_("Investing — income"), inv_income) - emit(_("Investing — expenses"), inv_expenses)

	fin_income, fin_expenses = split(categories["Financing"])
	fin_income_total = emit(_("Financing — income"), fin_income)
	fin_expense_total = emit(_("Financing — expenses"), fin_expenses)

	profit_before_financing_taxes = operating_profit + inv_total
	data.append(
		{
			"section": _("Profit before financing and income taxes"),
			"account_name": _("Profit before financing and income taxes"),
			"amount": profit_before_financing_taxes,
			"bold": 1,
			"is_total_row": 1,
		}
	)

	profit_before_tax = profit_before_financing_taxes + fin_income_total - fin_expense_total
	data.append(
		{
			"section": _("Profit before tax"),
			"account_name": _("Profit before tax"),
			"amount": profit_before_tax,
			"bold": 1,
			"is_total_row": 1,
		}
	)

	# Income tax line: tax accounts are presented separately per IFRS 18.
	tax_total = 0.0
	for row in tax_rows:
		tax_total += _signed(row)
		data.append(
				{
					"section": _("Income taxes"),
					"category": "Operating",
					"account": row.account,
					"account_name": row.account_name,
					"amount": _signed(row),
				}
			)
	data.append(
		{
			"section": _("Income taxes"),
			"account_name": _("Income tax expense"),
			"amount": tax_total,
			"bold": 1,
			"is_total_row": 1,
		}
	)

	data.append(
		{
			"section": _("Profit or loss"),
			"account_name": _("Profit or loss for the period"),
			"amount": profit_before_tax - tax_total,
			"bold": 1,
			"is_total_row": 1,
		}
	)

	if categories["MPM"]:
		data.append(
			{
				"section": _("Management-defined performance measures"),
				"account_name": _("Subtotals defined by management (IFRS 18.118)"),
				"bold": 1,
				"is_total_row": 1,
			}
		)
		for row in categories["MPM"]:
			data.append(
				{
					"section": _("Management-defined performance measures"),
					"category": "MPM",
					"account": row.account,
					"account_name": row.account_name,
					"amount": _signed(row),
				}
			)

	return data
