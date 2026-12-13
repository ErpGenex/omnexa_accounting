# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, getdate


class PickList(Document):
	def validate(self):
		if self.sales_order and self.docstatus == 0 and not (self.items or []):
			self._pull_from_sales_order()
		self._update_status()

	def _pull_from_sales_order(self):
		so = frappe.get_doc("Sales Order", self.sales_order)
		for r in so.items or []:
			self.append("items", {
				"item": r.item,
				"item_code": getattr(r, "item_code", None),
				"description": getattr(r, "description", None) or getattr(r, "item_name", None),
				"qty_to_pick": flt(getattr(r, "qty", 0)) - flt(getattr(r, "delivered_qty", 0)),
				"warehouse": self.warehouse,
				"sales_order_item": r.name,
			})

	def _update_status(self):
		if self.status == "Cancelled":
			return
		rows = [r for r in (self.items or []) if flt(r.qty_to_pick) > 0]
		if not rows:
			self.status = "Draft"
			return
		picked = all(flt(r.qty_picked) >= flt(r.qty_to_pick) for r in rows)
		any_picked = any(flt(r.qty_picked) > 0 for r in rows)
		if picked:
			self.status = "Picked"
		elif any_picked:
			self.status = "Partially Picked"
		elif self.status == "Draft":
			self.status = "Pending"
