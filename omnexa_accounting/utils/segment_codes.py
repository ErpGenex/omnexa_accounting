# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Auto-assign numeric ``segment_code`` / ``type_code`` on new records.

The numbering segments read these codes; without them a freshly created
Branch/Activity/Project/Cost Center (or Account Type) would render an
empty segment in generated account numbers. Assignment is sequential
per doctype and never overwrites an existing value (idempotent).
"""

from __future__ import annotations

import frappe

_SEGMENT_CODE_WIDTHS = {
	"Company": 2,
	"Branch": 3,
	"Activity": 3,
	"Project": 4,
	"Cost Center": 3,
}


def _next_free_code(doctype: str, code_field: str, width: int) -> str:
	used = set()
	for row in frappe.get_all(doctype, fields=["name", code_field]):
		code = str(row.get(code_field) or "").strip()
		if code.isdigit():
			used.add(int(code))
	n = 1
	while n in used:
		n += 1
	return str(n).zfill(width)


def ensure_segment_code(doc, method: str | None = None) -> None:
	"""doc_events ``validate`` hook for organizational dimension doctypes."""
	if (getattr(doc, "segment_code", None) or "").strip():
		return
	width = _SEGMENT_CODE_WIDTHS.get(doc.doctype)
	if not width:
		return
	meta = frappe.get_meta(doc.doctype)
	if not meta.has_field("segment_code"):
		return
	doc.segment_code = _next_free_code(doc.doctype, "segment_code", width)


def ensure_account_type_code(doc, method: str | None = None) -> None:
	"""doc_events ``validate`` hook for Account Type."""
	if (getattr(doc, "type_code", None) or "").strip():
		return
	meta = frappe.get_meta("Account Type")
	if not meta.has_field("type_code"):
		return
	seq = frappe.utils.cint(getattr(doc, "seq", 0) or 0)
	if seq:
		doc.type_code = str(seq).zfill(2)
	else:
		doc.type_code = _next_free_code("Account Type", "type_code", 2)
