# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document


class SerialNumber(Document):
	def validate(self):
		self._check_unique()

	def _check_unique(self):
		dup = frappe.db.get_value(
			"Serial Number",
			{"item": self.item, "serial_no": self.serial_no, "name": ("!=", self.name or "")},
			"name",
		)
		if dup:
			frappe.throw(
				_("Serial No {0} already registered for this item ({1}).").format(self.serial_no, dup),
				title=_("Duplicate Serial"),
			)
