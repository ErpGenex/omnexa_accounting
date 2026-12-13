# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, getdate


class ItemPrice(Document):
	def validate(self):
		dup = frappe.db.exists("Item Price", {
			"item": self.item, "price_list": self.price_list, "uom": self.uom,
			"name": ["!=", self.name or ""], "disabled": 0,
		})
		if dup:
			frappe.throw(
				_("An active Item Price already exists for this Item / Price List / UOM ({0}).").format(dup),
				title=_("Item Price"),
			)
		if self.valid_from and self.valid_upto and getdate(self.valid_upto) < getdate(self.valid_from):
			frappe.throw(_("Valid Upto cannot be before Valid From."), title=_("Item Price"))
