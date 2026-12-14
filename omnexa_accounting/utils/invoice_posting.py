from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt


def _company_default(company: str, fieldname: str) -> str | None:
	if not company:
		return None
	if not frappe.db.exists("Company", company):
		return None
	if not frappe.get_meta("Company").has_field(fieldname):
		return None
	return frappe.db.get_value("Company", company, fieldname)


def _party_gl_account(party: str | None, party_doctype: str) -> str | None:
	"""Per-party GL account override (Customer.gl_account / Supplier.gl_account).

	When set, the party posts to its own sub-account instead of the
	company-level aggregated receivable/payable default.
	"""
	if not party or not frappe.db.exists(party_doctype, party):
		return None
	if not frappe.get_meta(party_doctype).has_field("gl_account"):
		return None
	acc = frappe.db.get_value(party_doctype, party, "gl_account")
	return acc if acc and frappe.db.exists("Chart of Account", acc) else None


def _get_sales_income_account(company: str) -> str | None:
	return _company_default(company, "default_sales_revenue_gl") or _company_default(company, "default_service_revenue_gl")


def _get_purchase_expense_account(company: str) -> str | None:
	# Use COGS by default for simplicity (MVP). Tenants can override per item row.
	return _company_default(company, "default_cogs_gl") or _company_default(company, "default_opex_gl")


def _activity_default(company: str, activity: str | None, fieldname: str) -> str | None:
	"""Return an Activity-level default GL, only if it exists and belongs to the company."""
	if not company or not activity:
		return None
	account = frappe.db.get_value("Activity", activity, fieldname)
	if not account or not frappe.db.exists("Chart of Account", account):
		return None
	if frappe.db.get_value("Chart of Account", account, "company") != company:
		return None
	return account


_ACCOUNT_ACTIVITY_CACHE: dict[str, str | None] = {}
_ACTIVITY_IS_SYSTEM_CACHE: dict[str, bool] = {}


def _gl_row_activity(account: str | None) -> str | None:
	"""Activity to stamp on an auto-posted JE row for ``account``.

	GL accounts carry their own activity tag; stamping that tag keeps the
	row consistent with Journal Entry account-activity validation and
	activity coherence. System/static activities and untagged accounts
	yield None (the document-level default then applies).
	"""
	if not account:
		return None
	if account not in _ACCOUNT_ACTIVITY_CACHE:
		act = frappe.db.get_value("Chart of Account", account, "activity")
		if act:
			if act not in _ACTIVITY_IS_SYSTEM_CACHE:
				_ACTIVITY_IS_SYSTEM_CACHE[act] = bool(
					frappe.db.get_value("Activity", act, "is_system")
				)
			if _ACTIVITY_IS_SYSTEM_CACHE[act]:
				act = None
		_ACCOUNT_ACTIVITY_CACHE[account] = act or None
	return _ACCOUNT_ACTIVITY_CACHE[account]


def _dimensions(doc) -> dict:
	"""Dimension keys to stamp on every Journal Entry Account row.

	Activity is intentionally excluded: GL accounts are shared masters that
	may carry their own activity tag (or none), and invoices can bill any
	dynamic activity regardless of the account's tag.
	"""
	dims: dict = {}
	for field in ("project", "cost_center"):
		value = getattr(doc, field, None)
		if value:
			dims[field] = value
	return dims


def _reference_for_invoice(doctype: str, name: str) -> str:
	return f"{doctype}:{name}"


def _find_existing_posting_je(company: str, branch: str | None, reference: str) -> str | None:
	filters = {"company": company, "reference": reference
	}
	if branch and frappe.get_meta("Journal Entry").has_field("branch"):
		filters["branch"] = branch
	return frappe.db.get_value("Journal Entry", filters, "name")


