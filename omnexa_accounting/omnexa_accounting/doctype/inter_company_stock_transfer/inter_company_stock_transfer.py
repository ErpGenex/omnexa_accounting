# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Inter Company Stock Transfer — stock moves between two legal companies.

On submit:
  1. Material Issue Stock Entry in the *from* company (stock leaves at
     engine valuation rate → COGS/inventory GL posts automatically).
  2. Material Receipt Stock Entry in the *to* company (stock enters at the
     agreed transfer rate → inventory GL posts automatically).
  3. Mirrored intercompany JEs for the commercial leg:
       from-co:  Dr Due From (to-co) / Cr Revenue            (transfer price)
       to-co:    Dr Stock Adjustment clearing / Cr Due To (from-co)
     The to-co receipt JE already debited inventory at transfer price, so
     re-debiting the same adjustment account it credited nets to
     Dr Inventory / Cr Due To — a clean intercompany payable.

On cancel: both Stock Entries are cancelled (their SLE/GL reverse
automatically) and the mirrored JEs are cancelled.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, today

from omnexa_accounting.utils.enterprise_codes import ensure_invoice_name


def _transactional_warehouse_activity(warehouse: str) -> str | None:
	"""Return the warehouse's activity only when it is usable on documents.

	System/static activities (e.g. ``general``) are rejected on transactional
	documents by ``static_activity_guard``, so copying them onto the Stock
	Entry would fail validation. In that case leave the field empty and let
	the normal activity defaulting apply.
	"""
	activity = frappe.db.get_value("Warehouse", warehouse, "activity")
	if activity and frappe.db.get_value("Activity", activity, "is_system"):
		return None
	return activity or None


def _doc_branch(company: str, warehouse: str) -> str | None:
	"""Branch for generated documents: the company head office — GL accounts
	are branch-tagged to the HO, so JEs/Stock Entries posting under a
	warehouse's branch would fail account-branch validation. Falls back to
	the warehouse branch, then the company default branch."""
	ho = frappe.db.get_value("Branch", {"company": company, "is_head_office": 1}, "name")
	if ho:
		return ho
	branch = frappe.db.get_value("Warehouse", warehouse, "branch")
	if branch and frappe.db.get_value("Branch", branch, "company") == company:
		return branch
	from omnexa_core.omnexa_core.branch_access import get_default_branch
	return get_default_branch(company)


