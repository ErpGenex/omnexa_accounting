# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe.model.document import Document
from omnexa_accounting.utils.enterprise_codes import ensure_invoice_name


class ApprovalLimit(Document):

	def autoname(self):
		ensure_invoice_name(self, prefix="APL-", digits=5)
	pass
