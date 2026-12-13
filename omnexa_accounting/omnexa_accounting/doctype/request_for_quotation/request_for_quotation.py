# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, getdate


class RequestforQuotation(Document):
	def validate(self):
		for r in self.suppliers or []:
			if r.supplier:
				r.status = r.status or "Not Sent"
		if self.valid_till and self.rfq_date and getdate(self.valid_till) < getdate(self.rfq_date):
			frappe.throw(_("Valid Till cannot be before RFQ Date."), title=_("Request for Quotation"))
