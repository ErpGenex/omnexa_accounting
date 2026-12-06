# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Stock ↔ GL reconciliation (G6).

Replays non-cancelled Stock Ledger Entries through the same inventory
account resolution used at posting time, then compares the implied
inventory balance per GL Account against the actual debit−credit posted
by Stock Entry journal entries.
"""

from __future__ import annotations

import frappe
from frappe.utils import flt

from omnexa_accounting.utils.inventory_accounting import _resolve_inventory_account


def reconcile_stock_gl(company: str | None = None) -> dict:
	conditions = ["s.is_cancelled = 0"]
	params: list = []
	if company:
		conditions.append("s.company = %s")
		params.append(company)
	where = " AND ".join(conditions)

	sles = frappe.db.sql(
		f"""
		SELECT s.company, s.warehouse, s.item, s.item_code,
		       s.qty_in, s.qty_out, s.valuation_rate
		FROM `tabStock Ledger Entry` s
		WHERE {where}
		""",
		params,
		as_dict=True,
	)

	expected: dict[tuple[str, str], float] = {}
	for row in sles:
		value = flt(row.qty_in) * flt(row.valuation_rate) - flt(row.qty_out) * flt(row.valuation_rate)
		if not value:
			continue
		account = _resolve_inventory_account(row.company, row.warehouse, row.item)
		if not account:
			expected[(row.company, "<unmapped>")] = expected.get((row.company, "<unmapped>"), 0.0) + value
			continue
		key = (row.company, account)
		expected[key] = expected.get(key, 0.0) + value

	je_conditions = ["j.docstatus = 1", "j.reference LIKE 'Stock Entry:%%'"]
	je_params: list = []
	if company:
		je_conditions.append("j.company = %s")
		je_params.append(company)
	actual_rows = frappe.db.sql(
		f"""
		SELECT j.company, a.account, SUM(a.debit - a.credit) AS net
		FROM `tabJournal Entry Account` a
		JOIN `tabJournal Entry` j ON j.name = a.parent
		WHERE {' AND '.join(je_conditions)}
		GROUP BY j.company, a.account
		""",
		je_params,
		as_dict=True,
	)
	# Only inventory-leg accounts matter: keep accounts present in expected.
	expected_accounts = {acc for (_c, acc) in expected}
	actual: dict[tuple[str, str], float] = {}
	for r in actual_rows:
		if r.account not in expected_accounts:
			continue
		actual[(r.company, r.account)] = float(r.net or 0)

	details = []
	differences = 0.0
	for key in sorted(set(expected) | set(actual)):
		exp = expected.get(key, 0.0)
		act = actual.get(key, 0.0)
		diff = round(exp - act, 4)
		if abs(diff) > 0.01:
			differences += 1
		details.append({
			"company": key[0], "account": key[1],
			"expected_from_sle": round(exp, 4),
			"actual_from_stock_jes": round(act, 4),
			"difference": diff,
		})

	return {
		"company": company,
		"sle_rows": len(sles),
		"accounts_checked": len(details),
		"differences": differences,
		"reconciled": differences == 0,
		"details": details,
	}
