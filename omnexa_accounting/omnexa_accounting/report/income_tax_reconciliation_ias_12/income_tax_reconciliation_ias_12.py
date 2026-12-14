# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""IAS 12 — Income Tax reconciliation disclosure (MVP).

Reconciles accounting profit before tax to the income tax expense
recognised in the period, and summarises current vs deferred tax
balances from tax-flagged GL accounts. VAT accounts are excluded —
this note covers income tax / zakat only.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt

from omnexa_accounting.utils.ifrs_disclosure import (
	credit_normal_for,
	gl_movements,
	net_profit_for_period,
	opening_amount,
	period_amount,
	signed_balance,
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
		{"label": _("Item"), "fieldname": "account_name", "fieldtype": "Data", "width": 300
	},
		{"label": _("Reference"), "fieldname": "account", "fieldtype": "Data", "width": 160
	},
		{"label": _("Amount"), "fieldname": "amount", "fieldtype": "Currency", "width": 150
	},
	]
	data = _build_rows(filters)
	return columns, data


def _is_income_tax_account(row) -> bool:
	"""Income tax / zakat accounts — excludes VAT and other indirect taxes."""
	name = (row.get("account_name") or "").lower()
	sub = (row.get("sub_account_type") or "")
	if sub in ("Output VAT Payable", "Input VAT Recoverable"):
		return False
	if any(k in name for k in ("income tax", "corporation tax", "zakat", "withholding tax")):
		return True
	return sub in ("Tax", "Taxes & Zakat") and "vat" not in name


def _build_rows(filters):
	data = [
		{
			"section": _("IAS 12 — Income Tax"),
			"account_name": _("Income tax expense reconciliation"),
			"bold": 1,
			"year_header": 1,
		}
	]

	profit = net_profit_for_period(filters)
	data.append(
		{
			"section": _("Reconciliation"),
			"account_name": _("Profit or loss before income tax"),
			"amount": profit,
		}
	)

	rows = gl_movements(
		filters,
		extra_where="(ga.is_tax_account = 1 OR ga.sub_account_type IN ('Tax', 'Taxes & Zakat')) "
		"AND ga.account_type IN ('Expense', 'Asset', 'Liability')",
	)
	tax_rows = [r for r in rows if _is_income_tax_account(r)]

	current_tax = 0.0
	deferred_tax = 0.0
	for row in tax_rows:
		cn = credit_normal_for(row.get("account_type"))
		movement = period_amount(row, credit_normal=cn)
		closing = signed_balance(row, credit_normal=cn)
		is_expense = (row.get("account_type") or "") == "Expense"
		if is_expense:
			current_tax += movement
			kind = _("Current tax expense")
		else:
			deferred_tax += closing
			kind = _("Deferred tax balance")
		data.append(
			{
				"section": _("Tax accounts"),
				"account_name": f"{row.account_name} — {kind}",
				"account": row.account,
				"amount": movement if is_expense else closing,
			}
		)

	data.append(
		{
			"section": _("Reconciliation"),
			"account_name": _("Income tax expense recognised in profit or loss"),
			"amount": current_tax,
			"bold": 1,
			"is_total_row": 1,
		}
	)
	data.append(
		{
			"section": _("Reconciliation"),
			"account_name": _("Deferred tax balances (asset/liability)"),
			"amount": deferred_tax,
			"bold": 1,
			"is_total_row": 1,
		}
	)
	etr = (current_tax / profit * 100) if profit else 0.0
	data.append(
		{
			"section": _("Reconciliation"),
			"account_name": _("Effective tax rate (%)"),
			"amount": round(etr, 2),
		}
	)
	data.append(
		{
			"section": _("Notes"),
			"account_name": _(
				"Tax amounts are derived from GL accounts flagged as tax accounts. "
				"Deferred tax recognition and disclosure of temporary differences "
				"should be completed by the tax advisor per jurisdiction."
			),
			"amount": 0,
		}
	)
	return data
