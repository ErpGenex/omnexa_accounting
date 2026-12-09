# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Backfill ``account_class``/``account_type`` on GL Accounts missing them.

Resolution order (first hit wins):
1. ``account_type`` when it already holds a valid class (Income→Revenue).
2. Parent account's resolved class (single-level; roots already carry class).
3. Name keywords (Rev*/Revenue/Income/Sales, Exp*/Cost/COGS, Asset,
   Liabilit*/Payable, Equity/Capital/Retained).

``ACT-*`` group roots are intentionally skipped: they are mixed-class
containers (Revenue + Expense + COGS children) and the hierarchy validator
only compares classes when the parent has one — giving them a single class
would break future child saves.

Idempotent and non-destructive: only fills empty fields, never overwrites.
"""

import re

import frappe
from frappe.utils import cint

from omnexa_accounting.omnexa_accounting.doctype.gl_account.gl_account import (
	_normalize_account_class,
)

_CLASSES = ("Asset", "Liability", "Equity", "Revenue", "Expense")

_NAME_RULES = (
	("Revenue", re.compile(r"\b(rev|revenue|income|sales|turnover)\b", re.I)),
	("Expense", re.compile(r"\b(exp|expense|cost|cogs|payroll|rent|repair|depreciation)\b", re.I)),
	("Liability", re.compile(r"\b(liabilit|payable|loan|borrow|debt)\w*", re.I)),
	("Equity", re.compile(r"\b(equity|capital|retained|reserve|share)\w*", re.I)),
	("Asset", re.compile(r"\b(asset|receivable|inventory|bank|cash|prepaid)\w*", re.I)),
)


def _class_from_name(name: str) -> str:
	for cls, rx in _NAME_RULES:
		if rx.search(name or ""):
			return cls
	return ""


def _resolve(doc: dict, parent_class: str) -> str:
	cls = _normalize_account_class(doc.get("account_type") or "")
	if cls in _CLASSES:
		return cls
	if parent_class in _CLASSES:
		return parent_class
	return _class_from_name(doc.get("account_name") or "")


def execute():
	rows = frappe.get_all(
		"Chart of Account",
		filters={"account_class": ["in", ("", None)]},
		fields=["name", "account_name", "account_type", "is_group",
				"parent_account", "activity"],
	)
	parent_cache: dict[str, str] = {}

	def parent_class_of(parent: str) -> str:
		if not parent:
			return ""
		if parent not in parent_cache:
			parent_cache[parent] = frappe.db.get_value(
				"Chart of Account", parent, "account_class") or ""
		return parent_cache[parent]

	updated = skipped = 0
	unresolved = []
	for row in rows:
		# ACT-* roots are mixed containers — class stays empty by design.
		if cint(row.is_group) and (row.account_name or "").startswith("ACT-"):
			skipped += 1
			continue
		cls = _resolve(row, parent_class_of(row.parent_account))
		if cls not in _CLASSES:
			unresolved.append(row.name)
			continue
		frappe.db.set_value(
			"Chart of Account", row.name,
			{"account_class": cls, "account_type": cls},
			update_modified=False,
		)
		updated += 1

	if unresolved:
		frappe.log_error(
			"Unresolved account_class for GL Accounts: " + ", ".join(unresolved[:50]),
			"backfill_gl_account_class",
		)
	frappe.db.commit()
	frappe.logger().info(
		"backfill_gl_account_class: updated=%s skipped_act_roots=%s unresolved=%s",
		updated, skipped, len(unresolved),
	)
