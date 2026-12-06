# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Document posting (submit) permission — server-side enforcement.

Roles listed in ``POSTING_PRIVILEGED_ROLES`` may always submit. Any other
user needs the ``allow_document_posting`` flag on their User record,
which a manager can grant per-user — satisfying "المحاسب يضيف والمدير
يعتمد ويرحّل، ويمكنه تفويض الترحيل".

Registered as ``before_submit`` doc_events on transactional doctypes so
the check cannot be bypassed via API or direct calls.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt

POSTING_PRIVILEGED_ROLES = frozenset(
	{
		"Administrator",
		"System Manager",
		"Accounts Manager",
		"Finance Group Executive",
		"Finance Accounting Controller",
	}
)


def can_post_documents(user: str | None = None) -> bool:
	user = user or frappe.session.user
	if user == "Administrator":
		return True
	if set(frappe.get_roles(user)) & POSTING_PRIVILEGED_ROLES:
		return True
	return bool(frappe.db.get_value("User", user, "allow_document_posting"))


@frappe.whitelist()
def user_can_post() -> dict:
	return {"can_post": can_post_documents()}


def _doc_amount(doc) -> float:
	"""Best-effort transaction amount for approval-limit checks."""
	for field in (
		"grand_total",
		"paid_amount",
		"capitalization_amount",
		"depreciation_amount",
		"total_amount",
	):
		value = getattr(doc, field, None)
		if value:
			return flt(value)
	if doc.doctype == "Journal Entry" and getattr(doc, "accounts", None):
		return sum(flt(row.debit) for row in doc.accounts)
	return 0.0


def enforce_approval_limits(doc, method: str | None = None) -> None:
	"""Amount-based approval: matching ``Approval Limit`` rows require the
	configured role (in addition to posting permission)."""
	amount = _doc_amount(doc)
	if amount <= 0 or not frappe.db.exists("DocType", "Approval Limit"):
		return
	company = getattr(doc, "company", None)
	rows = frappe.get_all(
		"Approval Limit",
		filters={"document_type": doc.doctype, "is_active": 1},
		fields=["title", "min_amount", "required_role", "company"],
	)
	applicable = [
		r
		for r in rows
		if flt(amount) >= flt(r.min_amount)
		and (not r.company or not company or r.company == company)
	]
	if not applicable:
		return
	top = max(applicable, key=lambda r: flt(r.min_amount))
	roles = set(frappe.get_roles())
	if top.required_role in roles or "System Manager" in roles or frappe.session.user == "Administrator":
		return
	frappe.throw(
		_(
			"This document amount ({0}) meets approval limit '{1}' "
			"which requires the '{2}' role."
		).format(flt(amount), top.title, top.required_role),
		title=_("Approval Limit"),
		exc=frappe.PermissionError,
	)


def enforce_posting_permission(doc, method: str | None = None) -> None:
	"""``before_submit`` hook — block submit without posting rights."""
	if frappe.flags.get("in_auto_posting"):
		return
	if not can_post_documents():
		frappe.throw(
			_(
				"You do not have document posting permission. "
				"Ask a manager to enable 'Posting Permission' on your user."
			),
			title=_("Posting Permission"),
			exc=frappe.PermissionError,
		)
	enforce_approval_limits(doc, method)