class InterCompanyStockTransfer(Document):

	def autoname(self):
		ensure_invoice_name(self, prefix="ICTS-", digits=5)

	def validate(self):
		if self.company == self.counterparty_company:
			frappe.throw(
				_("From Company and To Company must be different."),
				title=_("Intercompany Stock"),
			)
		self._validate_warehouses()
		if not self.items:
			frappe.throw(_("At least one item row is required."), title=_("Items"))
		total = 0.0
		for row in self.items:
			if not row.item:
				frappe.throw(_("Row {0}: Item is required.").format(row.idx), title=_("Items"))
			if flt(row.qty) <= 0:
				frappe.throw(_("Row {0}: Qty must be greater than zero.").format(row.idx), title=_("Items"))
			if not row.item_code:
				row.item_code = frappe.db.get_value("Item", row.item, "item_code")
			if not row.uom:
				row.uom = frappe.db.get_value("Item", row.item, "stock_uom")
			# transfer rate defaults to the from-co valuation (issue) rate
			if not flt(row.transfer_rate):
				from omnexa_accounting.inventory import valuation
				row.transfer_rate = valuation.issue_rate(
					row.item, self.from_warehouse, self.company, flt(row.qty),
				) or flt(frappe.db.get_value("Item", row.item, "standard_buying_rate") or 0)
			row.amount = flt(row.qty) * flt(row.transfer_rate)
			total += flt(row.amount)
		self.total_amount = total

	def _validate_warehouses(self):
		for field, company in (
			("from_warehouse", self.company),
			("to_warehouse", self.counterparty_company),
		):
			wh_company = frappe.db.get_value("Warehouse", getattr(self, field), "company")
			if wh_company and wh_company != company:
				frappe.throw(
					_("{0} belongs to {1}, not {2}.").format(getattr(self, field), wh_company, company),
					title=_("Warehouse"),
				)

	def on_submit(self):
		self._post_stock_entries()
		self._post_intercompany_gl()
		self.db_set("status", "In Transit", update_modified=False)

	def on_cancel(self):
		self._cancel_intercompany_gl()
		for field in ("target_stock_entry", "source_stock_entry"):
			name = getattr(self, field, None)
			if name and frappe.db.get_value("Stock Entry", name, "docstatus") == 1:
				frappe.get_doc("Stock Entry", name).cancel()
		self.db_set({"status": "Cancelled", "source_stock_entry": None,
					 "target_stock_entry": None, "journal_entry_from": None,
					 "journal_entry_to": None}, update_modified=False)

	# ------------------------------------------------------------------
	# stock legs
	# ------------------------------------------------------------------

	def _post_stock_entries(self):
		if self.source_stock_entry and self.target_stock_entry:
			return
		# ---- issue leg (from company) — valuation rate via SE engine ----
		se_out = frappe.new_doc("Stock Entry")
		se_out.company = self.company
		se_out.posting_date = self.posting_date or today()
		se_out.purpose = "Material Issue"
		se_out.from_warehouse = self.from_warehouse
		se_out.reference = self.name
		# Warehouse activity must match the SE activity — set it explicitly so
		# the navbar-activity default cannot inject a mismatched scope.
		se_out.activity = _transactional_warehouse_activity(self.from_warehouse)
		se_out.branch = _doc_branch(self.company, self.from_warehouse)
		se_out.flags.ignore_org_scope = True
		se_out.flags.ignore_branch_access = True
		se_out.remarks = _("Intercompany stock transfer {0} → {1}").format(self.company, self.counterparty_company)
		for row in self.items:
			se_out.append("items", {
				"item": row.item, "item_code": row.item_code,
				"qty": flt(row.qty), "batch_no": row.batch_no,
				"serial_no": row.serial_no,
			})
		se_out.insert(ignore_permissions=True)
		se_out.submit()

		# ---- receipt leg (to company) — at transfer rate ----
		se_in = frappe.new_doc("Stock Entry")
		se_in.company = self.counterparty_company
		se_in.posting_date = self.posting_date or today()
		se_in.purpose = "Material Receipt"
		se_in.to_warehouse = self.to_warehouse
		se_in.reference = self.name
		se_in.activity = _transactional_warehouse_activity(self.to_warehouse)
		se_in.branch = _doc_branch(self.counterparty_company, self.to_warehouse)
		se_in.flags.ignore_org_scope = True
		se_in.flags.ignore_branch_access = True
		se_in.remarks = _("Intercompany stock transfer {0} → {1}").format(self.company, self.counterparty_company)
		for row in self.items:
			se_in.append("items", {
				"item": row.item, "item_code": row.item_code,
				"qty": flt(row.qty), "rate": flt(row.transfer_rate),
				"batch_no": row.batch_no,
				"serial_no": row.serial_no,
			})
		se_in.insert(ignore_permissions=True)
		se_in.submit()

		self.db_set({
			"source_stock_entry": se_out.name,
			"target_stock_entry": se_in.name,
		}, update_modified=False)

	# ------------------------------------------------------------------
	# intercompany GL pair
	# ------------------------------------------------------------------

	def _post_intercompany_gl(self):
		if self.journal_entry_from and self.journal_entry_to:
			return
		from omnexa_accounting.utils.account_mapping import resolve_gl_account
		from omnexa_accounting.utils.intercompany import _ic_account
		from omnexa_accounting.utils.inventory_accounting import (
			_resolve_adjustment_account,
		)
		from omnexa_accounting.utils.invoice_posting import _make_je

		co, cp = self.company, self.counterparty_company
		amt = flt(self.total_amount)
		if amt <= 0:
			return

		due_from = _ic_account(co, self, "due_from")
		due_to = _ic_account(cp, self, "due_to")
		if not due_from or not due_to:
			frappe.throw(
				_("Cannot post intercompany stock transfer — unresolved Due From/Due To accounts."),
				title=_("Intercompany"),
			)
		revenue = (
			resolve_gl_account(co, "Sales Revenue")
			or resolve_gl_account(co, "Income")
			or frappe.db.get_value("Company", co, "default_sales_revenue_gl")
		)
		clearing = _resolve_adjustment_account(cp, self.to_warehouse)
		if not revenue or not clearing:
			frappe.throw(
				_("Cannot post intercompany stock transfer — unresolved revenue/clearing account."),
				title=_("Intercompany"),
			)

		je_from = _make_je(
			company=co, branch=_doc_branch(co, self.from_warehouse), posting_date=self.posting_date,
			reference=f"ICTS-{self.name}",
			remarks=_("Intercompany stock transfer {0} → {1}").format(co, cp),
			lines=[
				{"account": due_from, "debit": amt, "credit": 0},
				{"account": revenue, "debit": 0, "credit": amt},
			],
		)
		je_to = _make_je(
			company=cp, branch=_doc_branch(cp, self.to_warehouse), posting_date=self.posting_date,
			reference=f"ICTS-{self.name}",
			remarks=_("Intercompany stock transfer {0} → {1}").format(co, cp),
			lines=[
				{"account": clearing, "debit": amt, "credit": 0},
				{"account": due_to, "debit": 0, "credit": amt},
			],
		)
		self.db_set({"journal_entry_from": je_from, "journal_entry_to": je_to},
					update_modified=False)

	def _cancel_intercompany_gl(self):
		for field in ("journal_entry_from", "journal_entry_to"):
			name = getattr(self, field, None)
			if name and frappe.db.get_value("Journal Entry", name, "docstatus") == 1:
				frappe.get_doc("Journal Entry", name).cancel()
