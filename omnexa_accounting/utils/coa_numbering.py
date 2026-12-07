# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Segment-based professional CoA numbering engine.

The manager configures the *entire* account-number shape segment by segment
via ``CoA Settings.numbering_segments`` (child table ``CoA Numbering Segment``)
using the Dynamic Account Segment Manager. The segment count is dynamic —
not fixed at seven.

This module is a thin compatibility layer over
``omnexa_accounting.utils.dynamic_segments`` so legacy callers keep working.
"""

from __future__ import annotations

import frappe

from omnexa_accounting.utils.dynamic_segments import (
	build_account_number,
	get_effective_segments,
	preview_account_shape,
	preview_configuration,
)

SERIAL_TYPES = {"Serial"}


def _segments_for_company(company: str | None) -> list:
	"""Legacy accessor: effective code segments for the company."""
	return get_effective_segments(company)


def build_segmented_account_number(doc, company: str | None = None) -> str:
	"""Build the full account number from configured segments. '' if none."""
	return build_account_number(doc, company)


@frappe.whitelist()
def preview_account_number(company: str, account_class: str | None = None,
							branch: str | None = None, activity: str | None = None,
							parent_account: str | None = None,
							project: str | None = None) -> dict:
	"""Manager preview: render the next account number for given dimensions."""
	segments = get_effective_segments(company)
	sample = {
		"account_class": account_class, "branch": branch,
		"activity": activity, "project": project,
	}
	result = preview_configuration(company, _rows_to_dicts(segments), sample)
	shape = preview_account_shape(company, {
		"account_class": account_class, "branch": branch,
		"activity": activity, "project": project,
		"parent_account": parent_account,
	})
	number = ""
	if segments:
		doc = frappe._dict(company=company, account_class=account_class,
						  branch=branch, activity=activity, project=project,
						  parent_account=parent_account)
		number = build_account_number(doc, company)
	return {
		"account_number": number,
		"shape": shape["shape"],
		"parts": shape["parts"],
		"segment_count": result["current_segment_count"],
		"segments": [
			{
				"seq": s.get("seq"), "type": s.get("segment_type"),
				"key": s.get("segment_key"),
				"name_en": s.get("segment_name_en"), "name_ar": s.get("segment_name_ar"),
				"category": s.get("segment_category"),
				"value": s.get("value"), "length": s.get("length"),
				"pad_char": s.get("pad_char"), "separator": s.get("separator"),
				"required": s.get("is_required"),
				"general_value": s.get("general_value"),
				"active": s.get("is_active"),
			}
			for s in segments
		],
	}


def _rows_to_dicts(rows) -> list[dict]:
	return [dict(r) for r in rows]
