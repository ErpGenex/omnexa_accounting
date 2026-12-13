# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt
from omnexa_accounting.utils.enterprise_codes import ensure_invoice_name


class LandedCostVoucher(Document):

	def autoname(self):
		ensure_invoice_name(self, prefix="LCV-", digits=5)
	def validate(self):
		self._validate_reference_invoice()
		self._validate_charges()
		self._validate_single_active_voucher()

	def on_submit(self):
		self._apply_distribution()
		self._revalue_stock_ledger()
		self._post_gl_adjustment()

	def on_cancel(self):
		self._cancel_gl_adjustment()
		self._reverse_stock_ledger()
		self._clear_distribution()

	# ------------------------------------------------------------------
	# stock revaluation + GL adjustment
	# ------------------------------------------------------------------

	def _linked_stock_entry(self):
		"""Material Receipt SE auto-created by the Purchase Invoice submit."""
		from omnexa_accounting.utils.invoice_stock_sync import _find_linked_stock_entry
		return _find_linked_stock_entry(
			"Purchase Invoice", self.purchase_invoice, self.company,
			getattr(self, "branch", None),
		)

	def _pi_shares(self):
		"""[(pi_item_row, se_item_row, share)] — mirrors _stock_items filtering
		so SE rows align 1:1 with the stock-eligible PI rows."""
		se_name = self._linked_stock_entry()
		if not se_name:
			return []
		se = frappe.get_doc("Stock Entry", se_name)
		pi = frappe.get_doc("Purchase Invoice", self.purchase_invoice)
		eligible = []
		for row in pi.items:
			if not row.item or flt(row.qty) <= 0:
				continue
			if not frappe.db.get_value("Item", row.item, "is_stock_item"):
				continue
			eligible.append(row)
		out = []
		for idx, row in enumerate(eligible[: len(se.items)]):
			share = flt(row.landed_cost_amount)
			if share > 0:
				out.append((row, se.items[idx], share))
		return out

	def _revalue_stock_ledger(self):
		"""Fold each item's landed-cost share into its receipt SLE value/rate.

		The SLE row stays the single truth: stock_value and valuation_rate are
		adjusted in place so FIFO/WA replays and stock-value reports pick the
		landed cost up automatically. Documented exception to SLE immutability
		— the Landed Cost Voucher is the authorised adjustment voucher.
		"""
		se_name = self._linked_stock_entry()
		if not se_name:
			return
		for _row, se_row, share in self._pi_shares():
			sle = frappe.db.get_value(
				"Stock Ledger Entry",
				{"voucher_type": "Stock Entry", "voucher_no": se_name,
				 "voucher_detail_no": se_row.name, "is_cancelled": 0},
				["name", "stock_value", "qty_in"], as_dict=True,
			)
			if not sle:
				continue
			qty = flt(sle.qty_in) or flt(se_row.qty)
			new_value = flt(sle.stock_value) + share
			frappe.db.set_value(
				"Stock Ledger Entry", sle.name,
				{"stock_value": new_value,
				 "valuation_rate": new_value / qty if qty else 0},
				update_modified=False,
			)

	def _reverse_stock_ledger(self):
		se_name = self._linked_stock_entry()
		if not se_name:
			return
		for _row, se_row, share in self._pi_shares():
			sle = frappe.db.get_value(
				"Stock Ledger Entry",
				{"voucher_type": "Stock Entry", "voucher_no": se_name,
				 "voucher_detail_no": se_row.name, "is_cancelled": 0},
				["name", "stock_value", "qty_in"], as_dict=True,
			)
			if not sle:
				continue
			qty = flt(sle.qty_in) or flt(se_row.qty)
			new_value = flt(sle.stock_value) - share
			frappe.db.set_value(
				"Stock Ledger Entry", sle.name,
				{"stock_value": new_value,
				 "valuation_rate": new_value / qty if qty else 0},
				update_modified=False,
			)

	def _post_gl_adjustment(self):
		"""Dr inventory (per resolved account) / Cr landed-cost clearing.

		Credit side uses the company OPEX default — Landed Cost Charge rows
		carry no dedicated expense account field yet.
		"""
		from omnexa_accounting.utils.inventory_accounting import (
			_append_line, _company_default, _posting_activity_for,
			_resolve_inventory_account,
		)
		shares = self._pi_shares()
		if not shares:
			return
		lines: list[dict] = []
		for pi_row, se_row, share in shares:
			warehouse = se_row.t_warehouse
			inv = _resolve_inventory_account(self.company, warehouse, pi_row.item)
			_append_line(lines, inv, debit=share, credit=0,
						 activity=_posting_activity_for(inv, getattr(self, "activity", None)),
						 project=getattr(pi_row, "project", None))
		clearing = _company_default(self.company, "default_opex_gl")
		_append_line(lines, clearing, debit=0, credit=flt(self.total_charges),
					 activity=_posting_activity_for(clearing, getattr(self, "activity", None)))
		if not lines:
			return
		je = frappe.new_doc("Journal Entry")
		je.company = self.company
		if getattr(self, "branch", None) and je.meta.has_field("branch"):
			je.branch = self.branch
		je.posting_date = self.posting_date
		je.reference = f"Landed Cost Voucher:{self.name}"
		je.remarks = f"Auto-post Landed Cost Voucher {self.name} for {self.purchase_invoice}"
		# Auto-posted JE — bypass the submitter's desk branch/activity scope.
		je.flags.ignore_branch_access = True
		je.flags.ignore_org_scope = True
		for l in lines:
			je.append("accounts", l)
		je.insert(ignore_permissions=True)
		frappe.flags.in_auto_posting = True
		try:
			je.submit()
		finally:
			frappe.flags.in_auto_posting = False

	def _cancel_gl_adjustment(self):
		je_name = frappe.db.get_value(
			"Journal Entry", {"reference": f"Landed Cost Voucher:{self.name}"}, "name",
		)
		if not je_name:
			return
		je = frappe.get_doc("Journal Entry", je_name)
		if int(je.docstatus or 0) == 1:
			je.cancel()

	def _validate_reference_invoice(self):
		pi = frappe.get_doc("Purchase Invoice", self.purchase_invoice)
		if pi.docstatus != 1:
			frappe.throw(_("Landed Cost Voucher requires a submitted Purchase Invoice."), title=_("Landed Cost"))
		if pi.company != self.company:
			frappe.throw(_("Purchase Invoice belongs to a different company."), title=_("Landed Cost"))
		if not pi.items:
			frappe.throw(_("Purchase Invoice has no items to distribute landed cost on."), title=_("Landed Cost"))

	def _validate_charges(self):
		if not self.charges:
			frappe.throw(_("Add at least one landed cost charge line."), title=_("Landed Cost"))
		total = 0
		for row in self.charges:
			if flt(row.amount) <= 0:
				frappe.throw(_("Charge row {0}: Amount must be greater than zero.").format(row.idx), title=_("Landed Cost"))
			total += flt(row.amount)
		self.total_charges = total

	def _validate_single_active_voucher(self):
		existing = frappe.get_all(
			"Landed Cost Voucher",
			filters={"purchase_invoice": self.purchase_invoice, "docstatus": 1, "name": ["!=", self.name or ""]},
			pluck="name",
			limit=1,
		)
		if existing:
			frappe.throw(
				_("Submitted Landed Cost Voucher already exists for this Purchase Invoice: {0}").format(existing[0]),
				title=_("Landed Cost"),
			)

	def _apply_distribution(self):
		pi = frappe.get_doc("Purchase Invoice", self.purchase_invoice)
		base_total = sum(flt(row.amount) for row in pi.items)
		if base_total <= 0:
			base_total = sum(flt(row.qty) for row in pi.items)
		if base_total <= 0:
			frappe.throw(_("Cannot distribute landed cost because invoice base total is zero."), title=_("Landed Cost"))

		remaining = flt(self.total_charges)
		for idx, row in enumerate(pi.items, start=1):
			if idx == len(pi.items):
				share = remaining
			else:
				basis = flt(row.amount) if sum(flt(r.amount) for r in pi.items) > 0 else flt(row.qty)
				share = flt(self.total_charges) * basis / base_total
				share = flt(share, 6)
			remaining -= share
			landed_rate = flt(row.rate) + (flt(share) / flt(row.qty) if flt(row.qty) else 0)
			frappe.db.set_value(
				"Purchase Invoice Item",
				row.name,
				{
					"landed_cost_amount": flt(share),
					"landed_rate": flt(landed_rate)
	},
				update_modified=False,
			)

	def _clear_distribution(self):
		pi = frappe.get_doc("Purchase Invoice", self.purchase_invoice)
		for row in pi.items:
			frappe.db.set_value(
				"Purchase Invoice Item",
				row.name,
				{
					"landed_cost_amount": 0,
					"landed_rate": flt(row.rate)
	},
				update_modified=False,
			)
