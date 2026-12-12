# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt
"""Seed a base unit row (factor 1) for every Item that has none.

Idempotent: items that already have ``item_units`` rows are skipped, and the
Item ``validate`` hook auto-seeds the base row whenever the table is empty,
so re-running this patch is safe.
"""

import frappe


def execute():
	if not frappe.db.exists("DocType", "ERPGenex Item Unit"):
		return

	items = frappe.get_all("Item", pluck="name")
	seeded = 0
	failed = []

	for name in items:
		has_rows = frappe.db.exists(
			"ERPGenex Item Unit",
			{"parent": name, "parenttype": "Item", "parentfield": "item_units"},
		)
		if has_rows:
			continue
		try:
			doc = frappe.get_doc("Item", name)
			if not doc.stock_uom:
				continue
			# Patches run outside any user branch/activity context; items
			# legitimately belong to many branches/activities, so bypass the
			# interactive org-scope guards (supported doc.flags escape hatches).
			doc.flags.ignore_branch_access = True
			doc.flags.ignore_org_scope = True
			doc.save(ignore_permissions=True)
			seeded += 1
		except Exception as exc:  # keep patch non-destructive; report at end
			failed.append((name, str(exc)[:200]))
			frappe.log_error(
				title=f"seed_item_base_units failed for {name}",
				message=str(exc),
			)

	frappe.logger().info(
		f"seed_item_base_units: seeded={seeded} skipped={len(items) - seeded - len(failed)} failed={len(failed)}"
	)
	if failed:
		frappe.logger().warning(
			"seed_item_base_units failures: " + "; ".join(f"{n}: {e}" for n, e in failed[:20])
		)
