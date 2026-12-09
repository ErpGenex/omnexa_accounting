# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt


class TreasuryAccount(Document):
	def validate(self):
		self._validate_linked_gl()
		self._validate_uniqueness()

	def _validate_linked_gl(self):
		if not self.linked_gl_account:
			frappe.throw(_("Linked GL Account is required."), title=_("Validation"))
		gl = frappe.db.get_value(
			"Chart of Account", self.linked_gl_account,
			["company", "is_group", "is_frozen", "is_cash_account", "is_bank_account"],
			as_dict=True,
		)
		if not gl:
			frappe.throw(_("Linked GL Account {0} does not exist.").format(self.linked_gl_account))
		if gl.company != self.company:
			frappe.throw(_("Linked GL Account must belong to the same company."), title=_("Company"))
		if cint(gl.is_group):
			frappe.throw(_("Linked GL Account must be a posting (non-group) account."), title=_("Validation"))
		if cint(gl.is_frozen):
			frappe.throw(_("Cannot link a frozen GL Account."), title=_("Validation"))
		# cash-like account enforcement: warn-level via flag, hard-block for wrong class
		is_cash_like = cint(gl.is_cash_account) or cint(gl.is_bank_account)
		if not is_cash_like and self.type not in {"Custody", "ProjectCash", "ActivityCash"}:
			frappe.msgprint(
				_("Warning: linked GL Account is not flagged as cash/bank. Verify the mapping."),
				indicator="orange",
				title=_("Treasury"),
			)

	def _validate_uniqueness(self):
		filters = {"linked_gl_account": self.linked_gl_account, "status": ["!=", "Closed"]}
		if self.name:
			filters["name"] = ["!=", self.name]
		if self.linked_gl_account and frappe.db.exists("Treasury Account", filters):
			frappe.throw(
				_("This GL Account is already linked to another open Treasury Account."),
				title=_("Duplicate"),
			)


def cint(v):
	try:
		return int(v or 0)
	except (TypeError, ValueError):
		return 0
