# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import add_days, add_months, flt, getdate
from omnexa_accounting.utils.enterprise_codes import ensure_invoice_name


class StockReconciliation(Document):

	def autoname(self):
		ensure_invoice_name(self, prefix="STOCK-", digits=5)

	def validate(self):
		if self.is_new() and self.amended_from and self.meta.has_field("workflow_state"):
			self.workflow_state = None

		if not self.items:
			frappe.throw(_("Add at least one stock reconciliation item."), title=_("Stock Reconciliation"))
		for row in self.items:
			it = frappe.get_doc("Item", row.item)
			# Items are shared masters — no company-equality check.
			if not it.is_stock_item:
				frappe.throw(_("Row {0}: Item is not a stock item.").format(row.idx), title=_("Stock Reconciliation"))
			row.item_code = it.item_code
			row.system_qty = self._system_qty(row)
			row.variance_qty = flt(row.counted_qty) - flt(row.system_qty)
		self.next_reconciliation_date = self._calculate_next_date()

	def _system_qty(self, row) -> float:
		"""Book qty: SLE net for the row warehouse, else Item cache (legacy)."""
		if row.warehouse:
			from omnexa_accounting.inventory import positions
			return positions.net_qty(row.item, warehouse=row.warehouse, company=self.company)
		return flt(frappe.db.get_value("Item", row.item, "current_stock_qty") or 0)

	def _post_variance_ledger(self):
		"""Write SLE adjustment rows for counted-vs-book variances.

		Keeps the Stock Ledger the single source of truth — the Item cache
		alone is not enough (it carries no warehouse/value detail).
		"""
		from omnexa_accounting.inventory import valuation

		for row in self.items:
			variance = flt(row.variance_qty)
			if not row.warehouse or abs(variance) < 0.0001:
				continue
			if frappe.db.exists("Stock Ledger Entry",
					{"voucher_type": "Stock Reconciliation", "voucher_no": self.name,
					 "voucher_detail_no": row.name, "is_cancelled": 0}):
				continue
			if variance > 0:
				rate = valuation.receipt_rate(row.item, self.company)
				sle = frappe.new_doc("Stock Ledger Entry")
				sle.update({
					"posting_date": self.reconciliation_date,
					"voucher_type": "Stock Reconciliation",
					"voucher_no": self.name,
					"voucher_detail_no": row.name,
					"item": row.item,
					"item_code": row.item_code,
					"warehouse": row.warehouse,
					"qty_in": variance,
					"qty_out": 0,
					"valuation_rate": rate,
					"stock_value": variance * rate,
					"company": self.company,
					"branch": getattr(self, "branch", None),
					"activity": getattr(self, "activity", None),
					"remarks": f"Stock reconciliation surplus ({self.name})",
				})
			else:
				qty_out = abs(variance)
				rate = valuation.issue_rate(row.item, row.warehouse, self.company, qty_out,
										   posting_date=self.reconciliation_date) or valuation.receipt_rate(row.item, self.company)
				sle = frappe.new_doc("Stock Ledger Entry")
				sle.update({
					"posting_date": self.reconciliation_date,
					"voucher_type": "Stock Reconciliation",
					"voucher_no": self.name,
					"voucher_detail_no": row.name,
					"item": row.item,
					"item_code": row.item_code,
					"warehouse": row.warehouse,
					"qty_in": 0,
					"qty_out": qty_out,
					"valuation_rate": rate,
					"stock_value": -qty_out * rate,
					"company": self.company,
					"branch": getattr(self, "branch", None),
					"activity": getattr(self, "activity", None),
					"remarks": f"Stock reconciliation shortage ({self.name})",
				})
			sle.insert(ignore_permissions=True)

	def _cancel_variance_ledger(self):
		frappe.db.sql(
			"UPDATE `tabStock Ledger Entry` SET is_cancelled = 1 "
			"WHERE voucher_type = 'Stock Reconciliation' AND voucher_no = %s AND is_cancelled = 0",
			(self.name,),
		)

	def _refresh_stock_qty_cache(self):
		"""Recompute Item.current_stock_qty from the ledger (self-healing)."""
		from omnexa_accounting.inventory import positions
		for item in {r.item for r in self.items}:
			frappe.db.set_value(
				"Item", item,
				"current_stock_qty", positions.net_qty(item),
				update_modified=False,
			)

	def on_submit(self):
		self._post_variance_ledger()
		self._refresh_stock_qty_cache()
		for row in self.items:
			frappe.db.set_value(
				"Item",
				row.item,
				{"last_stock_reconciliation_date": self.reconciliation_date},
				update_modified=False,
			)

	def on_cancel(self):
		self._cancel_variance_ledger()
		self._refresh_stock_qty_cache()
		for row in self.items:
			frappe.db.set_value(
				"Item",
				row.item,
				{"last_stock_reconciliation_date": None},
				update_modified=False,
			)

	def _calculate_next_date(self):
		d = getdate(self.reconciliation_date)
		if self.cadence == "Weekly":
			return add_days(d, 7)
		if self.cadence == "Monthly":
			return add_months(d, 1)
		return add_months(d, 3)
