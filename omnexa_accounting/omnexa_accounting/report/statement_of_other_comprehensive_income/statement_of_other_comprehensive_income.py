# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""IAS 1 — Statement of Other Comprehensive Income.

OCI items are equity movements outside share capital and retained
earnings. Accounts are grouped by the ``oci_category`` custom field
("Will not be reclassified" / "May be reclassified"); equity leaf
accounts without the field fall into an unclassified bucket so the
statement still ties to the Statement of Changes in Equity.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt

from omnexa_accounting.utils.ifrs_disclosure import (
	gl_movements,
	net_profit_for_period,
	opening_amount,
	period_amount,
	signed_balance,
)

_EXCLUDED_SUB_TYPES = ("Share Capital", "Retained Earnings", "Header")


def execute(filters=None):
	filters = frappe._dict(filters or {})
	if not filters.get("company"):
		frappe.throw(_("Company filter is required."), title=_("Filters"))
	if not filters.get("from_date") or not filters.get("to_date"):
		frappe.throw(_("From Date and To Date are required."), title=_("Filters"))

	columns = [
		{"label": _("Section"), "fieldname": "section", "fieldtype": "Data", "width": 240
	},
		{"label": _("Account"), "fieldname": "account", "fieldtype": "Link", "options": "Chart of Account", "width": 160
	},
		{"label": _("Account Name"), "fieldname": "account_name", "fieldtype": "Data", "width": 240
	},
		{"label": _("Opening OCI"), "fieldname": "opening_balance", "fieldtype": "Currency", "width": 140
	},
		{"label": _("OCI in Period"), "fieldname": "period_movement", "fieldtype": "Currency", "width": 140
	},
		{"label": _("Closing OCI"), "fieldname": "closing_balance", "fieldtype": "Currency", "width": 140
	},
	]
	data = _build_rows(filters)
	return columns, data


def _oci_section(row) -> str:
	cat = (row.get("oci_category") or "").strip()
	if cat == "Will not be reclassified to profit or loss":
		return _("Items that will not be reclassified to profit or loss")
	if cat == "May be reclassified to profit or loss":
		return _("Items that may be reclassified to profit or loss")
	return _("Other comprehensive income (unclassified)")


def _is_oci_candidate(row) -> bool:
	if (row.get("account_type") or "") != "Equity":
		return False
	if flt(row.get("is_group")):
		return False
	sub = (row.get("sub_account_type") or "").strip()
	return sub not in _EXCLUDED_SUB_TYPES


def _build_rows(filters):
	rows = gl_movements(
		filters,
		extra_where="ga.account_type = 'Equity' AND COALESCE(ga.is_group, 0) = 0",
	)
	oci_rows = [r for r in rows if _is_oci_candidate(r) and (flt(r.period_dc) or flt(r.opening_dc) or flt(r.closing_dc))]

	data = [
		{
			"section": _("Statement of Other Comprehensive Income"),
			"account_name": _("Other comprehensive income for the period"),
			"bold": 1,
			"year_header": 1,
	}
	]

	tot_open = tot_move = tot_close = 0.0
	for row in sorted(oci_rows, key=lambda r: (_oci_section(r), r.account_name or "")):
		opening = opening_amount(row, credit_normal=True)
		movement = period_amount(row, credit_normal=True)
		closing = signed_balance(row, credit_normal=True)
		tot_open += opening
		tot_move += movement
		tot_close += closing
		data.append(
			{
				"section": _oci_section(row),
				"account": row.account,
				"account_name": row.account_name,
				"opening_balance": opening,
				"period_movement": movement,
				"closing_balance": closing,
		}
		)

	data.append(
		{
			"section": _("Total other comprehensive income"),
			"account_name": _("Total OCI in period"),
			"period_movement": tot_move,
			"bold": 1,
			"is_total_row": 1,
		}
	)
	data.append(
		{
			"section": _("Total other comprehensive income"),
			"account_name": _("Total opening OCI"),
			"opening_balance": tot_open,
			"bold": 1,
			"is_total_row": 1,
		}
	)
	data.append(
		{
			"section": _("Total other comprehensive income"),
			"account_name": _("Total closing OCI"),
			"closing_balance": tot_close,
			"bold": 1,
			"is_total_row": 1,
		}
	)

	net_profit = net_profit_for_period(filters)
	data.append(
		{
			"section": _("Total comprehensive income"),
			"account_name": _("Profit or loss for the period"),
			"period_movement": net_profit,
			"bold": 1,
			"is_total_row": 1,
		}
	)
	data.append(
		{
			"section": _("Total comprehensive income"),
			"account_name": _("Total comprehensive income for the period"),
			"period_movement": tot_move + net_profit,
			"bold": 1,
			"is_total_row": 1,
		}
	)
	return data
