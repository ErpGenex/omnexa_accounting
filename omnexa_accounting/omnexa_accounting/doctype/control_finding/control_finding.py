# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document


class ControlFinding(Document):
	def validate(self):
		if self.status == "Closed" and not self.closed_on:
			self.closed_on = frappe.utils.now_datetime()

	def on_trash(self):
		frappe.throw(
			_("Control findings cannot be deleted — close them instead."),
			title=_("Audit"),
		)
