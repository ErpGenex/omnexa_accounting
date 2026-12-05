# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Segment-based professional CoA numbering engine.

The manager configures the *entire* account-number shape segment by segment
via ``CoA Settings.numbering_segments`` (child table ``CoA Numbering Segment``).
When at least one segment row exists for the company, it takes precedence over
the legacy per-class masks and the ``ACCT-`` fallback.

Segment types:
  Fixed         — literal ``value``
  Account Class — leading non-placeholder part of the class mask (e.g. ``1``
                  from ``1xxx``), or ``value`` when set as override
  Company       — ``Company.abbr``
  Branch        — ``Branch.branch_code``
  Activity      — ``Activity.activity_code`` (via ``doc.activity``)
  Year          — current year (``YYYY``)
  Serial        — auto-increment, zero-padded to ``length`` digits; resolved
                  last so it can absorb uniqueness collisions
"""

from __future__ import annotations

import re

import frappe
from frappe.utils import nowdate

from omnexa_accounting.utils.coa_settings import get_company_masks

SERIAL_TYPES = {"Serial"}
_MAX_SERIAL_TRIES = 500


def _segments_for_company(company: str | None) -> list:
	if not company:
		return []
	settings = frappe.db.get_value(
		"CoA Settings", {"company": company}, "name"
	)
	if not settings:
		return []
	return frappe.get_all(
		"CoA Numbering Segment",
		filters={"parent": settings, "parenttype": "CoA Settings"},
		fields=["seq", "segment_type", "value", "length", "pad_char", "separator"],
		order_by="seq asc",
	)


def _pad(value: str, length: int, pad_char: str) -> str:
	if not length or length <= 0:
		return value
	pad = (pad_char or "0")[:1] or "0"
	return value.rjust(length, pad) if len(value) < length else value


def _class_prefix(company: str, account_class: str | None, override: str | None) -> str:
	if override and override.strip():
		return override.strip()
	mask = (get_company_masks(company).get(account_class or "") or "").strip()
	m = re.match(r"^[^xX]+", mask)
	return m.group(0) if m else ""


def _resolve_segment(seg: dict, doc, company: str) -> str | None:
	seg_type = (seg.get("segment_type") or "").strip()
	value = (seg.get("value") or "").strip()
	if seg_type == "Fixed":
		return value or None
	if seg_type == "Account Class":
		out = _class_prefix(company, getattr(doc, "account_class", None), value)
		return _pad(out, cint0(seg.get("length")), seg.get("pad_char") or "0") if out else None
	if seg_type == "Company":
		abbr = frappe.db.get_value("Company", company, "abbr") or ""
		return _pad(abbr, cint0(seg.get("length")), seg.get("pad_char") or "0") or None
	if seg_type == "Branch":
		branch = getattr(doc, "branch", None)
		if not branch:
			return None
		code = frappe.db.get_value("Branch", branch, "branch_code") or ""
		return _pad(code, cint0(seg.get("length")), seg.get("pad_char") or "0") or None
	if seg_type == "Activity":
		activity = getattr(doc, "activity", None)
		if not activity:
			return None
		code = frappe.db.get_value("Activity", activity, "activity_code") or ""
		return _pad(code, cint0(seg.get("length")), seg.get("pad_char") or "0") or None
	if seg_type == "Year":
		return str(nowdate())[:4]
	return None  # Serial handled separately


def cint0(v) -> int:
	try:
		return int(v or 0)
	except (TypeError, ValueError):
		return 0


def _render_prefix(segments: list, doc, company: str) -> tuple[str, dict | None]:
	"""Render all non-serial segments. Returns (prefix, serial_seg_or_None)."""
	parts = []
	serial_seg = None
	for seg in segments:
		seg_type = (seg.get("segment_type") or "").strip()
		if seg_type in SERIAL_TYPES:
			serial_seg = seg
			continue
		resolved = _resolve_segment(seg, doc, company)
		if resolved is None:
			continue
		sep = (seg.get("separator") or "")
		parts.append(f"{sep}{resolved}")
	return "".join(parts), serial_seg


def _next_serial(prefix: str, company: str, serial_seg: dict) -> str:
	length = cint0(serial_seg.get("length")) or 4
	pad_char = (serial_seg.get("pad_char") or "0")[:1] or "0"
	existing = {
		r[0]
		for r in frappe.db.sql(
			"""
			SELECT account_number FROM `tabGL Account`
			WHERE company <=> %s AND account_number IS NOT NULL AND account_number != ''
			""",
			(company,),
		)
	}
	for n in range(1, _MAX_SERIAL_TRIES + 1):
		candidate = prefix + str(n).rjust(length, pad_char)
		if candidate not in existing:
			return candidate
	return prefix + frappe.generate_hash(length=6).upper()


def build_segmented_account_number(doc, company: str | None = None) -> str:
	"""Build the full account number from configured segments. '' if none."""
	company = company or getattr(doc, "company", None)
	segments = _segments_for_company(company)
	if not segments:
		return ""
	prefix, serial_seg = _render_prefix(segments, doc, company)
	if serial_seg is not None:
		return _next_serial(prefix, company, serial_seg)
	return prefix or ""


@frappe.whitelist()
def preview_account_number(company: str, account_class: str | None = None,
							branch: str | None = None, activity: str | None = None,
							parent_account: str | None = None) -> dict:
	"""Manager preview: render the next account number for given dimensions."""
	doc = frappe._dict(
		company=company, account_class=account_class, branch=branch,
		activity=activity, parent_account=parent_account,
	)
	number = build_segmented_account_number(doc, company)
	segments = _segments_for_company(company)
	return {
		"account_number": number,
		"segment_count": len(segments),
		"segments": [
			{
				"seq": s.seq, "type": s.segment_type, "value": s.value,
				"length": s.length, "pad_char": s.pad_char, "separator": s.separator,
			}
			for s in segments
		],
	}
