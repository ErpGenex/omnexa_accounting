# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""GL posting for Payment Entry — receipts & payments must hit the ledger.

Journal shape (reference ``Payment Entry:<name>``):

- Customer Receipt : Dr Bank/Cash ``paid_amount``
                     Cr Receivable (allocated total, party-tagged)
                     Cr Customer Advances (unallocated remainder)
- Supplier Payment  : Dr Trade Payable (allocated total, party-tagged)
                     Dr Supplier Advances (unallocated remainder)
                     Cr Bank/Cash ``paid_amount``

Other purposes (Internal Transfer, Tax / Statutory, Other) are logged and
skipped — they need dedicated account resolution.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt

from omnexa_accounting.utils.invoice_posting import (
	_company_default,
	_find_existing_posting_je,
	_gl_row_activity,
	_make_je,
	_party_gl_account,
	_reference_for_invoice,
)


def _activity_scoped_gl(company: str, activity: str | None, suffix: str) -> str | None:
	"""Per-activity GL account by naming convention (e.g. ``SIM-A4-INT-AR``).

	Multi-activity companies keep a mini-chart per activity; party and bank
	legs should post to the activity-scoped account so JE rows stay coherent
	with the account's activity tag and can carry project/activity dims.
	"""
	if not company or not activity:
		return None
	name = f"{activity}-{suffix}"
	if not frappe.db.exists("Chart of Account", name):
		return None
	row = frappe.db.get_value(
		"Chart of Account", name, ["company", "activity"], as_dict=True
	)
	if not row or row.company != company or (row.activity or "") != activity:
		return None
	return name


def _bank_gl(payment_entry) -> str | None:
	"""Resolve the cash/bank GL for the payment instrument."""
	company = payment_entry.company
	activity = getattr(payment_entry, "activity", None)
	bank_account = getattr(payment_entry, "bank_account", None)
	if bank_account:
		gl = frappe.db.get_value("Bank Account", bank_account, "gl_account")
		if gl:
			if activity and _gl_row_activity(gl) and _gl_row_activity(gl) != activity:
				scoped = _activity_scoped_gl(company, activity, "BANK")
				if scoped:
					return scoped
			return gl
	mode_of_payment = getattr(payment_entry, "mode_of_payment", None)
	mop_type = frappe.db.get_value("Mode of Payment", mode_of_payment, "type") if mode_of_payment else None
	if mop_type == "Cash":
		return _company_default(company, "default_petty_cash_gl")
	return _company_default(company, "default_bank_operating_gl")


def _allocated_total(payment_entry) -> float:
	return sum(flt(r.allocated_amount) for r in (payment_entry.references or []))


def _party_account(payment_entry) -> str | None:
	company = payment_entry.company
	activity = getattr(payment_entry, "activity", None)
	suffix = "INT-AR" if payment_entry.party_type == "Customer" else "INT-AP"
	scoped = _activity_scoped_gl(company, activity, suffix)
	if scoped:
		return scoped
	if payment_entry.party_type == "Customer":
		return _party_gl_account(payment_entry.party, "Customer") \
			or _company_default(company, "default_receivable_gl")
	if payment_entry.party_type == "Supplier":
		return _party_gl_account(payment_entry.party, "Supplier") \
			or _company_default(company, "default_trade_payable_gl")
	return None


def _line_dims(account: str | None, dims: dict) -> dict:
	"""Drop activity/project dims when the resolved GL belongs to a different
	non-system activity — JE row dims must stay coherent with the account tag
	(otherwise Journal Entry validation rejects the auto-posted entry)."""
	if not dims.get("activity") or not account:
		return dims
	acc_activity = _gl_row_activity(account)
	if acc_activity and acc_activity != dims["activity"]:
		return {k: v for k, v in dims.items() if k not in ("activity", "project")}
	return dims


def _advances_account(payment_entry) -> str | None:
	company = payment_entry.company
	if payment_entry.party_type == "Customer":
		return _company_default(company, "default_customer_advances_gl")
	if payment_entry.party_type == "Supplier":
		return _company_default(company, "default_advance_to_supplier_gl")
	return None


