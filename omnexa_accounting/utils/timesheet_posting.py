# Copyright (c) 2026, Omnexa and contributors
# License: MIT

"""Timesheet Entry -> Journal Entry labor cost posting.

On submit: Dr labor expense account / Cr Payroll Payables, stamped with
project/cost_center dims resolved from the linked Project Contract.
On cancel: cancels the posted JE. Idempotent via reference lookup.
"""

from __future__ import annotations

import frappe
from frappe.utils import flt

REFERENCE_PREFIX = "Timesheet Entry:"


def _find_gl(company: str, name_like: str) -> str | None:
	return frappe.db.get_value(
		"Chart of Account",
		{"company": company, "is_group": 0, "account_name": ["like", f"%{name_like}%"]},
		"name",
	)


def _resolve_project(ts) -> str | None:
	contract = getattr(ts, "project_contract", None)
	if contract and frappe.db.exists("Project Contract", contract):
		return frappe.db.get_value("Project Contract", contract, "project")
	return None


def _labor_amount(ts) -> float:
	amount = flt(getattr(ts, "cost_amount", 0))
	if amount <= 0:
		amount = flt(getattr(ts, "hours", 0)) * flt(getattr(ts, "cost_rate", 0))
	return amount


def post_timesheet_gl(ts) -> str | None:
	"""Create JE for labor cost. Returns JE name or None."""
	amount = _labor_amount(ts)
	if amount <= 0:
		return None
	company = ts.company
	expense_gl = _find_gl(company, "Direct Labor") or _find_gl(company, "Labor")
	payable_gl = _find_gl(company, "Payroll Payables") or _find_gl(company, "Payroll")
	if not (expense_gl and payable_gl):
		frappe.log_error(
			f"Timesheet GL posting skipped: missing accounts company={company} "
			f"expense={expense_gl} payable={payable_gl} ts={ts.name}",
			"Omnexa Posting: Timesheet defaults missing",
		)
		return None

	reference = f"{REFERENCE_PREFIX}{ts.name}"
	existing = frappe.db.get_value(
		"Journal Entry", {"company": company, "reference": reference, "docstatus": ["<", 2]}, "name"
	)
	if existing:
		return existing

	dims = {"activity": getattr(ts, "activity", None)}
	project = _resolve_project(ts)
	if project:
		dims["project"] = project
	if getattr(ts, "cost_center", None):
		dims["cost_center"] = ts.cost_center

	je = frappe.new_doc("Journal Entry")
	je.company = company
	if getattr(ts, "branch", None) and je.meta.has_field("branch"):
		je.branch = ts.branch
	je.posting_date = ts.posting_date or frappe.utils.today()
	je.reference = reference
	je.user_remark = f"Labor cost — {getattr(ts, 'task_title', '') or ts.name} ({flt(ts.hours)}h)"
	je.append("accounts", {"account": expense_gl, "debit": amount, "credit": 0, **dims})
	je.append("accounts", {"account": payable_gl, "debit": 0, "credit": amount, **dims})
	je.flags.in_auto_posting = True
	je.insert(ignore_permissions=True)
	je.submit()
	return je.name


def cancel_timesheet_gl(ts) -> None:
	reference = f"{REFERENCE_PREFIX}{ts.name}"
	je_name = frappe.db.get_value(
		"Journal Entry", {"company": ts.company, "reference": reference, "docstatus": 1}, "name"
	)
	if not je_name:
		return
	je = frappe.get_doc("Journal Entry", je_name)
	je.flags.ignore_permissions = True
	je.cancel()
