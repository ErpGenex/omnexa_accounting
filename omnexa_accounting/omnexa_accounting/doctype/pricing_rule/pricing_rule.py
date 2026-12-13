# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, getdate


class PricingRule(Document):
	def validate(self):
		if self.apply_on == "Item" and not self.item:
			frappe.throw(_("Item is required when Apply On is Item."), title=_("Pricing Rule"))
		if self.apply_on == "Item Group" and not self.item_group:
			frappe.throw(_("Item Group is required when Apply On is Item Group."), title=_("Pricing Rule"))
		if self.rate_or_discount == "Discount Percentage" and not flt(self.discount_percentage):
			frappe.throw(_("Discount Percentage is required."), title=_("Pricing Rule"))
		if self.rate_or_discount == "Rate" and flt(self.rate) <= 0:
			frappe.throw(_("Rate must be greater than zero."), title=_("Pricing Rule"))
