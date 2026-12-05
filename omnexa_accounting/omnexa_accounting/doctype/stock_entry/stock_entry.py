import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt

from omnexa_accounting.utils.branch import validate_branch_company
from omnexa_accounting.utils.inventory_accounting import (
	cancel_stock_entry_posting,
	post_stock_entry_gl,
	validate_stock_entry_accounting_ready,
)
from omnexa_accounting.utils.stock_ledger import (
	cancel_stock_entry_ledger,
	post_stock_entry_ledger,
)
from omnexa_accounting.utils.warehouse_stock_metrics import recompute_warehouse_snapshot_for_stock_entry


class StockEntry(Document):
	def validate(self):
		if getattr(self, "cost_center", None):
			cc_company = frappe.db.get_value("Cost Center", self.cost_center, "company")
			if cc_company and cc_company != self.company:
				frappe.throw(_("Cost Center belongs to a different company."), title=_("Company"))

		if self.is_new() and self.amended_from and self.meta.has_field("workflow_state"):
			self.workflow_state = None

		validate_branch_company(self)
		self._validate_warehouses_company()
		self._validate_rows()
		self._set_totals()

	def on_submit(self):
		validate_stock_entry_accounting_ready(self)
		self._apply_qty_effect(multiplier=1)
		post_stock_entry_ledger(self)
		post_stock_entry_gl(self)
		recompute_warehouse_snapshot_for_stock_entry(self)

	def on_cancel(self):
		cancel_stock_entry_posting(self)
		cancel_stock_entry_ledger(self)
		self._apply_qty_effect(multiplier=-1)
		recompute_warehouse_snapshot_for_stock_entry(self)

	def _validate_warehouses_company(self):
		for wh in [self.from_warehouse, self.to_warehouse]:
			if not wh:
				continue
			wh_company = frappe.db.get_value("Warehouse", wh, "company")
			if wh_company and wh_company != self.company:
				frappe.throw(_("Warehouse belongs to a different company."), title=_("Company"))

	def _validate_rows(self):
		if not self.items:
			frappe.throw(_("At least one stock line is required."), title=_("Stock Entry"))
		for row in self.items:
			if not row.item:
				frappe.throw(_("Row {0}: Item is required.").format(row.idx), title=_("Items"))
			if flt(row.qty) <= 0:
				frappe.throw(_("Row {0}: Qty must be greater than zero.").format(row.idx), title=_("Items"))
			item_meta = frappe.db.get_value(
				"Item", row.item, ["item_code", "company", "stock_uom", "has_batch_no", "has_serial_no"], as_dict=True
			)
			if not row.item_code:
				row.item_code = item_meta.item_code if item_meta else None
			if item_meta and item_meta.company and item_meta.company != self.company:
				frappe.throw(_("Row {0}: Item belongs to a different company.").format(row.idx), title=_("Items"))
			if not row.uom:
				row.uom = item_meta.stock_uom if item_meta else None
			self._validate_batch_serial(row, item_meta)

			source_wh = row.s_warehouse or self.from_warehouse
			target_wh = row.t_warehouse or self.to_warehouse
			if self.purpose == "Material Receipt" and not target_wh:
				frappe.throw(_("Row {0}: Target Warehouse is required for Material Receipt.").format(row.idx), title=_("Warehouse"))
			if self.purpose == "Material Issue" and not source_wh:
				frappe.throw(_("Row {0}: Source Warehouse is required for Material Issue.").format(row.idx), title=_("Warehouse"))
			if self.purpose == "Material Transfer" and (not source_wh or not target_wh):
				frappe.throw(_("Row {0}: Source and Target Warehouse are required for Material Transfer.").format(row.idx), title=_("Warehouse"))

	def _validate_batch_serial(self, row, item_meta):
		"""Batch/serial integrity: required flags, item match, serial count vs qty."""
		has_batch = bool(item_meta and item_meta.has_batch_no)
		has_serial = bool(item_meta and item_meta.has_serial_no)
		if has_batch and not row.batch_no:
			frappe.throw(_("Row {0}: Batch is required for item {1}.").format(row.idx, row.item), title=_("Batch"))
		if row.batch_no:
			batch_item = frappe.db.get_value("Batch", row.batch_no, "item")
			if batch_item and batch_item != row.item:
				frappe.throw(_("Row {0}: Batch {1} belongs to a different item.").format(row.idx, row.batch_no), title=_("Batch"))
			if row.batch_no and frappe.db.get_value("Batch", row.batch_no, "expiry_date"):
				exp = frappe.db.get_value("Batch", row.batch_no, "expiry_date")
				from frappe.utils import getdate, nowdate
				if getdate(exp) < getdate(nowdate()):
					frappe.msgprint(_("Row {0}: Batch {1} is expired.").format(row.idx, row.batch_no), indicator="orange", title=_("Batch"))
		if row.serial_no:
			serials = [s.strip() for s in str(row.serial_no).split(",") if s.strip()]
			for s in serials:
				ser_item = frappe.db.get_value("Serial Number", {"serial_no": s, "item": row.item}, "name")
				if not ser_item:
					frappe.throw(_("Row {0}: Serial {1} is not registered for item {2}.").format(row.idx, s, row.item), title=_("Serial"))
			if has_serial and len(serials) != int(flt(row.qty)):
				frappe.throw(
					_("Row {0}: {1} serial(s) provided but qty is {2}.").format(row.idx, len(serials), row.qty),
					title=_("Serial"),
				)
		elif has_serial:
			frappe.throw(_("Row {0}: Serial numbers are required for item {1}.").format(row.idx, row.item), title=_("Serial"))

	def _set_totals(self):
		self.total_qty = sum(flt(r.qty) for r in self.items)
		for row in self.items:
			row.amount = flt(row.qty) * flt(row.rate)

	def _apply_qty_effect(self, multiplier=1):
		for row in self.items:
			item_doc = frappe.get_doc("Item", row.item)
			change = 0
			if self.purpose == "Material Receipt":
				change = flt(row.qty)
			elif self.purpose == "Material Issue":
				change = -flt(row.qty)
			elif self.purpose == "Material Transfer":
				change = 0
			item_doc.current_stock_qty = flt(item_doc.current_stock_qty) + (change * multiplier)
			item_doc.save(ignore_permissions=True)
