# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""IFRS 9-aware GL posting for the Financing module.

Resolves accounts through the Default Account Mapping engine
(utils/account_mapping.py) using financing categories, then posts
Journal Entries for disbursement / repayment / profit distribution.

Categories (mapped in Account Mapping Profile / Template):
  Financing Receivable · Financing Payable · Financing Clearing
  Financing Disbursement · Accrued Profit Distribution
  Profit Distribution Payable · Investment Balance · Project Funding
  Interest Income · Cash · Bank · Intercompany Due To/From
"""

import frappe
from frappe import _
from frappe.utils import flt

from omnexa_accounting.utils.account_mapping import resolve_gl_account
from omnexa_accounting.utils.invoice_posting import _make_je

# doc-side key -> mapping category
CATEGORIES = {
	"financing_receivable": "Financing Receivable",
	"financing_payable": "Financing Payable",
	"financing_clearing": "Financing Clearing",
	"financing_disbursement": "Financing Disbursement",
	"accrued_profit": "Accrued Profit Distribution",
	"profit_payable": "Profit Distribution Payable",
	"investment_balance": "Investment Balance",
	"project_funding": "Project Funding",
	"interest_income": "Interest Income",
	"cash": "Cash",
	"bank": "Bank",
	"intercompany_due_to": "Intercompany Due To",
	"intercompany_due_from": "Intercompany Due From",
	"other_expense": "Other Expense",
}

EQUITY_TYPES = {"Profit-Sharing Investment", "P&L Sharing", "External Investor", "Partner"}
INTERNAL_TYPES = {"Internal Company", "Branch", "Activity", "Project-to-Project"}


def _resolve(company, key, branch=None, activity=None, project=None):
	cat = CATEGORIES.get(key)
	if not cat:
		return None
	return resolve_gl_account(company, cat, branch=branch, activity=activity, project=project)


def _org(doc):
	return (
		getattr(doc, "company", None),
		getattr(doc, "branch", None),
		getattr(doc, "activity", None),
		getattr(doc, "project", None),
	)


def _cash_account(doc):
	"""Source/destination cash leg: explicit GL wins, else Cash/Bank by source_type."""
	src = getattr(doc, "source_account", None)
	if src:
		return src
	company, branch, activity, project = _org(doc)
	source_type = (getattr(doc, "source_type", "") or "")
	key = "bank" if "Bank" in source_type else "cash"
	return _resolve(company, key, branch, activity, project)


def _warn_missing(doc, needed):
	frappe.log_error(
		f"Financing posting skipped for {doc.doctype} {doc.name}: unresolved accounts {needed}",
		"Omnexa Financing: account mapping missing",
	)
	frappe.msgprint(
		_("Journal entry not posted — missing account mapping: {0}").format(", ".join(needed)),
		indicator="orange", title=_("Financing Accounting"),
	)


def _post(doc, reference, remarks, lines):
	"""Idempotent JE creation keyed on `reference`."""
	company = getattr(doc, "company", None)
	if not company:
		return None
	existing = frappe.db.get_value(
		"Journal Entry", {"company": company, "reference": reference}, "name"
	)
	if existing:
		return existing
	branch = getattr(doc, "branch", None)
	return _make_je(
		company=company, branch=branch,
		posting_date=getattr(doc, "posting_date", None) or frappe.utils.nowdate(),
		reference=reference, remarks=remarks, lines=lines,
	)


def _line(account, debit=0.0, credit=0.0, **kw):
	line = {"account": account, "debit": flt(debit), "credit": flt(credit)}
	line.update(kw)
	return line


def post_disbursement(disb) -> str | None:
	"""Money out: Dr financing asset / Cr cash (or internal due-to for internal types)."""
	company, branch, activity, project = _org(disb)
	agreement = frappe.db.get_value("Financing Agreement", disb.agreement, "financing_type")
	amount = flt(disb.amount)
	if amount <= 0:
		return None

	if agreement in INTERNAL_TYPES:
		asset_key, contra_key = "intercompany_due_from", "intercompany_due_to"
	elif agreement in EQUITY_TYPES:
		asset_key = "investment_balance"
		contra_key = "cash"
	else:
		asset_key = "financing_receivable" if not project else "project_funding"
		contra_key = None  # resolved via source_account / cash-bank below

	asset = _resolve(company, asset_key, branch, activity, project)
	cash = _cash_account(disb)
	missing = [k for k, v in (("asset", asset), ("cash", cash)) if not v]
	if missing:
		_warn_missing(disb, missing)
		return None

	je = _post(
		disb, f"FIN-DISB-{disb.name}",
		_("Financing disbursement {0} — agreement {1}").format(disb.name, disb.agreement),
		[
			_line(asset, debit=amount, activity=activity, project=project),
			_line(cash, credit=amount),
		],
	)
	if je:
		disb.db_set("journal_entry", je)
	return je


def post_repayment(rep) -> str | None:
	"""Money in: Dr cash / Cr financing receivable (principal) + Cr interest income (profit)."""
	company, branch, activity, project = _org(rep)
	total = flt(rep.total_amount)
	principal = flt(rep.principal_amount)
	profit = flt(rep.profit_amount)
	if total <= 0:
		return None

	cash = _cash_account(rep)
	receivable = _resolve(company, "financing_receivable", branch, activity, project) \
		or _resolve(company, "financing_payable", branch, activity, project)
	interest = _resolve(company, "interest_income", branch, activity, project) \
		or _resolve(company, "other_expense", branch, activity, project)
	missing = [k for k, v in (("cash", cash), ("receivable", receivable)) if not v]
	if missing:
		_warn_missing(rep, missing)
		return None

	lines = [_line(cash, debit=total)]
	if principal:
		lines.append(_line(receivable, credit=principal, activity=activity, project=project))
	if profit:
		# interest income requires its own resolution; fall back to receivable clearing
		inc = interest or receivable
		lines.append(_line(inc, credit=profit, activity=activity, project=project))
	# balance guard
	if abs(sum(l["debit"] for l in lines) - sum(l["credit"] for l in lines)) > 0.009:
		frappe.log_error(
			f"Unbalanced financing repayment JE for {rep.name}: {lines}",
			"Omnexa Financing: unbalanced JE",
		)
		return None

	je = _post(
		rep, f"FIN-REPAY-{rep.name}",
		_("Financing repayment {0} — agreement {1}").format(rep.name, rep.agreement),
		lines,
	)
	if je:
		rep.db_set("journal_entry", je)
	return je


def post_profit_accrual(payout) -> str | None:
	"""Accrual on approval: Dr profit-share expense / Cr profit distribution payable."""
	company, branch, activity, project = _org(payout)
	amount = flt(payout.total_approved) or flt(payout.total_calculated)
	if amount <= 0:
		return None
	expense = _resolve(company, "other_expense", branch, activity, project)
	payable = _resolve(company, "profit_payable", branch, activity, project)
	missing = [k for k, v in (("expense", expense), ("payable", payable)) if not v]
	if missing:
		_warn_missing(payout, missing)
		return None
	je = _post(
		payout, f"FIN-PROFIT-ACC-{payout.name}",
		_("Profit distribution accrual {0} — agreement {1}").format(payout.name, payout.agreement),
		[
			_line(expense, debit=amount, activity=activity, project=project),
			_line(payable, credit=amount, activity=activity, project=project),
		],
	)
	return je


def post_profit_settlement(payout) -> str | None:
	"""Payment: Dr profit distribution payable / Cr cash."""
	company, branch, activity, project = _org(payout)
	amount = flt(payout.total_paid) or flt(payout.total_approved)
	if amount <= 0:
		return None
	payable = _resolve(company, "profit_payable", branch, activity, project)
	cash = _cash_account(payout)
	missing = [k for k, v in (("payable", payable), ("cash", cash)) if not v]
	if missing:
		_warn_missing(payout, missing)
		return None
	je = _post(
		payout, f"FIN-PROFIT-SET-{payout.name}",
		_("Profit distribution payment {0} — agreement {1}").format(payout.name, payout.agreement),
		[
			_line(payable, debit=amount, activity=activity, project=project),
			_line(cash, credit=amount),
		],
	)
	if je:
		payout.db_set("journal_entry", je)
	return je
