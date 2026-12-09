# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Intercompany Transaction posting engine (§13.3).

Mirrored Journal Entries across two legal companies:
  - Receivable: Dr Due From (this co) / Cr primary account   AND
                Dr counterparty account / Cr Due To (counterparty co)
  - Payable:    Dr primary account / Cr Due To (this co)    AND
                Dr Due From (counterparty co) / Cr counterparty account

Control accounts resolve via Account Mapping categories
("Intercompany Due To" / "Intercompany Due From"), falling back to any
GL Account flagged `intercompany_account` whose name matches Due To/Due From.
"""

import frappe
from frappe import _
from frappe.utils import flt, nowdate

from omnexa_accounting.utils.account_mapping import resolve_gl_account
from omnexa_accounting.utils.invoice_posting import _make_je


def _total(doc):
	return flt(doc.total_amount) or (flt(doc.amount) + flt(getattr(doc, "tax_amount", 0)))


def _find_flagged_ic_account(company, direction):
	"""Fallback: GL Account flagged intercompany_account matching Due To/Due From."""
	needle = "%%Due From%%" if direction == "from" else "%%Due To%%"
	rows = frappe.db.sql(
		"""SELECT name FROM `tabChart of Account`
		   WHERE company=%s AND intercompany_account=1
		     AND (account_name LIKE %s OR name LIKE %s)
		   ORDER BY is_group LIMIT 1""",
		(company, needle, needle),
	)
	return rows[0][0] if rows else None


def _ic_account(company, doc, kind):
	"""kind: 'due_from' | 'due_to' — explicit override wins, then mapping, then flag."""
	override = getattr(doc, f"{kind}_account", None)
	if override:
		return override
	cat = "Intercompany Due From" if kind == "due_from" else "Intercompany Due To"
	acc = resolve_gl_account(company, cat)
	if acc:
		return acc
	return _find_flagged_ic_account(company, "from" if kind == "due_from" else "to")


def _settle_account(doc, side):
	"""side: 'primary' | 'counterparty' — explicit override, then Cash mapping."""
	acc = getattr(doc, f"settlement_account_{side}", None)
	if acc:
		return acc
	company = doc.company if side == "primary" else doc.counterparty_company
	return resolve_gl_account(company, "Cash") or resolve_gl_account(company, "Bank")


def _fx_account(doc, gain):
	acc = getattr(doc, "fx_gain_account" if gain else "fx_loss_account", None)
	if acc:
		return acc
	return resolve_gl_account(doc.company, "Exchange Gain" if gain else "Exchange Loss")


def _post_je_pair(doc, reference, remarks, primary_lines, counterparty_lines):
	je_p = _make_je(
		company=doc.company, branch=getattr(doc, "branch", None),
		posting_date=doc.posting_date, reference=reference,
		remarks=remarks, lines=primary_lines,
	)
	je_c = _make_je(
		company=doc.counterparty_company, branch=None,
		posting_date=doc.posting_date, reference=reference,
		remarks=remarks, lines=counterparty_lines,
	)
	return je_p, je_c


def _line(account, debit=0.0, credit=0.0, **kw):
	line = {"account": account, "debit": flt(debit), "credit": flt(credit)}
	line.update(kw)
	return line


def resolve_accounts(doc):
	"""Return dict of resolved GL accounts; raises if critical ones missing."""
	co, cp = doc.company, doc.counterparty_company
	total_co = _total(doc)
	if doc.direction == "Receivable":
		need = {
			"due_from": _ic_account(co, doc, "due_from"),
			"due_to_cp": _ic_account(cp, doc, "due_to"),
			"primary": doc.primary_account or resolve_gl_account(co, "Other Income") or resolve_gl_account(co, "Income"),
			"counterparty": doc.counterparty_account or resolve_gl_account(cp, "Other Expense") or resolve_gl_account(cp, "Expense"),
		}
	else:
		need = {
			"due_to": _ic_account(co, doc, "due_to"),
			"due_from_cp": _ic_account(cp, doc, "due_from"),
			"primary": doc.primary_account or resolve_gl_account(co, "Other Expense") or resolve_gl_account(co, "Expense"),
			"counterparty": doc.counterparty_account or resolve_gl_account(cp, "Other Income") or resolve_gl_account(cp, "Income"),
		}
	missing = [k for k, v in need.items() if not v]
	if missing:
		frappe.throw(
			_("Cannot post intercompany transaction — unresolved accounts: {0}").format(", ".join(missing)),
			title=_("Intercompany"),
		)
	need["total"] = total_co
	return need


def post_transaction(doc) -> tuple[str, str]:
	"""Create the mirrored JE pair. Idempotent via `reference`."""
	if doc.journal_entry_primary and doc.journal_entry_counterparty:
		return doc.journal_entry_primary, doc.journal_entry_counterparty
	acc = resolve_accounts(doc)
	ref = f"ICT-{doc.name}"
	amt = acc["total"]
	kw = {}
	if getattr(doc, "activity", None):
		kw["activity"] = doc.activity
	if getattr(doc, "project", None):
		kw["project"] = doc.project

	if doc.direction == "Receivable":
		primary_lines = [
			_line(acc["due_from"], debit=amt, **kw),
			_line(acc["primary"], credit=amt, **kw),
		]
		counterparty_lines = [
			_line(acc["counterparty"], debit=amt),
			_line(acc["due_to_cp"], credit=amt),
		]
	else:
		primary_lines = [
			_line(acc["primary"], debit=amt, **kw),
			_line(acc["due_to"], credit=amt, **kw),
		]
		counterparty_lines = [
			_line(acc["due_from_cp"], debit=amt),
			_line(acc["counterparty"], credit=amt),
		]

	je_p, je_c = _post_je_pair(
		doc, ref,
		_("Intercompany {0} {1} — {2}").format(doc.transaction_type, doc.direction, doc.name),
		primary_lines, counterparty_lines,
	)
	doc.db_set({"journal_entry_primary": je_p, "journal_entry_counterparty": je_c, "posted_on": nowdate()})
	return je_p, je_c


def settle(doc, amount, settlement_date, settlement_rate=1.0, payment_reference=None, notes=None):
	"""Settle (part of) the open balance — mirrored cash↔control JEs + FX diff."""
	open_balance = _total(doc) - flt(doc.settled_amount)
	amt = flt(amount)
	if amt <= 0:
		frappe.throw(_("Settlement amount must be greater than zero."), title=_("Validation"))
	if amt > open_balance + 0.009:
		frappe.throw(
			_("Settlement {0} exceeds open balance {1}.").format(amt, open_balance),
			title=_("Validation"),
		)
	cash_p = _settle_account(doc, "primary")
	cash_c = _settle_account(doc, "counterparty")
	if not cash_p or not cash_c:
		frappe.throw(_("Settlement cash/bank account unresolved for one or both companies."), title=_("Intercompany"))

	# control legs
	if doc.direction == "Receivable":
		ctrl_p = _ic_account(doc.company, doc, "due_from")
		ctrl_c = _ic_account(doc.counterparty_company, doc, "due_to")
		primary_lines = [_line(cash_p, debit=amt), _line(ctrl_p, credit=amt)]
		counterparty_lines = [_line(ctrl_c, debit=amt), _line(cash_c, credit=amt)]
	else:
		ctrl_p = _ic_account(doc.company, doc, "due_to")
		ctrl_c = _ic_account(doc.counterparty_company, doc, "due_from")
		primary_lines = [_line(ctrl_p, debit=amt), _line(cash_p, credit=amt)]
		counterparty_lines = [_line(cash_c, debit=amt), _line(ctrl_c, credit=amt)]

	# FX difference is computed and stored for reconciliation reporting.
	# GL posting of the FX gain/loss leg is deferred — the rate model
	# (doc currency vs each company's base) needs a consolidation decision;
	# settlement JEs stay balanced at the settled amount.
	orig_rate = flt(doc.exchange_rate) or 1.0
	new_rate = flt(settlement_rate) or orig_rate
	fx = flt(amt) * (new_rate / orig_rate - 1.0) if orig_rate else 0.0
	if abs(fx) > 0.004 and not (_fx_account(doc, gain=fx > 0)):
		frappe.msgprint(
			_("FX difference {0} recorded — resolve an exchange gain/loss account to post it to GL.").format(fx),
			indicator="orange", title=_("Intercompany"),
		)

	ref = f"ICT-SET-{doc.name}-{len(doc.settlements) + 1}"
	je_p, je_c = _post_je_pair(
		doc, ref,
		_("Intercompany settlement {0} — {1}").format(doc.name, payment_reference or ""),
		primary_lines, counterparty_lines,
	)
	doc.append("settlements", {
		"settlement_date": settlement_date or nowdate(),
		"amount": amt,
		"settlement_exchange_rate": new_rate,
		"fx_difference": fx,
		"payment_reference": payment_reference or "",
		"journal_entry_primary": je_p,
		"journal_entry_counterparty": je_c,
		"notes": notes or "",
	})
	doc.db_set({
		"settled_amount": flt(doc.settled_amount) + amt,
		"fx_difference": flt(doc.fx_difference) + fx,
		"last_settlement_date": settlement_date or nowdate(),
		"status": "Settled" if flt(doc.settled_amount) + amt >= _total(doc) - 0.009 else "Partially Settled",
	})
	return je_p, je_c


def cancel_postings(doc):
	"""Cancel both mirrored JEs (only when fully unsettled)."""
	for field in ("journal_entry_primary", "journal_entry_counterparty"):
		je = getattr(doc, field, None)
		if je and frappe.db.get_value("Journal Entry", je, "docstatus") == 1:
			frappe.get_doc("Journal Entry", je).cancel()