def post_payment_entry_gl(payment_entry) -> str | None:
	"""Create the Journal Entry for a submitted Payment Entry."""
	if not payment_entry or payment_entry.docstatus != 1:
		return None
	purpose = getattr(payment_entry, "payment_purpose", None)
	if purpose not in ("Customer Receipt", "Supplier Payment"):
		frappe.log_error(
			f"Payment Entry {payment_entry.name}: purpose '{purpose}' has no auto GL posting.",
			"Omnexa Posting: Payment Entry purpose unsupported",
		)
		return None

	company = payment_entry.company
	branch = getattr(payment_entry, "branch", None)
	ref = _reference_for_invoice("Payment Entry", payment_entry.name)
	existing = _find_existing_posting_je(company, branch, ref)
	if existing:
		return existing

	bank_gl = _bank_gl(payment_entry)
	party_gl = _party_account(payment_entry)
	advances_gl = _advances_account(payment_entry)
	paid = flt(payment_entry.paid_amount)
	allocated = _allocated_total(payment_entry)
	unallocated = max(paid - allocated, 0)

	if not (bank_gl and party_gl):
		frappe.log_error(
			f"Missing default GLs for Payment Entry posting. company={company} "
			f"bank={bank_gl} party={party_gl} advances={advances_gl}",
			"Omnexa Posting: Payment Entry defaults missing",
		)
		return None

	dims = {
		k: v
		for k, v in {
			"activity": getattr(payment_entry, "activity", None),
			"project": getattr(payment_entry, "project", None),
			"cost_center": getattr(payment_entry, "cost_center", None),
		}.items()
		if v
	}
	party_dims = {"party_type": payment_entry.party_type, "party": payment_entry.party, **dims}

	lines: list[dict] = []
	if purpose == "Customer Receipt":
		lines.append({"account": bank_gl, "debit": paid, "credit": 0,
		              **_line_dims(bank_gl, dims)})
		if allocated:
			lines.append({"account": party_gl, "debit": 0, "credit": allocated,
			              **_line_dims(party_gl, party_dims)})
		if unallocated:
			lines.append(
				{
					"account": advances_gl or party_gl,
					"debit": 0,
					"credit": unallocated,
					**_line_dims(advances_gl or party_gl, party_dims),
				}
			)
	else:  # Supplier Payment
		if allocated:
			lines.append({"account": party_gl, "debit": allocated, "credit": 0,
			              **_line_dims(party_gl, party_dims)})
		if unallocated:
			lines.append(
				{
					"account": advances_gl or party_gl,
					"debit": unallocated,
					"credit": 0,
					**_line_dims(advances_gl or party_gl, party_dims),
				}
			)
		lines.append({"account": bank_gl, "debit": 0, "credit": paid,
		              **_line_dims(bank_gl, dims)})

	if not lines or abs(sum(l["debit"] for l in lines) - sum(l["credit"] for l in lines)) > 0.01:
		frappe.log_error(
			f"Payment Entry {payment_entry.name}: unbalanced GL lines {lines}",
			"Omnexa Posting: Payment Entry unbalanced",
		)
		return None

	return _make_je(
		company=company,
		branch=branch,
		posting_date=payment_entry.posting_date,
		reference=ref,
		remarks=f"Auto-post Payment Entry {payment_entry.name} ({purpose})",
		lines=lines,
	)


def cancel_payment_entry_posting(payment_entry) -> str | None:
	"""Cancel the auto JE created for a Payment Entry."""
	company = getattr(payment_entry, "company", None)
	branch = getattr(payment_entry, "branch", None)
	ref = _reference_for_invoice("Payment Entry", payment_entry.name)
	je_name = _find_existing_posting_je(company, branch, ref)
	if not je_name:
		return None
	je = frappe.get_doc("Journal Entry", je_name)
	if int(je.docstatus or 0) == 1:
		je.cancel()
	return je_name
