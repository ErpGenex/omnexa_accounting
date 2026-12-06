# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Organizational dimension consistency checks (Company/Branch/Activity/Project).

Shared validator wired through ``doc_events`` for transactional docs that
carry ``activity``/``project`` fields. Read-only checks — never mutates data.
"""

from __future__ import annotations

import frappe
from frappe import _

_PROJECT_CACHE: dict[str, dict] = {}


def _project_info(project: str) -> dict:
	if project not in _PROJECT_CACHE:
		_PROJECT_CACHE[project] = frappe.db.get_value(
			"Project", project, ["company", "activity", "status"], as_dict=True
		) or {}
	return _PROJECT_CACHE[project]


def validate_org_dimensions(doc, method=None) -> None:
	"""Enforce project↔activity↔company consistency on any doc exposing the fields."""
	project = (getattr(doc, "project", None) or "").strip()
	activity = (getattr(doc, "activity", None) or "").strip()
	company = getattr(doc, "company", None)
	if not project:
		return
	info = _project_info(project)
	if not info:
		frappe.throw(
			_("{0}: Project {1} does not exist.").format(doc.doctype, project),
			title=_("Project"),
		)
	if company and info.get("company") and info.company != company:
		frappe.throw(
			_("{0}: Project {1} belongs to a different company.").format(doc.doctype, project),
			title=_("Company"),
		)
	p_activity = (info.get("activity") or "").strip()
	if activity and p_activity and p_activity != activity:
		frappe.throw(
			_("{0}: Project {1} belongs to activity {2}, not {3}.").format(
				doc.doctype, project, p_activity, activity
			),
			title=_("Activity"),
		)
	if (info.get("status") or "") in ("Completed", "Cancelled"):
		frappe.throw(
			_("{0}: Project {1} is {2} and cannot be used.").format(
				doc.doctype, project, info.status
			),
			title=_("Project"),
		)
