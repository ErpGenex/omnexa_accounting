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


def execute() -> None:
	from omnexa_accounting.utils.default_numbering_layout import default_layout
	from omnexa_accounting.utils.dynamic_segments import (
		publish_configuration, save_segments_draft)

	companies = {
		row.company for row in frappe.get_all(
			"CoA Settings", fields=["company"], distinct=True)
		if row.company
	}
	for company in sorted(companies):
		save_segments_draft(
			company, default_layout(),
			summary="8-segment numeric layout: company-branch-activity-project-"
					"cost_center-type-subtype-serial")
		publish_configuration(
			company,
			summary="Publish 8-segment numeric account numbering")
		frappe.logger("omnexa_accounting").info(
			"configure_segmented_numbering: published layout for %s", company)
