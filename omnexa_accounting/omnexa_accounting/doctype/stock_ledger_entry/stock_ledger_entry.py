# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe.model.document import Document
from frappe.utils import flt


class StockLedgerEntry(Document):
	"""Immutable stock movement ledger row.

	Written exclusively by stock_ledger utils on voucher submit/cancel.
	Never edited manually — corrections happen by cancelling the voucher
	(which flags is_cancelled) and re-posting.
	"""

	def validate(self):
		if flt(self.qty_in) < 0 or flt(self.qty_out) < 0:
			frappe.throw("Quantities cannot be negative.", frappe.ValidationError)
		if flt(self.qty_in) == 0 and flt(self.qty_out) == 0:
			frappe.throw("Ledger entry must move a quantity.", frappe.ValidationError)
		if self.is_new() and self.meta.get_field("is_cancelled"):
			self.is_cancelled = 0
