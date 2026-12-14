# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Shared GL helpers for IFRS disclosure script reports.

All ERPGenex financial activity posts through ``Journal Entry`` /
``Journal Entry Account``. These helpers return per-account
opening / period / closing movements with sign convention
``debit - credit`` (callers flip sign for credit-normal accounts).
"""

from __future__ import annotations

import frappe
from frappe.utils import flt

from omnexa_core.omnexa_core.branch_access import get_allowed_branches


def _base_conditions(filters: frappe._dict) -> tuple[list[str], frappe._dict]:
	conditions = ["je.company = %(company)s", "je.docstatus = 1"]
	params = frappe._dict(filters.copy())

	if filters.get("from_date"):
		conditions.append("je.posting_date >= %(from_date)s")
	if filters.get("to_date"):
		conditions.append("je.posting_date <= %(to_date)s")

	allowed = get_allowed_branches(company=filters.company)
	if allowed is not None:
		if not allowed:
			return ["1 = 0"], params
		params.allowed_branches = tuple(allowed)
		conditions.append("je.branch in %(allowed_branches)s")

	if filters.get("activity"):
		conditions.append("COALESCE(NULLIF(jea.activity, ''), ga.activity) = %(activity)s")
	if filters.get("project"):
		conditions.append("COALESCE(NULLIF(jea.project, ''), '') = %(project)s")

	return conditions, params


def gl_movements(
	filters,
	extra_where: str = "",
	group_fields: str = "",
) -> list[dict]:
	"""Per-account GL movements for the filter period.

	Returns rows with ``opening_dc`` / ``period_dc`` / ``closing_dc``
	(debit-positive). ``opening_dc`` covers posting_date < from_date,
	``period_dc`` the filter range, ``closing_dc`` everything <= to_date.
	"""
	filters = frappe._dict(filters or {})
	conditions, params = _base_conditions(filters)
	if "1 = 0" in conditions:
		return []
	# opening needs dates before the period even when the WHERE clause
	# already restricts to the period — compute via conditional sums instead.
	conditions = [c for c in conditions if "posting_date" not in c]
	if filters.get("to_date"):
		conditions.append("je.posting_date <= %(to_date)s")
	if extra_where:
		conditions.append(f"({extra_where})")

	group_sql = f", {group_fields}" if group_fields else ""
	rows = frappe.db.sql(
		f"""
		SELECT
			jea.account,
			ga.account_name,
			ga.account_name_ar,
			ga.account_type,
			ga.main_account_type,
			ga.sub_account_type,
			ga.pl_bucket,
			ga.cash_flow_section,
			ga.is_group,
			ga.oci_category,
			ga.fair_value_level,
			ga.ifrs18_category,
			ga.is_tax_account{group_sql},
			SUM(CASE WHEN je.posting_date < %(from_date)s THEN jea.debit - jea.credit ELSE 0 END) AS opening_dc,
			SUM(CASE WHEN je.posting_date BETWEEN %(from_date)s AND %(to_date)s THEN jea.debit - jea.credit ELSE 0 END) AS period_dc,
			SUM(jea.debit - jea.credit) AS closing_dc
		FROM `tabJournal Entry` je
		INNER JOIN `tabJournal Entry Account` jea ON jea.parent = je.name
		INNER JOIN `tabChart of Account` ga ON ga.name = jea.account
		WHERE {' AND '.join(conditions)}
		GROUP BY jea.account, ga.account_name{group_sql}
		ORDER BY ga.account_number, ga.account_name
		""",
		params,
		as_dict=True,
	)
	for row in rows:
		for key in ("opening_dc", "period_dc", "closing_dc"):
			row[key] = flt(row.get(key))
	return rows


def signed_balance(row: dict, credit_normal: bool) -> float:
	"""Return balance in the account's natural sign.

	``credit_normal`` accounts (Liability/Equity/Revenue/Income) are
	credit - debit; everything else debit - credit.
	"""
	dc = flt(row.get("closing_dc"))
	return -dc if credit_normal else dc


def period_amount(row: dict, credit_normal: bool) -> float:
	dc = flt(row.get("period_dc"))
	return -dc if credit_normal else dc


def opening_amount(row: dict, credit_normal: bool) -> float:
	dc = flt(row.get("opening_dc"))
	return -dc if credit_normal else dc


def credit_normal_for(account_type: str | None) -> bool:
	return (account_type or "") in ("Liability", "Equity", "Revenue", "Income")


def net_profit_for_period(filters) -> float:
	"""Net profit (revenue - expenses) for the period, debit-positive GL signs."""
	filters = frappe._dict(filters or {})
	conditions, params = _base_conditions(filters)
	if "1 = 0" in conditions:
		return 0.0
	conditions = [c for c in conditions if "posting_date" not in c]
	conditions.append("je.posting_date BETWEEN %(from_date)s AND %(to_date)s")
	conditions.append("ga.account_type IN ('Revenue', 'Income', 'Expense')")
	row = frappe.db.sql(
		f"""
		SELECT
			SUM(CASE WHEN ga.account_type IN ('Revenue', 'Income') THEN jea.credit - jea.debit ELSE 0 END) AS revenue,
			SUM(CASE WHEN ga.account_type = 'Expense' THEN jea.debit - jea.credit ELSE 0 END) AS expenses
		FROM `tabJournal Entry` je
		INNER JOIN `tabJournal Entry Account` jea ON jea.parent = je.name
		INNER JOIN `tabChart of Account` ga ON ga.name = jea.account
		WHERE {' AND '.join(conditions)}
		""",
		params,
		as_dict=True,
	)
	if not row:
		return 0.0
	return flt(row[0].revenue) - flt(row[0].expenses)
