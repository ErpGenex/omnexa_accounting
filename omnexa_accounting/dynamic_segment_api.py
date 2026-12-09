# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Backend API for the Dynamic Account Segment Manager.

All segment configuration is company-scoped and versioned through
``CoA Segment Schema Version`` snapshots. The numbering engine only
consumes *Published* configurations (legacy NULL status counts as
published for backward compatibility).
"""

from __future__ import annotations

import frappe
from frappe import _

from omnexa_accounting.utils import dynamic_segments as ds


def _check_read():
	if not frappe.has_permission("CoA Settings", "read"):
		frappe.throw(_("Not permitted"), frappe.PermissionError)


def _check_write():
	if not (frappe.has_permission("CoA Settings", "write")
			or frappe.has_permission("CoA Settings", "create")):
		frappe.throw(_("Not permitted"), frappe.PermissionError)


@frappe.whitelist()
def get_manager_state(company: str) -> dict:
	"""Full state for the manager screen: settings, segments, versions."""
	_check_read()
	settings = ds.get_settings(company)
	segments = ds._raw_segments(company)
	versions = ds.list_schema_versions(company)
	catalog = ds.segment_catalog()
	return {
		"settings": settings,
		"segments": segments,
		"versions": versions,
		"catalog": catalog,
		"effective_count": len(ds.code_segments(
			ds.get_effective_segments(company))),
		"categories": list(ds.SEGMENT_CATEGORIES),
		"data_types": list(ds.DATA_TYPES),
	}


@frappe.whitelist()
def preview_configuration(company: str, segments=None, sample=None) -> dict:
	_check_read()
	if isinstance(segments, str):
		segments = frappe.parse_json(segments)
	if isinstance(sample, str):
		sample = frappe.parse_json(sample)
	return ds.preview_configuration(company, segments or [], sample or {})


@frappe.whitelist()
def validate_configuration(company: str, segments=None) -> dict:
	_check_read()
	if isinstance(segments, str):
		segments = frappe.parse_json(segments)
	norm = [ds.normalize_segment_payload(s, i + 1)
			for i, s in enumerate(segments or [])]
	return ds.validate_segment_config(norm, company)


@frappe.whitelist()
def save_draft(company: str, segments=None, summary: str | None = None) -> dict:
	_check_write()
	if isinstance(segments, str):
		segments = frappe.parse_json(segments)
	return ds.save_segments_draft(company, segments or [], summary)


@frappe.whitelist()
def publish(company: str, summary: str | None = None) -> dict:
	_check_write()
	return ds.publish_configuration(company, summary)


@frappe.whitelist()
def list_versions(company: str) -> list[dict]:
	_check_read()
	return ds.list_schema_versions(company)


@frappe.whitelist()
def preview_account_number(company: str, dims=None) -> dict:
	"""Render next account number under the *current published* config."""
	_check_read()
	from omnexa_accounting.utils.coa_numbering import preview_account_number as _p

	dims = frappe.parse_json(dims) if isinstance(dims, str) else (dims or {})
	return _p(company, dims.get("account_class"), dims.get("branch"),
			  dims.get("activity"), dims.get("project"),
			  dims.get("parent_account"))


@frappe.whitelist()
def resolve_account(name: str) -> dict:
	"""Resolve stored/parsed segment values for a GL Account."""
	_check_read()
	if not frappe.db.exists("Chart of Account", name):
		frappe.throw(_("GL Account {0} not found").format(name))
	return ds.resolve_account_segments(name)
