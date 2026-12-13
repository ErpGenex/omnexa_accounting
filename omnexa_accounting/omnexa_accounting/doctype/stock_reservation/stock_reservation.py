# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe.model.document import Document
from frappe.utils import flt


class StockReservation(Document):
	def validate(self):
		if not self.items:
			frappe.throw("At least one reserved item line is required.", title="Stock Reservation")
		for row in self.items:
			if not row.item or not row.warehouse:
				frappe.throw("Each line requires an Item and a Warehouse.", title="Stock Reservation")
			if flt(row.qty) <= 0:
				frappe.throw("Reserved Qty must be greater than zero.", title="Stock Reservation")
			if not row.item_code:
				row.item_code = frappe.db.get_value("Item", row.item, "item_code")
			wh_company = frappe.db.get_value("Warehouse", row.warehouse, "company")
			if wh_company and wh_company != self.company:
				frappe.throw(
					f"Warehouse {row.warehouse} belongs to a different company.",
					title="Company",
				)
		if self.sales_order:
			so_company = frappe.db.get_value("Sales Order", self.sales_order, "company")
			if so_company and so_company != self.company:
				frappe.throw("Sales Order belongs to a different company.", title="Company")
