# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import cint

from omnexa_accounting.utils.master_naming import set_name_from_business_code
from omnexa_accounting.utils.supplier_codes import assign_supplier_code_if_missing


class Supplier(Document):
	def autoname(self):
		if self.name or frappe.flags.in_import:
			return
		assign_supplier_code_if_missing(self)
		set_name_from_business_code(self, doctype="Supplier", code_field="supplier_code")

	def before_validate(self):
		assign_supplier_code_if_missing(self)

	def validate(self):
		if cint(self.credit_days) < 0:
			frappe.throw(_("Credit Days cannot be negative."), title=_("Payment Terms"))
		existing = frappe.db.get_value(
			"Supplier",
			{"company": self.company, "supplier_name": self.supplier_name
	},
			"name",
		)
		if existing and (not self.name or existing != self.name):
			frappe.throw(
				_("Supplier Name must be unique per company."),
				title=_("Duplicate"),
			)
		if self.supplier_code:
			existing_code = frappe.db.get_value(
				"Supplier",
				{"company": self.company, "supplier_code": self.supplier_code
	},
				"name",
			)
			if existing_code and existing_code != self.name:
				frappe.throw(
					_("Supplier Code must be unique per company."),
					title=_("Duplicate"),
				)
		for table_field in ("addresses", "contacts", "bank_accounts", "tax_registrations"):
			rows = self.get(table_field) or []
			if sum(1 for r in rows if r.get("is_primary")) > 1:
				frappe.throw(
					_("Only one primary row is allowed in {0}.").format(table_field.replace("_", " ").title()),
					title=_("Validation"),
				)
