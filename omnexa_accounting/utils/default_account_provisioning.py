# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Automatic default-account provisioning for Activities and Projects.

- ``provision_activity_accounts``: on Activity save, ensure the activity's
  ``ACT-{code}`` group root exists in every active company's CoA and that the
  three canonical default accounts (income / expense / COGS) exist beneath it.
  Accounts are created through the normal ``GL Account`` controller, so the
  configured segment numbering engine produces the account number.
- ``resolve_project_default_accounts``: on Project save, fill empty
  ``default_*_account`` fields by inheritance
  ``Project → Activity → Company``. Never creates accounts and never
overwrites an existing value.

Both paths are idempotent: existing accounts are matched by
``(company, activity, parent_account, account_name)`` so re-saving never
duplicates.
"""

from __future__ import annotations

import frappe
from frappe import _

from omnexa_accounting.utils.activity_coa import (
	ACTIVITY_ROOT_PREFIX,
	activity_root_account_name,
	get_or_create_activity_root,
)

# purpose field -> (account_class, canonical account_name)
_ACTIVITY_DEFAULTS: tuple[tuple[str, str, str], ...] = (
	("default_income_account", "Revenue", "Service Revenue"),
	("default_expense_account", "Expense", "Operating Expenses"),
	("default_cogs_account", "Expense", "Cost of Goods Sold"),
)

# Activity default field -> Company default GL field (fallback level)
_COMPANY_FALLBACK_FIELDS: dict[str, str] = {
	"default_income_account": "default_service_revenue_gl",
	"default_expense_account": "default_opex_gl",
	"default_cogs_account": "default_cogs_gl",
}


def _active_companies() -> list[str]:
	return frappe.get_all(
		"Company",
		filters={"status": "Active"},
		pluck="name",
		order_by="name asc",
	)


def _default_company(companies: list[str]) -> str | None:
	preferred = frappe.db.get_single_value("Global Defaults", "default_company")
	if preferred in companies:
		return preferred
	return companies[0] if companies else None


def _find_activity_account(company: str, activity: str, parent: str, name: str) -> str | None:
	return frappe.db.get_value(
		"Chart of Account",
		{
			"company": company,
			"activity": activity,
			"parent_account": parent,
			"account_name": name,
			"is_group": 0,
		},
		"name",
	)


def _ensure_activity_default_account(
	company: str, activity: str, root: str, account_class: str, account_name: str
) -> str:
	"""Return existing or newly created leaf account under the activity root."""
	existing = _find_activity_account(company, activity, root, account_name)
	if existing:
		return existing
	doc = frappe.get_doc(
		{
			"doctype": "Chart of Account",
			"company": company,
			"branch": None,
			"activity": activity,
			"parent_account": root,
			"is_group": 0,
			"account_class": account_class,
			"account_type": account_class,
			"posting_type": "Posting",
			"account_name": account_name,
			"account_name_ar": account_name,
			"allow_direct_posting": 1,
			"description": f"Default {account_class.lower()} account for activity {activity}",
		}
	)
	doc.insert(ignore_permissions=True)
	return doc.name


def provision_activity_accounts(doc, method: str | None = None) -> None:
	"""doc_events ``Activity.on_update`` — idempotent provisioning."""
	if (doc.status or "") != "Active":
		return
	companies = _active_companies()
	if not companies:
		return
	created: dict[str, str] = {}
	for company in companies:
		try:
			root = get_or_create_activity_root(company, doc.name)
		except Exception:
			frappe.log_error(
				frappe.get_traceback(),
				f"provision_activity_accounts: root failed for {doc.name}@{company}",
			)
			continue
		for field, account_class, account_name in _ACTIVITY_DEFAULTS:
			try:
				created.setdefault(field, {})[company] = _ensure_activity_default_account(
					company, doc.name, root, account_class, account_name
				)
			except Exception:
				frappe.log_error(
					frappe.get_traceback(),
					f"provision_activity_accounts: {field} failed for {doc.name}@{company}",
				)
	# Point Activity defaults at the default company's accounts (single-valued
	# fields cannot express per-company values; the accounts themselves carry
	# company+activity so resolution stays correct downstream).
	def_company = _default_company(companies)
	if not def_company:
		return
	updates = {}
	for field, _, _ in _ACTIVITY_DEFAULTS:
		acc = (created.get(field) or {}).get(def_company)
		if acc and not doc.get(field):
			updates[field] = acc
	if updates:
		frappe.db.set_value("Activity", doc.name, updates, update_modified=False)


def _account_belongs_to_company(account: str | None, company: str) -> bool:
	if not account:
		return False
	acc_company = frappe.db.get_value("Chart of Account", account, "company")
	return acc_company == company


def resolve_project_default_accounts(doc, method: str | None = None) -> None:
	"""doc_events ``Project.on_update`` — fill empty default_*_account fields.

	Resolution order per field: Project value (kept) → Activity default →
	Company default. Only fills empty fields; never creates accounts.
	"""
	if not doc.company:
		return
	company = doc.company
	activity = doc.activity
	updates = {}
	for field, _cls, _name in _ACTIVITY_DEFAULTS:
		if doc.get(field):
			continue
		candidate = None
		# 1) activity-level default
		if activity:
			candidate = frappe.db.get_value("Activity", activity, field)
		# 2) company-level default
		if not candidate:
			company_field = _COMPANY_FALLBACK_FIELDS[field]
			candidate = frappe.db.get_value("Company", company, company_field)
		if candidate and _account_belongs_to_company(candidate, company):
			updates[field] = candidate
	if updates:
		frappe.db.set_value("Project", doc.name, updates, update_modified=False)
