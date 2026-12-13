# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, getdate


class UOMConversion(Document):
	def validate(self):
		if self.from_uom and self.to_uom and self.from_uom == self.to_uom:
			frappe.throw(_("From UOM and To UOM must be different."), title=_("UOM Conversion"))
		if flt(self.conversion_factor) <= 0:
			frappe.throw(_("Conversion Factor must be greater than zero."), title=_("UOM Conversion"))