def _make_je(*, company: str, branch: str | None, posting_date, reference: str, remarks: str, lines: list[dict]) -> str:
	if not company:
		frappe.throw(_("Company is required"), title=_("Posting"))
	je = frappe.new_doc("Journal Entry")
	je.company = company
	if branch and je.meta.has_field("branch"):
		je.branch = branch
	# Auto-posted JEs are system postings — they must not be blocked by the
	# submitting user's desk branch/activity scope (e.g. intercompany legs
	# legitimately post to the counterparty company's branch).
	je.flags.ignore_branch_access = True
	je.flags.ignore_org_scope = True
	je.posting_date = posting_date
	je.reference = reference
	je.remarks = remarks
	for line in lines:
		if not line.get("activity"):
			act = _gl_row_activity(line.get("account"))
			if act:
				line["activity"] = act
		je.append("accounts", line)
	je.insert(ignore_permissions=True)
	# Auto-posted JEs are system postings, not manual submissions — they must
	# not be blocked by the manual posting-permission gate.
	frappe.flags.in_auto_posting = True
	try:
		je.submit()
	finally:
		frappe.flags.in_auto_posting = False
	return je.name


def post_sales_invoice_gl(sales_invoice) -> str | None:
	"""Create a Journal Entry for Sales Invoice (AR / Revenue / Output VAT)."""
	if not sales_invoice or sales_invoice.docstatus != 1:
		return None
	company = sales_invoice.company
	branch = getattr(sales_invoice, "branch", None)
	ref = _reference_for_invoice("Sales Invoice", sales_invoice.name)
	existing = _find_existing_posting_je(company, branch, ref)
	if existing:
		return existing

	ar = _party_gl_account(getattr(sales_invoice, "customer", None), "Customer") \
		or _company_default(company, "default_receivable_gl")
	activity = getattr(sales_invoice, "activity", None)
	income = (
		_activity_default(company, activity, "default_income_account")
		or _get_sales_income_account(company)
	)
	vat = _company_default(company, "default_output_vat_gl")
	if not (ar and income):
		frappe.log_error(
			f"Missing default GLs for Sales Invoice posting. company={company} ar={ar} income={income} vat={vat}",
			"Omnexa Posting: Sales Invoice defaults missing",
		)
		return None

	net = flt(getattr(sales_invoice, "net_total", 0)) or flt(getattr(sales_invoice, "grand_total", 0))
	tax = flt(getattr(sales_invoice, "tax_total", 0))
	grand = flt(getattr(sales_invoice, "grand_total", 0)) or flt(net + tax)

	dims = _dimensions(sales_invoice)
	lines: list[dict] = [
		{"account": ar, "debit": grand, "credit": 0,
		 "party_type": "Customer", "party": sales_invoice.customer, **dims
	},
		{"account": income, "debit": 0, "credit": net, **dims
	},
	]
	if tax and vat:
		lines.append({"account": vat, "debit": 0, "credit": tax, **dims
	})
	if getattr(sales_invoice, "is_return", 0):
		lines = [{**{k: v for k, v in ln.items() if k not in ("debit", "credit")}, "debit": ln["credit"], "credit": ln["debit"]} for ln in lines]

	je_name = _make_je(
		company=company,
		branch=branch,
		posting_date=sales_invoice.posting_date,
		reference=ref,
		remarks=f"Auto-post Sales Invoice {sales_invoice.name}",
		lines=lines,
	)
	if je_name and getattr(sales_invoice, "meta", None) and sales_invoice.meta.has_field("posting_journal_entry"):
		sales_invoice.db_set("posting_journal_entry", je_name, update_modified=False)
	return je_name


