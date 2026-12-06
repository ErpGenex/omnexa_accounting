# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Rename hash-named Cost Centers to ``{company}-{cost_center_name}``.

``frappe.rename_doc`` rewrites every Link reference (Journal Entry
Account, Sales/Purchase Invoice items, budgets, etc.) so the change is
safe. Idempotent: only hash-looking names are renamed.
"""

from __future__ import annotations

import re

import frappe

_HASH_NAME = re.compile(r"^[a-z0-9]{10}$")


def execute() -> None:
	if not frappe.db.exists("DocType", "Cost Center"):
		return
	renamed = 0
	for row in frappe.get_all(
		"Cost Center",
		fields=["name", "company", "cost_center_name"],
		order_by="creation asc",
	):
		if not _HASH_NAME.match(row.name or ""):
			continue
		new_name = "{}-{}".format(
			row.company or "", (row.cost_center_name or "").strip()
		).strip("-")
		if not new_name or new_name == row.name:
			continue
		if frappe.db.exists("Cost Center", new_name):
			frappe.log_error(
				"Cost Center rename skipped (target exists): {} -> {}".format(
					row.name, new_name),
				"rename_cost_centers_readable")
			continue
		frappe.rename_doc("Cost Center", row.name, new_name)
		renamed += 1
	frappe.db.commit()
	frappe.logger("omnexa_accounting").info(
		"rename_cost_centers_readable: renamed %s cost centers", renamed)
