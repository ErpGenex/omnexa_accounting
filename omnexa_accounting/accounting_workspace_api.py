# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Backend API for the unified Accounting operational workspace page.

Role-aware aggregation only — every figure is computed live from existing
DocTypes; no duplicated business logic.
"""

from __future__ import annotations

import frappe
from frappe import _

_ACCOUNTANT_ROLES = {"Accounts User", "Accounts Manager", "Auditor"}
_MANAGER_ROLES = {"Accounts Manager", "Accounts User", "Auditor", "Company Admin"}


def _roles() -> set[str]:
	return set(frappe.get_roles())


def _can_accountant() -> bool:
	return bool(_roles() & _ACCOUNTANT_ROLES) or "System Manager" in _roles()


def _can_manager() -> bool:
	return bool(_roles() & _MANAGER_ROLES) or "System Manager" in _roles()


def _company(companies: list[str] | None) -> str:
	company = companies[0] if companies else frappe.defaults.get_user_default("Company")
	if not company:
		companies = frappe.get_all("Company", pluck="name", limit=1)
		company = companies[0] if companies else None
	if company and not frappe.db.exists("Company", company):
		company = frappe.get_all("Company", pluck="name", limit=1) or [None]
		company = company[0]
	return company


def _counts(doctype: str, filters: dict | None = None) -> int:
	return frappe.db.count(doctype, filters or {})


@frappe.whitelist()
def get_workspace_context(company: str | None = None) -> dict:
	"""Aggregated live context for the workspace page."""
	frappe.has_permission("Journal Entry", "read", throw=True)
	roles = _roles()
	company = _company([company] if company else None)
	is_manager = _can_manager()
	is_accountant = _can_accountant()

	ctx: dict = {
		"company": company,
		"roles": sorted(roles),
		"is_manager": is_manager,
		"is_accountant": is_accountant,
		"can_setup": "System Manager" in roles or "Company Admin" in roles
			or "Accounts Manager" in roles,
	}

	if not company:
		return ctx

	# --- shared KPI counters ---
	ctx["kpis"] = {
		"gl_accounts": _counts("Chart of Account", {"company": company}),
		"activities": _counts("Activity", {"status": "Active"}),
		"branches": _counts("Branch", {"company": company}),
		"cost_centers": _counts("Cost Center", {"company": company}),
	}

	if not (is_accountant or is_manager):
		return ctx

	# --- JE queue (accountant) ---
	je_filters = {"company": company}
	ctx["je_queue"] = {
		"draft": _counts("Journal Entry", {**je_filters, "docstatus": 0}),
		"submitted": _counts("Journal Entry", {**je_filters, "docstatus": 1}),
		"cancelled": _counts("Journal Entry", {**je_filters, "docstatus": 2}),
	}
	ctx["recent_jes"] = frappe.get_all(
		"Journal Entry",
		filters=je_filters,
		fields=["name", "entry_type", "posting_date", "docstatus", "company", "branch"],
		order_by="modified desc",
		limit=8,
	)

	# --- data-quality queue (accountant) ---
	ctx["data_quality"] = {
		"accounts_missing_class": _counts("Chart of Account",
			{"company": company, "is_group": 0, "account_class": ["in", ["", None]]}),
		"accounts_missing_segment_values": frappe.db.sql(
			"""SELECT COUNT(*) FROM `tabChart of Account`
			   WHERE company=%s AND (segment_values IS NULL OR segment_values='')""",
			(company,),
		)[0][0],
		"activities_without_cost_center": _counts(
			"Activity", {"status": "Active", "cost_center": ["in", ["", None]]}
		),
	}

	if is_manager:
		# --- manager oversight ---
		ctx["approvals"] = {
			"pending_je": ctx["je_queue"]["submitted"],
			"pending_payment": _counts("Payment Entry", {"company": company, "docstatus": 1}),
		}
		# activity-level posting activity (last 90 days) — light aggregate
		ctx["activity_activity"] = frappe.db.sql(
			"""SELECT jea.activity AS activity_code, COUNT(*) AS entries, SUM(jea.debit) AS debit
			   FROM `tabJournal Entry Account` jea
			   JOIN `tabJournal Entry` je ON je.name = jea.parent
			   WHERE je.company=%s AND je.docstatus=1
			     AND jea.activity IS NOT NULL AND jea.activity != ''
			     AND je.posting_date >= DATE_SUB(CURDATE(), INTERVAL 90 DAY)
			   GROUP BY jea.activity
			   ORDER BY debit DESC LIMIT 10""",
			(company,),
			as_dict=True,
		)
		ctx["branch_activity"] = frappe.get_all(
			"Branch Activity",
			filters={"company": company},
			fields=["name", "branch", "activity", "financial_mode", "status"],
			limit=20,
		)

	return ctx