def _purchase_debit_account(purchase_invoice, company: str, expense_fallback: str | None) -> str | None:
	"""Debit account for a Purchase Invoice.

	When every line is a stock item, the purchase capitalizes into inventory
	(warehouse inventory GL -> item control account -> company default) instead
	of being expensed — the linked Stock Entry receipt no longer posts its own
	GL for invoice-referenced receipts.
	"""
	items = purchase_invoice.get("items") or []
	if not items:
		return expense_fallback
	stock_rows = []
	for row in items:
		item_name = getattr(row, "item", None)
		if not item_name or not frappe.db.get_value("Item", item_name, "is_stock_item"):
			return expense_fallback
		stock_rows.append(item_name)
	warehouse = getattr(purchase_invoice, "set_warehouse", None)
	wh_acc = None
	if warehouse and frappe.get_meta("Warehouse").has_field("inventory_gl_account"):
		wh_acc = frappe.db.get_value("Warehouse", warehouse, "inventory_gl_account")
	item_acc = None
	if frappe.get_meta("Item").has_field("inventory_control_account"):
		item_acc = frappe.db.get_value("Item", stock_rows[0], "inventory_control_account")
	return wh_acc or item_acc or _company_default(company, "default_inventory_gl") or expense_fallback


def post_purchase_invoice_gl(purchase_invoice) -> str | None:
	"""Create a Journal Entry for Purchase Invoice (Expense/Inventory / Input VAT / AP)."""
	if not purchase_invoice or purchase_invoice.docstatus != 1:
		return None
	company = purchase_invoice.company
	branch = getattr(purchase_invoice, "branch", None)
	ref = _reference_for_invoice("Purchase Invoice", purchase_invoice.name)
	existing = _find_existing_posting_je(company, branch, ref)
	if existing:
		return existing

	ap = _party_gl_account(getattr(purchase_invoice, "supplier", None), "Supplier") \
		or _company_default(company, "default_trade_payable_gl")
	activity = getattr(purchase_invoice, "activity", None)
	expense = (
		_activity_default(company, activity, "default_expense_account")
		or _get_purchase_expense_account(company)
	)
	debit_account = _purchase_debit_account(purchase_invoice, company, expense)
	vat = _company_default(company, "default_input_vat_gl")
	if not (ap and debit_account):
		frappe.log_error(
			f"Missing default GLs for Purchase Invoice posting. company={company} ap={ap} expense={debit_account} vat={vat}",
			"Omnexa Posting: Purchase Invoice defaults missing",
		)
		return None

	net = flt(getattr(purchase_invoice, "net_total", 0)) or flt(getattr(purchase_invoice, "grand_total", 0))
	tax = flt(getattr(purchase_invoice, "tax_total", 0))
	grand = flt(getattr(purchase_invoice, "grand_total", 0)) or flt(net + tax)

	dims = _dimensions(purchase_invoice)
	lines: list[dict] = [
		{"account": debit_account, "debit": net, "credit": 0, **dims
	},
	]
	if tax and vat:
		lines.append({"account": vat, "debit": tax, "credit": 0, **dims
	})
	lines.append({"account": ap, "debit": 0, "credit": grand,
				  "party_type": "Supplier", "party": purchase_invoice.supplier, **dims
	})
	if getattr(purchase_invoice, "is_return", 0):
		lines = [{**{k: v for k, v in ln.items() if k not in ("debit", "credit")}, "debit": ln["credit"], "credit": ln["debit"]} for ln in lines]

	je_name = _make_je(
		company=company,
		branch=branch,
		posting_date=purchase_invoice.posting_date,
		reference=ref,
		remarks=f"Auto-post Purchase Invoice {purchase_invoice.name}",
		lines=lines,
	)
	if je_name and getattr(purchase_invoice, "meta", None) and purchase_invoice.meta.has_field(
		"posting_journal_entry"
	):
		purchase_invoice.db_set("posting_journal_entry", je_name, update_modified=False)
	return je_name


def cancel_invoice_posting(doctype: str, docname: str, company: str, branch: str | None = None) -> str | None:
	"""Cancel the auto JE created for an invoice if present."""
	ref = _reference_for_invoice(doctype, docname)
	je_name = _find_existing_posting_je(company, branch, ref)
	if not je_name:
		return None
	je = frappe.get_doc("Journal Entry", je_name)
	if int(je.docstatus or 0) == 1:
		je.cancel()
	return je_name

