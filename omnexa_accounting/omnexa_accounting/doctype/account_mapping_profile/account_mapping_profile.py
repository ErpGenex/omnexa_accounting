# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import getdate, nowdate

SCOPE_DOCTYPE = {
	"Company": "Company",
	"Branch": "Branch",
	"Branch Activity": "Branch Activity",
	"Project": "Project",
	}


class AccountMappingProfile(Document):
	def validate(self):
		self._sync_scope_doctype()
		self._validate_scope_link()
		self._validate_gl_account()
		self._validate_unique_scope_category()

	def _sync_scope_doctype(self):
		self.scope_doctype = SCOPE_DOCTYPE.get(self.scope_type or "")

	def _validate_scope_link(self):
		if not self.scope_link:
			frappe.throw(_("Scope is required."), title=_("Validation"))
		doctype = SCOPE_DOCTYPE.get(self.scope_type)
		if doctype and self.scope_link and not frappe.db.exists(doctype, self.scope_link):
			frappe.throw(_("Scope {0} does not exist.").format(self.scope_link), title=_("Validation"))
		# branch/activity/project must resolve to a company for GL validation
		if self.scope_type in ("Branch", "Branch Activity", "Project"):
			company = frappe.db.get_value(
				{"Branch": "Branch", "Branch Activity": "Branch Activity", "Project": "Project"}[self.scope_type],
				self.scope_link, "company")
			if company and self.gl_account:
				gl_company = frappe.db.get_value("Chart of Account", self.gl_account, "company")
				if gl_company and gl_company != company:
					frappe.throw(_("GL Account company must match the Branch company."), title=_("Validation"))

	def _validate_gl_account(self):
		if not self.gl_account:
			return
		gl = frappe.db.get_value(
			"Chart of Account", self.gl_account, ["company", "is_group", "is_frozen"], as_dict=True
		)
		if not gl:
			frappe.throw(_("GL Account {0} does not exist.").format(self.gl_account))
		if cint(gl.is_group):
			frappe.throw(_("Mapping must point to a posting (non-group) GL Account."))
		if cint(gl.is_frozen):
			frappe.throw(_("Cannot map to a frozen GL Account."))

	def _validate_unique_scope_category(self):
		filters = {
			"scope_type": self.scope_type,
			"scope_link": self.scope_link,
			"category": self.category,
			"status": "Active",
		}
		if self.name:
			filters["name"] = ["!=", self.name]
		if frappe.db.exists("Account Mapping Profile", filters):
			frappe.throw(
				_("An active mapping already exists for this scope and category."),
				title=_("Duplicate"),
			)


def cint(v):
	try:
		return int(v or 0)
	except (TypeError, ValueError):
		return 0
