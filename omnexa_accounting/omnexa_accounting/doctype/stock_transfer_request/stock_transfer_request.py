# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt

from omnexa_accounting.utils.branch import validate_branch_company
from omnexa_accounting.utils.enterprise_codes import ensure_invoice_name


class StockTransferRequest(Document):

	def autoname(self):
		ensure_invoice_name(self, prefix="STR-", digits=5)
	def validate(self):
		validate_branch_company(self)
		if self.from_warehouse and self.to_warehouse and self.from_warehouse == self.to_warehouse:
			frappe.throw(_("From Warehouse and To Warehouse cannot be the same."), title=_("Transfer"))
		if not self.items:
			frappe.throw(_("At least one transfer row is required."), title=_("Transfer"))
		for row in self.items or []:
			if not row.item:
				frappe.throw(_("Row {0}: Item is required.").format(row.idx), title=_("Items"))
			if flt(row.qty) <= 0:
				frappe.throw(_("Row {0}: Qty must be greater than zero.").format(row.idx), title=_("Items"))
			if not row.item_code:
				row.item_code = frappe.db.get_value("Item", row.item, "item_code")
			if not row.uom:
				row.uom = frappe.db.get_value("Item", row.item, "stock_uom")

	def on_submit(self):
		self._post_stock_transfer()
		self.db_set("status", "Approved", update_modified=False)

	def on_cancel(self):
		if self.executed_stock_entry:
			se = frappe.get_doc("Stock Entry", self.executed_stock_entry)
			if se.docstatus == 1:
				se.cancel()
		self.db_set("executed_stock_entry", None, update_modified=False)
		self.db_set("status", "Cancelled", update_modified=False)

	def _post_stock_transfer(self):
		"""Execute the transfer as a Material Transfer Stock Entry.

		Activity is stamped on the SE header only when it is consistent with
		the tagged warehouse activities; otherwise legs inherit each
		warehouse's activity in the stock ledger (inter-activity moves).
		"""
		if self.executed_stock_entry:
			return
		se = frappe.new_doc("Stock Entry")
		se.company = self.company
		se.branch = self.branch
		se.posting_date = self.request_date or frappe.utils.today()
		se.purpose = "Material Transfer"
		se.from_warehouse = self.from_warehouse
		se.to_warehouse = self.to_warehouse
		se.reference = self.name
		se.remarks = _("Stock Transfer Request {0}").format(self.name)
		wh_acts = {
			wh: frappe.db.get_value("Warehouse", wh, "activity")
			for wh in (self.from_warehouse, self.to_warehouse)
		}
		tagged = {a for a in wh_acts.values() if a}
		if self.activity and (not tagged or tagged == {self.activity}):
			se.activity = self.activity
		if self.project:
			se.project = self.project
		for row in self.items or []:
			rate = _transfer_valuation_rate(row.item, self.from_warehouse, self.company, flt(row.qty))
			se.append(
				"items",
				{
					"item": row.item,
					"qty": flt(row.qty),
					"rate": rate,
					"uom": row.uom,
					"batch_no": row.batch_no,
					"serial_no": row.serial_no,
				},
			)
		se.insert(ignore_permissions=True)
		se.submit()
		self.db_set("executed_stock_entry", se.name, update_modified=False)


def _transfer_valuation_rate(item: str, warehouse: str, company: str | None, qty: float = 0) -> float:
	"""Outbound valuation rate via the inventory engine (single source).

	Falls back to the legacy average-rate computation when the engine has
	no history for the item.
	"""
	from omnexa_accounting.inventory import valuation
	rate = valuation.issue_rate(item, warehouse, company, qty or 1)
	if rate:
		return rate
	conditions = [
		"item = %s",
		"warehouse = %s",
		"is_cancelled = 0",
		"(qty_in - qty_out) <> 0",
	]
	params = [item, warehouse]
	if company:
		conditions.append("company = %s")
		params.append(company)
	row = frappe.db.sql(
		"SELECT COALESCE(SUM(stock_value),0), COALESCE(SUM(qty_in - qty_out),0) "
		f"FROM `tabStock Ledger Entry` WHERE {' AND '.join(conditions)}",
		params,
	)
	value, qty_sum = flt(row[0][0]), flt(row[0][1])
	if qty_sum:
		return flt(value / qty_sum, 6)
	return flt(frappe.db.get_value("Item", item, "valuation_rate") or 0)

