# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Seed numeric ``segment_code`` values used by the dynamic account numbering.

* Adds a ``segment_code`` (Data) custom field on Company, Branch, Activity,
  Project and Cost Center so every organizational dimension can carry the
  numeric code that appears in ``GL Account.account_number``.
* Backfills ``Account Type.type_code`` from ``seq`` (zero-padded 2 digits).
* Assigns deterministic sequential codes to records that have none —
  existing non-empty values are never overwritten (idempotent).
"""

from __future__ import annotations

import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
from frappe.utils import cint

SEGMENT_CODE_DOCTYPES = ("Company", "Branch", "Activity", "Project", "Cost Center")


def _ensure_segment_code_field() -> None:
	fields = {
		dt: [{
			"fieldname": "segment_code",
			"label": "Segment Code",
			"fieldtype": "Data",
			"length": 8,
			"description": "Numeric code used in dynamic GL account numbering segments.",
			"insert_after": "name",
		}]
		for dt in SEGMENT_CODE_DOCTYPES
		if frappe.db.exists("DocType", dt)
	}
	if fields:
		create_custom_fields(fields, ignore_validate=True)


def _assign_codes(doctype: str, length: int) -> int:
	"""Give every record without a segment_code the next sequential code."""
	if not frappe.db.exists("DocType", doctype):
		return 0
	meta = frappe.get_meta(doctype)
	if not meta.has_field("segment_code"):
		return 0
	# fetch codes in Python — SQL NULL/'' semantics differ across backends
	all_rows = frappe.get_all(doctype, fields=["name", "segment_code"],
							  order_by="name asc")
	used = set()
	pending = []
	for row in all_rows:
		code = (row.segment_code or "").strip()
		if code:
			if code.isdigit():
				used.add(int(code))
		else:
			pending.append(row.name)
	if not pending:
		return 0
	n = 1
	assigned = 0
	for name in pending:
		while n in used:
			n += 1
		code = str(n).zfill(length)
		used.add(n)
		frappe.db.set_value(doctype, name, "segment_code", code, update_modified=False)
		assigned += 1
		n += 1
	return assigned


def _backfill_account_type_codes() -> int:
	if not frappe.db.exists("DocType", "Account Type"):
		return 0
	meta = frappe.get_meta("Account Type")
	if not meta.has_field("type_code"):
		return 0
	updated = 0
	for row in frappe.get_all(
		"Account Type",
		fields=["name", "seq", "type_code"],
	):
		if (row.type_code or "").strip():
			continue
		seq = cint(row.seq)
		if not seq:
			continue
		frappe.db.set_value(
			"Account Type", row.name, "type_code", str(seq).zfill(2),
			update_modified=False)
		updated += 1
	return updated


def execute() -> None:
	_ensure_segment_code_field()
	frappe.clear_cache(doctype="Custom Field")
	total = 0
	# company=2, branch=3, activity=3, project=4, cost_center=3 digits
	for dt, length in (
		("Company", 2), ("Branch", 3), ("Activity", 3),
		("Project", 4), ("Cost Center", 3),
	):
		total += _assign_codes(dt, length)
	type_codes = _backfill_account_type_codes()
	frappe.db.commit()
	frappe.logger("omnexa_accounting").info(
		"seed_segment_codes: assigned %s segment codes, %s type codes",
		total, type_codes)
