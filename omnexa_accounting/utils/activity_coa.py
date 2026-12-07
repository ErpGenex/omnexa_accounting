# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""T1.7 — activity-scoped CoA subtree convention (Q8: unified CoA + dimensions).

Activities with ``financial_mode = independent`` get a dedicated root node in
the company chart: a group node ``ACT-{activity_code}`` in **Chart of Account**
placed under the company's top-level COA group. All activity-owned leaf
accounts (GL Account) hang beneath it, giving segment-level statements without
a parallel ledger.

Dimension filtering on reports uses ``Journal Entry Account.activity`` with
fallback to ``GL Account.activity`` (see balance_sheet/income_statement/
trial_balance).

COA split note: group/header nodes live in ``Chart of Account``; ``GL Account``
is leaf-only (``parent_account`` links to a COA node).
"""

from __future__ import annotations

import frappe
from frappe import _

ACTIVITY_ROOT_PREFIX = "ACT-"


def activity_root_account_name(activity: str) -> str:
	code = frappe.db.get_value("Activity", activity, "activity_code") or activity
	return f"{ACTIVITY_ROOT_PREFIX}{code}"


def get_activity_root(company: str, activity: str) -> str | None:
	"""Return the activity root Chart of Account name for a company, or None."""
	return frappe.db.get_value(
		"Chart of Account",
		{"company": company, "account_name": activity_root_account_name(activity)},
		"name",
	)


def get_or_create_activity_root(company: str, activity: str, parent_account: str | None = None) -> str:
	"""Idempotently create the ``ACT-{code}`` group root for an activity.

	``parent_account`` is a Chart of Account name; it defaults to the company's
	first top-level COA node (empty parent).
	"""
	if not frappe.db.exists("Activity", activity):
		frappe.throw(_("Unknown Activity: {0}").format(activity), title=_("Activity"))

	existing = get_activity_root(company, activity)
	if existing:
		return existing

	if not parent_account:
		parent_account = frappe.db.get_value(
			"Chart of Account",
			{"company": company, "parent_account": ["in", ("", None)]},
			"name",
			order_by="lft asc",
		)
		if not parent_account:
			parent_account = frappe.db.get_value(
				"Chart of Account", {"company": company}, "name", order_by="lft asc"
			)

	account_name = activity_root_account_name(activity)
	activity_name_en = frappe.db.get_value("Activity", activity, "activity_name_en") or activity
	doc = frappe.get_doc(
		{
			"doctype": "Chart of Account",
			"company": company,
			"account_number": account_name,
			"account_name": account_name,
			"account_name_ar": frappe.db.get_value("Activity", activity, "activity_name_ar") or "",
			"parent_account": parent_account,
			"activity": activity,
			"account_class": "Expense",
			"description": f"Activity root for {activity_name_en} (financial_mode=independent)",
		}
	)
	doc.insert(ignore_permissions=True)
	frappe.db.commit()
	return doc.name


def ensure_roots_for_independent_activities(company: str) -> list[str]:
	"""Create activity roots for every Branch Activity flagged independent."""
	rows = frappe.get_all(
		"Branch Activity",
		filters={"company": company, "financial_mode": "independent", "status": "Active"},
		pluck="activity",
	)
	created = []
	for activity in sorted(set(rows)):
		name = get_or_create_activity_root(company, activity)
		created.append(name)
	return created
