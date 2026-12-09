# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from omnexa_accounting.utils.enterprise_codes import ensure_invoice_name


class PipelineLead(Document):

	def autoname(self):
		ensure_invoice_name(self, prefix="PIPEL-", digits=5)
	def validate(self):
		if self.customer and frappe.db.get_value("Customer", self.customer, "company") != self.company:
			frappe.throw(_("Customer belongs to a different company."), title=_("Lead"))
