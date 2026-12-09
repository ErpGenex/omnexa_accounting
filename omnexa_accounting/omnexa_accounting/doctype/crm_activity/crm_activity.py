import frappe
from frappe.model.document import Document
from omnexa_accounting.utils.enterprise_codes import ensure_invoice_name


class CRMActivity(Document):

	def autoname(self):
		ensure_invoice_name(self, prefix="CRM-", digits=5)
	def validate(self):
		if self.reference_name and not self.reference_doctype:
			frappe.throw("Reference Type is required when Reference is set.")

