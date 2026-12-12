# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe

from omnexa_core.omnexa_core.feature_flags import is_feature_enabled


def _sanitize_code(value: str) -> str:
	return "".join(ch for ch in (value or "").upper() if ch.isalnum())


def _make_party_gl_account_number(kind: str, party_code: str, party_name: str) -> str:
	"""
	Build a stable account_number for sub-ledger leaf accounts.
	Format: AR-<CODE> / AP-<CODE>, with fallback hash-like suffix from name.
	"""
	base = _sanitize_code(party_code)[:24]
	if not base:
		base = _sanitize_code(party_name)[:16]
	if not base:
		base = frappe.generate_hash(length=10).upper()
	return f"{kind}-{base}"


def _find_existing_party_gl(company: str, account_number: str) -> str | None:
	return frappe.db.get_value(
		"Chart of Account",
		{"company": company, "account_number": account_number
	},
		"name",
	)


def _create_party_gl_leaf(
	*,
	company: str,
	branch: str | None,
	parent_account: str,
	account_number: str,
	account_name: str,
	account_type: str,
	working_capital_bucket: str,
) -> str:
	doc = frappe.new_doc("Chart of Account")
	doc.company = company
	if not branch:
		branch = frappe.db.get_value("Branch", {"company": company}, "name")
	if branch:
		# Explicit company-valid branch prevents navbar defaults (which may
		# belong to another company) from being applied during insert.
		doc.branch = branch
	doc.parent_account = parent_account
	doc.account_number = account_number
	doc.account_name = account_name
	doc.account_type = account_type
	doc.account_class = account_type
	doc.is_group = 0
	doc.working_capital_bucket = working_capital_bucket
	doc.insert(ignore_permissions=True)
	return doc.name


def _link_party_account(doc, gl_name: str) -> None:
	"""Link the party's dedicated GL to the field invoice posting resolves.

	``gl_account`` is the canonical per-party account read by
	``invoice_posting._party_gl_account``; legacy ``receivable_account`` /
	``payable_account`` fields are honoured as a fallback when present.
	"""
	linked = False
	for fieldname in ("gl_account", "receivable_account", "payable_account"):
		if doc.meta.has_field(fieldname):
			doc.set(fieldname, gl_name)
			linked = True
	if not linked:
		return


def ensure_customer_receivable_account(doc, method=None):
	"""
	Auto-create a dedicated receivable GL for customer (optional, feature-flagged).
	"""
	if not is_feature_enabled("enterprise_auto_party_gl_accounts", default=False):
		return
	if not doc.company:
		return
	if not frappe.db.exists("DocType", "Chart of Account"):
		return

	parent_gl = frappe.db.get_value("Company", doc.company, "default_receivable_gl")
	if not parent_gl:
		return

	acc_no = _make_party_gl_account_number("AR", doc.get("customer_code") or "", doc.get("customer_name") or "")
	existing = _find_existing_party_gl(doc.company, acc_no)
	if existing:
		_link_party_account(doc, existing)
		return

	leaf_name = _create_party_gl_leaf(
		company=doc.company,
		branch=doc.get("branch"),
		parent_account=parent_gl,
		account_number=acc_no,
		account_name=f"AR - {doc.get('customer_name') or doc.name}",
		account_type="Asset",
		working_capital_bucket="Trade Receivables",
	)
	_link_party_account(doc, leaf_name)


def ensure_supplier_payable_account(doc, method=None):
	"""
	Auto-create a dedicated payable GL for supplier (optional, feature-flagged).
	"""
	if not is_feature_enabled("enterprise_auto_party_gl_accounts", default=False):
		return
	if not doc.company:
		return
	if not frappe.db.exists("DocType", "Chart of Account"):
		return

	parent_gl = frappe.db.get_value("Company", doc.company, "default_trade_payable_gl")
	if not parent_gl:
		return

	acc_no = _make_party_gl_account_number("AP", doc.get("supplier_code") or "", doc.get("supplier_name") or "")
	existing = _find_existing_party_gl(doc.company, acc_no)
	if existing:
		_link_party_account(doc, existing)
		return

	leaf_name = _create_party_gl_leaf(
		company=doc.company,
		branch=doc.get("branch"),
		parent_account=parent_gl,
		account_number=acc_no,
		account_name=f"AP - {doc.get('supplier_name') or doc.name}",
		account_type="Liability",
		working_capital_bucket="Trade Payables",
	)
	_link_party_account(doc, leaf_name)

