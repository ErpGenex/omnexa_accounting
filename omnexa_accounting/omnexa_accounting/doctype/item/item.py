# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document

from omnexa_accounting.utils.item_codes import assign_item_code_if_missing
from omnexa_accounting.utils.master_naming import set_name_from_business_code


class Item(Document):
	def autoname(self):
		if self.name or frappe.flags.in_import:
			return
		assign_item_code_if_missing(self)
		set_name_from_business_code(self, doctype="Item", code_field="item_code")

	def before_validate(self):
		assign_item_code_if_missing(self)

	def validate(self):
		self._sync_product_type_logic()
		self._sync_uoms()
		self._validate_operations()
		self._validate_inventory_control_gl()
		existing = frappe.db.get_value(
			"Item",
			{"company": self.company, "item_code": self.item_code
	},
			"name",
		)
		if existing and (not self.name or existing != self.name):
			frappe.throw(_("Item Code must be unique per company."), title=_("Duplicate"))

	def _sync_product_type_logic(self):
		product_type = (self.product_type or "").strip()
		if product_type == "Service":
			self.is_stock_item = 0
			self.is_purchase_item = 0 if self.is_purchase_item is None else self.is_purchase_item
			self.can_be_manufactured = 0
			self.manufacturing_role = "Service"
			self.has_batch_no = 0
			self.inventory_control_account = None
		elif product_type == "Raw Material":
			self.is_stock_item = 1
			self.is_purchase_item = 1
			self.is_sales_item = 0 if self.is_sales_item is None else self.is_sales_item
			self.can_be_manufactured = 0
			self.manufacturing_role = "Raw Material"
		elif product_type == "Consumable":
			self.is_stock_item = 1
			self.is_purchase_item = 1
			self.can_be_manufactured = 0
			self.manufacturing_role = "Consumable"
		elif product_type == "Kit":
			self.is_stock_item = 0
			self.can_be_manufactured = 1
			if not self.manufacturing_role or self.manufacturing_role == "Finished Good":
				self.manufacturing_role = "Sub Assembly"
		elif product_type == "Process Item":
			# Operational process item: sold/delivered as a service-like output,
			# costs and crew come from its routing/work-center defaults.
			self.is_stock_item = 0
			self.can_be_manufactured = 0
			self.manufacturing_role = "Process"
		else:
			if not self.manufacturing_role or self.manufacturing_role == "Service":
				self.manufacturing_role = "Finished Good"

	def _sync_uoms(self):
		"""Alternate UOMs default to the stock UOM when left empty."""
		if not self.sales_uom:
			self.sales_uom = self.stock_uom
		if not self.purchase_uom:
			self.purchase_uom = self.stock_uom

	def _validate_operations(self):
		"""Composition/operations coherence for Kit and Process items."""
		if self.default_bom and not self.can_be_manufactured:
			frappe.throw(
				_("A default BOM requires the item to be manufacturable (Kit or Finished Good)."),
				title=_("Validation"),
			)
		if self.default_routing and not frappe.db.exists("Manufacturing Routing", self.default_routing):
			frappe.throw(_("Default Routing does not exist."), title=_("Validation"))
		if self.default_work_center and not frappe.db.exists("Work Center", self.default_work_center):
			frappe.throw(_("Default Work Center does not exist."), title=_("Validation"))
		if (self.operation_setup_cost or 0) < 0 or (self.standard_crew_size or 0) < 0:
			frappe.throw(_("Operation cost and crew size cannot be negative."), title=_("Validation"))

	def _validate_inventory_control_gl(self):
		if not self.inventory_control_account:
			return
		gl_co = frappe.db.get_value("Chart of Account", self.inventory_control_account, "company")
		if self.company and gl_co and gl_co != self.company:
			frappe.throw(_("Inventory Control GL must belong to the same company."), title=_("Item"))
		if frappe.db.get_value("Chart of Account", self.inventory_control_account, "is_group"):
			frappe.throw(_("Inventory Control GL must be a leaf account."), title=_("Item"))
