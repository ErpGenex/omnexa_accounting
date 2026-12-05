# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import getdate, nowdate


class Batch(Document):
	def validate(self):
		self._check_unique()
		self._refresh_status()

	def _check_unique(self):
		dup = frappe.db.get_value(
			"Batch",
			{"item": self.item, "batch_id": self.batch_id, "name": ("!=", self.name or "")},
			"name",
		)
		if dup:
			frappe.throw(
				_("Batch ID {0} already exists for this item ({1}).").format(self.batch_id, dup),
				title=_("Duplicate Batch"),
			)

	def _refresh_status(self):
		if self.expiry_date and getdate(self.expiry_date) < getdate(nowdate()):
			self.status = "Expired"
		elif not self.is_new() and self.status in {"", "Expired"} and self.expiry_date \
				and getdate(self.expiry_date) >= getdate(nowdate()):
			self.status = "Active"
