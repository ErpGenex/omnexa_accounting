# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""IFRS 16 — Lease disclosures (MVP).

Presents right-of-use assets and lease liabilities from GL accounts
classified as ``ROU Assets`` / ``Lease Liabilities``, with current /
non-current split for liabilities. Maturity analysis requires lease
contract data and is flagged as a manual disclosure.
"""

from __future__ import annotations

import frappe
from frappe import _

from omnexa_accounting.utils.ifrs_disclosure import (
	credit_normal_for,
	gl_movements,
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
		{"label": _("Section"), "fieldname": "section", "fieldtype": "Data", "width": 200
	},
		{"label": _("Account"), "fieldname": "account", "fieldtype": "Link", "options": "Chart of Account", "width": 170
	},
		{"label": _("Account Name"), "fieldname": "account_name", "fieldtype": "Data", "width": 260
	},
		{"label": _("Opening Balance"), "fieldname": "opening_balance", "fieldtype": "Currency", "width": 140
	},
		{"label": _("Additions / New Leases"), "fieldname": "additions", "fieldtype": "Currency", "width": 160
	},
		{"label": _("Depreciation / Payments"), "fieldname": "depreciation", "fieldtype": "Currency", "width": 170
	},
		{"label": _("Other Movements"), "fieldname": "other", "fieldtype": "Currency", "width": 140
	},
		{"label": _("Closing Balance"), "fieldname": "closing_balance", "fieldtype": "Currency", "width": 140
	},
	]
	data = _build_rows(filters)
	return columns, data


def _build_rows(filters):
	rows = gl_movements(
		filters,
		extra_where="ga.sub_account_type IN ('ROU Assets', 'Lease Liabilities') "
		"AND COALESCE(ga.is_group, 0) = 0",
	)

	data = [
		{
			"section": _("IFRS 16 — Leases"),
			"account_name": _("Right-of-use assets and lease liabilities"),
			"bold": 1,
			"year_header": 1,
		}
	]

	tot_rou = [0.0] * 4
	tot_liab = [0.0] * 4
	for row in rows:
		cn = credit_normal_for(row.get("account_type"))
		opening = opening_amount(row, credit_normal=cn)
		closing = signed_balance(row, credit_normal=cn)
		period = period_amount(row, credit_normal=cn)

		# For assets: additions = debit movement; depreciation = credit movement.
		# For liabilities: new leases = credit; payments = debit.
		dc_period = row.period_dc  # debit - credit
		if cn:  # credit-normal (liabilities)
			additions = -dc_period if dc_period < 0 else 0.0
			depreciation = dc_period if dc_period > 0 else 0.0
		else:
			additions = dc_period if dc_period > 0 else 0.0
			depreciation = -dc_period if dc_period < 0 else 0.0
		other = period - additions + depreciation if cn else period - additions + depreciation

		is_rou = (row.get("sub_account_type") or "") == "ROU Assets"
		section = _("Right-of-use assets") if is_rou else _("Lease liabilities")
		if not is_rou:
			name = (row.account_name or "").lower()
			if "current" in name:
				section = _("Lease liabilities — current")
			elif "non-current" in name or "long" in name:
				section = _("Lease liabilities — non-current")

		data.append(
			{
				"section": section,
				"account": row.account,
				"account_name": row.account_name,
				"opening_balance": opening,
				"additions": additions,
				"depreciation": depreciation,
				"other": other,
				"closing_balance": closing,
			}
		)
		t = tot_rou if is_rou else tot_liab
		t[0] += opening
		t[1] += additions
		t[2] += depreciation
		t[3] += closing

	for label, t in (
		(_("Total right-of-use assets"), tot_rou),
		(_("Total lease liabilities"), tot_liab),
	):
		data.append(
			{
				"section": label,
				"account_name": label,
				"opening_balance": t[0],
				"additions": t[1],
				"depreciation": t[2],
				"closing_balance": t[3],
				"bold": 1,
				"is_total_row": 1,
			}
		)

	data.append(
		{
			"section": _("Maturity analysis"),
			"account_name": _(
				"Undiscounted lease payments by maturity (up to 1 year, 1-5 years, "
				"over 5 years) require lease contract data — to be completed "
				"from the lease register."
			),
			"amount": 0,
		}
	)
	data.append(
		{
			"section": _("Interest expense"),
			"account_name": _(
				"Interest on lease liabilities is included in finance costs — "
				"refer to the finance costs note."
			),
			"amount": 0,
		}
	)
	return data
