# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Default 8-segment numeric account-numbering layout.

Single source of truth for the canonical layout so that *any* company —
including ones created long after install — gets the same published
schema without manual setup. Used by:

* ``patches/v1_0/configure_segmented_numbering`` (existing companies)
* ``on_company_update`` hook below (new companies, any site)
"""

from __future__ import annotations

import frappe


def _segment(seq: int, key: str, en: str, ar: str, category: str,
			 seg_type: str, length: int, value: str = "",
			 data_type: str = "Code") -> dict:
	return {
		"seq": seq,
		"segment_key": key,
		"segment_name_en": en,
		"segment_name_ar": ar,
		"segment_category": category,
		"data_type": data_type,
		"segment_type": seg_type,
		"value": value,
		"length": length,
		"pad_char": "0",
		"separator": "-",
		"is_required": 0,
		"allow_general_value": 0,
		"general_value": "",
		"is_active": 1,
		"include_in_account_code": 1,
		"include_in_account_combination": 1,
	}


def default_layout() -> list[dict]:
	"""company(2)-branch(3)-activity(3)-project(4)-cost_center(3)-type(2)-subtype(2)-serial(5)."""
	return [
		_segment(1, "company", "Company", "الشركة", "Organizational",
				 "Company", 2, value="segment_code"),
		_segment(2, "branch", "Branch", "الفرع", "Organizational",
				 "Branch", 3, value="segment_code"),
		_segment(3, "activity", "Activity", "النشاط", "Organizational",
				 "Activity", 3, value="segment_code"),
		_segment(4, "project", "Project", "المشروع", "Project",
				 "Project", 4, value="segment_code"),
		_segment(5, "cost_center", "Cost Center", "مركز التكلفة", "Accounting",
				 "Cost Center", 3, value="segment_code"),
		_segment(6, "main_account_type", "Account Type", "نوع الحساب", "Accounting",
				 "Main Account Type Code", 2),
		_segment(7, "sub_account_type", "Sub Account Type", "النوع الفرعي", "Accounting",
				 "Sub Account Type Code", 2),
		_segment(8, "serial", "Serial", "تسلسل", "Accounting",
				 "Serial", 5),
	]


def _ensure_coa_settings_row(company: str) -> str | None:
	"""Create the CoA Settings row for a company if missing (same defaults as install)."""
	name = frappe.db.get_value("CoA Settings", {"company": company}, "name")
	if name:
		return name
	doc = frappe.get_doc({
		"doctype": "CoA Settings",
		"company": company,
		"enable_numbering_engine": 1,
		"default_consolidation_view": 0,
		"manual_number_override_roles": "System Manager\nAccounts Manager",
		"asset_mask": "1xxx",
		"liability_mask": "2xxx",
		"equity_mask": "3xxx",
		"revenue_mask": "4xxx",
		"expense_mask": "5xxx",
		"require_group_reporting_tag_for_intercompany": 1,
		"enforce_account_currency_match": 1,
		"allow_direct_posting_default": 1,
	})
	doc.flags.ignore_permissions = True
	doc.insert()
	return doc.name


def ensure_company_numbering_layout(company: str | None) -> None:
	"""Publish the default 8-segment layout for ``company`` when it has none.

	No-op when the company already has a published schema version or any
	numbering segments configured — never overwrites a customized layout.
	"""
	if not company:
		return
	from omnexa_accounting.utils.dynamic_segments import (
		get_settings, publish_configuration, save_segments_draft)

	settings_name = _ensure_coa_settings_row(company)
	if not settings_name:
		return
	settings = get_settings(company)
	if cint(settings.get("schema_version")) > 0:
		return
	seg_count = frappe.db.count(
		"CoA Numbering Segment",
		filters={"parent": settings_name, "parenttype": "CoA Settings"},
	)
	if seg_count:
		return
	save_segments_draft(
		company, default_layout(),
		summary="Default 8-segment numeric layout (auto-provisioned)")
	publish_configuration(
		company,
		summary="Publish default 8-segment numeric account numbering")


def on_company_update(doc, method=None) -> None:
	"""``on_update`` hook — provision numbering for newly created companies."""
	try:
		ensure_company_numbering_layout(getattr(doc, "name", None))
	except Exception:
		frappe.log_error(frappe.get_traceback(),
						 "omnexa_accounting: ensure company numbering layout")


def cint(value) -> int:
	try:
		return int(value or 0)
	except (TypeError, ValueError):
		return 0
