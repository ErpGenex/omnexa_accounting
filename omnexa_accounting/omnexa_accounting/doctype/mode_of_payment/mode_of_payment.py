# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from omnexa_accounting.utils.enterprise_codes import ensure_invoice_name


class ModeofPayment(Document):

	def autoname(self):
		ensure_invoice_name(self, prefix="MOP-", digits=5)
	def validate(self):
		existing = frappe.db.get_value(
			"Mode of Payment",
			{"company": self.company, "mode_name": self.mode_name
	},
			"name",
		)
		if existing and (not self.name or existing != self.name):
			frappe.throw(_("Mode Name must be unique per company."), title=_("Duplicate"))
