# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt
from omnexa_accounting.utils.enterprise_codes import ensure_invoice_name


class LeavePolicy(Document):

	def autoname(self):
		ensure_invoice_name(self, prefix="LEAVE-", digits=5)
	def validate(self):
		if flt(self.annual_leave_days) < 0:
			frappe.throw(_("Annual Leave Days cannot be negative."), title=_("Leave Policy"))
