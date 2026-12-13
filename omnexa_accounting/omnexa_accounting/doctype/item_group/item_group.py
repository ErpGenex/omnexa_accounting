# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, getdate


class ItemGroup(Document):
	def validate(self):
		name = (self.item_group_name or "").strip()
		if not name:
			frappe.throw(_("Item Group Name is required."), title=_("Item Group"))
		if self.parent_item_group and self.parent_item_group == self.name:
			frappe.throw(_("An Item Group cannot be its own parent."), title=_("Item Group"))
