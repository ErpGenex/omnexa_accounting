# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, getdate


class QualityInspection(Document):
	def validate(self):
		if self.item and not self.item_code:
			self.item_code = frappe.db.get_value("Item", self.item, "item_code") or ""
		if self.reference_type == "Manual":
			self.reference_name = None
		if self.result == "Pending" and self.docstatus == 1:
			frappe.throw(_("Result must be set before submitting."), title=_("Quality Inspection"))
		if self.result == "Failed" and self.docstatus == 1:
			frappe.throw(_("A Failed inspection cannot be submitted."), title=_("Quality Inspection"))
