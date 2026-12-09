# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Backfill ``segment_values`` / ``account_schema_version`` on GL Accounts.

Non-destructive metadata sync: never touches ``account_number`` or any
financial field. Idempotent — skips accounts that already have values.
Runs once per site via patches.txt; safe to re-run manually.
"""

from __future__ import annotations

import json

import frappe


def execute() -> None:
	from omnexa_accounting.utils.dynamic_segments import (
		get_effective_segments,
		get_settings,
		resolve_doc_segments,
	)

	companies = frappe.get_all(
		"CoA Settings",
		fields=["company"],
		pluck="company",
	)
	updated = 0
	for company in companies:
		segments = get_effective_segments(company)
		if not segments:
			continue
		settings = get_settings(company)
		schema_version = settings.get("schema_version") or 0
		rows = frappe.get_all(
			"Chart of Account",
			filters={
				"company": company,
				"segment_values": ["in", ("", None)],
			},
			pluck="name",
		)
		for name in rows:
			doc = frappe.get_doc("Chart of Account", name)
			values = resolve_doc_segments(doc, company)
			payload = json.dumps(values, default=str, ensure_ascii=False) if values else None
			frappe.db.set_value(
				"Chart of Account",
				name,
				{
					"segment_values": payload,
					"account_schema_version": schema_version,
				},
				update_modified=False,
			)
			updated += 1
	frappe.db.commit()
	frappe.logger().info(f"backfill_gl_segment_values: updated {updated} accounts")
