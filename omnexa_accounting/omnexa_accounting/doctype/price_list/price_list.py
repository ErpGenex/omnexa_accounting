# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, getdate


class PriceList(Document):
	def validate(self):
		name = (self.price_list_name or "").strip()
		if not name:
			frappe.throw(_("Price List Name is required."), title=_("Price List"))
		if self.valid_from and self.valid_upto and getdate(self.valid_upto) < getdate(self.valid_from):
			frappe.throw(_("Valid Upto cannot be before Valid From."), title=_("Price List"))
