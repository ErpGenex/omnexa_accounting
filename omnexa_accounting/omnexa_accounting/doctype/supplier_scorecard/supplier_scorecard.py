# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import cint, flt, getdate


class SupplierScorecard(Document):
	def validate(self):
		if self.period_start and self.period_end:
			self.compute_metrics()
		scores = [flt(v) for v in (self.on_time_delivery, self.quality_score, self.responsiveness) if flt(v)]
		self.overall_score = round(sum(scores) / len(scores), 2) if scores else 0
		if self.period_start and self.period_end and getdate(self.period_end) < getdate(self.period_start):
			frappe.throw(_("Period End cannot be before Period Start."), title=_("Supplier Scorecard"))

	def compute_metrics(self):
		"""Fill empty metrics from real Purchase Order / Purchase Invoice data."""
		start, end = getdate(self.period_start), getdate(self.period_end)
		filters = {"supplier": self.supplier, "docstatus": 1,
			   "posting_date": ["between", [start, end]]}
		if self.company:
			filters["company"] = self.company

		pos = frappe.get_all("Purchase Order", filters=filters,
							 fields=["name", "expected_delivery_date", "grand_total"])
		if not cint(self.purchase_orders):
			self.purchase_orders = len(pos)
		if not flt(self.total_spend):
			self.total_spend = sum(flt(p.grand_total) for p in pos)

		if not flt(self.on_time_delivery) and pos:
			# on-time = POs whose first posted Purchase Invoice is not late
			po_names = [p.name for p in pos]
			first_pi = {}
			for pi in frappe.get_all("Purchase Invoice",
								 filters={**filters, "is_return": 0, "po_reference": ["in", po_names]},
								 fields=["po_reference", "posting_date"],
								 order_by="posting_date asc"):
				first_pi.setdefault(pi.po_reference, getdate(pi.posting_date))
			on_time = sum(
				1 for p in pos
				if p.name in first_pi and (not p.expected_delivery_date
										   or first_pi[p.name] <= getdate(p.expected_delivery_date))
			)
			self.on_time_delivery = round(on_time / len(pos) * 100, 2)
