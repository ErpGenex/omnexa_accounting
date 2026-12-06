# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Publish the 8-segment dynamic account numbering layout.

Layout (dash-separated, zero-padded):

    company(2) - branch(3) - activity(3) - project(4)
    - cost_center(3) - main_account_type(2) - sub_account_type(2)
    - serial(5)

Dimensions without a value (e.g. project/cost center on the GL Account)
are skipped, so a typical account renders as
``01-002-003-0007-01-02-00125``.

Runs ``save_segments_draft`` + ``publish_configuration`` so the change is
snapshotted as a new ``CoA Segment Schema Version`` like any manual edit.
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


def _layout() -> list[dict]:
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


def execute() -> None:
	from omnexa_accounting.utils.dynamic_segments import (
		publish_configuration, save_segments_draft)

	companies = {
		row.company for row in frappe.get_all(
			"CoA Settings", fields=["company"], distinct=True)
		if row.company
	}
	for company in sorted(companies):
		save_segments_draft(
			company, _layout(),
			summary="8-segment numeric layout: company-branch-activity-project-"
					"cost_center-type-subtype-serial")
		publish_configuration(
			company,
			summary="Publish 8-segment numeric account numbering")
		frappe.logger("omnexa_accounting").info(
			"configure_segmented_numbering: published layout for %s", company)
