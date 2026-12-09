# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document


class AccountType(Document):
	def validate(self):
		self.type_name = (self.type_name or "").strip()
		if not self.type_name:
			frappe.throw(_("Type Name is required."), title=_("Account Type"))
		self._validate_parent()
		self._sync_level()
		self._guard_main_consistency()

	def _validate_parent(self):
		if not self.parent_type:
			return
		if self.parent_type == self.name:
			frappe.throw(_("An account type cannot be its own parent."), title=_("Account Type"))
		parent = frappe.db.get_value(
			"Account Type", self.parent_type, ["is_main", "parent_type"], as_dict=True
		)
		if not parent:
			frappe.throw(_("Parent Type {0} does not exist.").format(self.parent_type))
		if parent.parent_type:
			frappe.throw(
				_("Sub account types can only nest one level under a main type."),
				title=_("Account Type"),
			)

	def _sync_level(self):
		if self.parent_type:
			parent_level = frappe.db.get_value("Account Type", self.parent_type, "level") or 0
			self.level = cint0(parent_level) + 1
		else:
			self.level = 0
		if cint0(self.level) == 0:
			self.is_main = 1
		else:
			self.is_main = 0

	def _guard_main_consistency(self):
		if cint0(self.is_main) and self.parent_type:
			frappe.throw(
				_("A type with a Parent Type cannot be a main type."),
				title=_("Account Type"),
			)

	def on_trash(self):
		used_main = frappe.db.count("Chart of Account", {"main_account_type": self.name})
		used_sub = frappe.db.count("Chart of Account", {"sub_account_type": self.name})
		if used_main or used_sub:
			frappe.throw(
				_("Cannot delete: {0} GL account(s) use this type.").format(used_main + used_sub),
				title=_("Account Type"),
			)
		children = frappe.get_all("Account Type", {"parent_type": self.name}, pluck="name")
		if children:
			frappe.throw(
				_("Cannot delete: sub types exist under this type: {0}").format(", ".join(children)),
				title=_("Account Type"),
			)


def cint0(v) -> int:
	try:
		return int(v or 0)
	except (TypeError, ValueError):
		return 0
