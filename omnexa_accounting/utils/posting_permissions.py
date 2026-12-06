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


def enforce_posting_permission(doc, method: str | None = None) -> None:
	"""``before_submit`` hook — block submit without posting rights."""
	if frappe.flags.get("in_auto_posting"):
		return
	if can_post_documents():
		return
	frappe.throw(
		_(
			"You do not have document posting permission. "
			"Ask a manager to enable 'Posting Permission' on your user."
		),
		title=_("Posting Permission"),
		exc=frappe.PermissionError,
	)
