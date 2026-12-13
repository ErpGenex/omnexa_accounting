# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, getdate


class SupplierScorecard(Document):
	def validate(self):
		scores = [flt(self.on_time_delivery), flt(self.quality_score), flt(self.responsiveness)]
		if any(scores):
			self.overall_score = sum(scores) / len(scores)
		if self.period_start and self.period_end and getdate(self.period_end) < getdate(self.period_start):
			frappe.throw(_("Period End cannot be before Period Start."), title=_("Supplier Scorecard"))
