# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Derive a master record's ``name`` from ``<Company abbr>-<business code>``.

Used from each master controller's ``autoname()`` so new records are
addressable by their business identity instead of an internal hash.
Falls back to the default hash naming when the company/code needed for a
business name cannot be resolved.
"""

from __future__ import annotations

import frappe


def set_name_from_business_code(doc, *, doctype: str, code_field: str) -> None:
	if doc.name or frappe.flags.in_import:
		return

	company = doc.get("company")
	if not company:
		try:
			company = frappe.defaults.get_user_default("company")
		except Exception:
			company = None
	if not company:
		try:
			company = frappe.db.get_single_value("Global Defaults", "default_company")
		except Exception:
			company = None
	if not company:
		try:
			companies = frappe.get_all("Company", pluck="name", limit=2)
			if len(companies) == 1:
				company = companies[0]
		except Exception:
			company = None
	abbr = frappe.db.get_value("Company", company, "abbr") if company else None
	code = (doc.get(code_field) or "").strip()
	if not (abbr and code):
		return

	candidate = f"{abbr}-{code}"
	if not frappe.db.exists(doctype, candidate):
		doc.name = candidate
