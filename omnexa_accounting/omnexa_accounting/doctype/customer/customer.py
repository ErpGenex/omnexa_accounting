# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import cint, flt

from omnexa_accounting.utils.customer_codes import assign_customer_code_if_missing
from omnexa_accounting.utils.master_naming import set_name_from_business_code


class Customer(Document):
	def autoname(self):
		if self.name or frappe.flags.in_import:
			return
		assign_customer_code_if_missing(self)
		set_name_from_business_code(self, doctype="Customer", code_field="customer_code")

	def before_validate(self):
		assign_customer_code_if_missing(self)

	def validate(self):
		if flt(self.credit_limit) < 0:
			frappe.throw(_("Credit limit cannot be negative."), title=_("Credit"))
		if cint(self.credit_days) < 0:
			frappe.throw(_("Credit Days cannot be negative."), title=_("Payment Terms"))
		existing = frappe.db.get_value(
			"Customer",
			{"company": self.company, "customer_name": self.customer_name
	},
			"name",
		)
		if existing and (not self.name or existing != self.name):
			frappe.throw(
				_("Customer Name must be unique per company."),
				title=_("Duplicate"),
			)
		if self.customer_code:
			existing_code = frappe.db.get_value(
				"Customer",
				{"company": self.company, "customer_code": self.customer_code
	},
				"name",
			)
			if existing_code and existing_code != self.name:
				frappe.throw(
					_("Customer Code must be unique per company."),
					title=_("Duplicate"),
				)
		for table_field in ("addresses", "contacts", "bank_accounts", "tax_registrations"):
			rows = self.get(table_field) or []
			if sum(1 for r in rows if r.get("is_primary")) > 1:
				frappe.throw(
					_("Only one primary row is allowed in {0}.").format(table_field.replace("_", " ").title()),
					title=_("Validation"),
				)
