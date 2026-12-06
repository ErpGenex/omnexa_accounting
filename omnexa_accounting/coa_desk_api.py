# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Backend API for the unified Chart of Accounts desk page (دليل حسابات).

Thin orchestration over the existing GL Account / Account Type /
CoA Settings machinery — no business-logic duplication.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt

_ALLOWED_ACCOUNT_FIELDS = {
	"account_number", "manual_number_override", "account_name", "account_name_ar",
	"company", "branch", "activity", "is_group", "account_class", "account_type",
	"posting_type", "main_account_type", "sub_account_type", "pl_bucket",
	"cash_flow_section", "working_capital_bucket", "consolidation_account_code",
	"group_reporting_tag", "intercompany_account", "is_stock_valuation",
	"is_reconcilable", "is_bank_account", "is_cash_account", "is_tax_account",
	"is_inventory_account", "allow_direct_posting", "requires_cost_center",
	"requires_project", "account_currency", "is_frozen", "parent_account",
	"external_reference",
}

_GL_FIELDS = [
	"name", "account_number", "account_name", "account_name_ar", "account_label",
	"tree_label", "company", "branch", "activity", "is_group", "account_class",
	"account_type", "posting_type", "main_account_type", "sub_account_type",
	"pl_bucket", "cash_flow_section", "working_capital_bucket",
	"consolidation_account_code", "group_reporting_tag", "intercompany_account",
	"is_stock_valuation", "is_reconcilable", "is_bank_account", "is_cash_account",
	"is_tax_account", "is_inventory_account", "allow_direct_posting",
	"requires_cost_center", "requires_project", "account_currency", "is_frozen",
	"parent_account", "external_reference", "modified",
]


def _check_read():
	if not frappe.has_permission("GL Account", "read"):
		frappe.throw(_("Not permitted"), frappe.PermissionError)


def _check_write():
	if not (frappe.has_permission("GL Account", "write") or frappe.has_permission("GL Account", "create")):
		frappe.throw(_("Not permitted"), frappe.PermissionError)


@frappe.whitelist()
def get_companies() -> list[dict]:
	_check_read()
	return frappe.get_all(
		"Company",
		filters={"status": "Active"},
		fields=["name", "abbr", "default_currency"],
		order_by="name",
	)


@frappe.whitelist()
def get_branches(company: str) -> list[dict]:
	_check_read()
	return frappe.get_all(
		"Branch",
		filters={"company": company, "status": "Active"},
		fields=["name", "branch_code"],
		order_by="name",
	)


@frappe.whitelist()
def get_activities(company: str | None = None) -> list[dict]:
	_check_read()
	return frappe.get_all(
		"Activity",
		filters={"status": "Active"},
		fields=["name", "activity_code", "app_slug"],
		order_by="name",
	)


@frappe.whitelist()
def get_coa_stats(company: str) -> dict:
	_check_read()
	rows = frappe.get_all(
		"GL Account",
		filters={"company": company},
		fields=["account_class", "is_group", "posting_type", "is_frozen"],
	)
	stats = {"total": len(rows), "groups": 0, "posting": 0, "frozen": 0, "by_class": {}}
	for r in rows:
		if cint0(r.is_group):
			stats["groups"] += 1
		else:
			stats["posting"] += 1
		if cint0(r.is_frozen):
			stats["frozen"] += 1
		cls = r.account_class or "Unclassified"
		stats["by_class"][cls] = stats["by_class"].get(cls, 0) + 1
	return stats


@frappe.whitelist()
def get_coa_tree(company: str, branch: str | None = None, query: str | None = None) -> list[dict]:
	"""Flat account rows for client-side tree building (lft/rgt order)."""
	_check_read()
	filters = {"company": company}
	if branch:
		filters["branch"] = branch
	fields = _GL_FIELDS + ["lft", "rgt"]
	rows = frappe.get_all(
		"GL Account",
		filters=filters,
		fields=fields,
		order_by="lft asc",
		limit_page_length=0,
	)
	q = (query or "").strip().lower()
	if q:
		rows = [
			r for r in rows
			if q in (r.account_number or "").lower()
			or q in (r.account_name or "").lower()
			or q in (r.account_name_ar or "").lower()
			or q in (r.account_label or "").lower()
			or q in (r.display_code or "").lower()
		]
	for r in rows:
		for k, v in list(r.items()):
			if hasattr(v, "isoformat"):
				r[k] = str(v)
	return rows


@frappe.whitelist()
def get_account(name: str) -> dict:
	_check_read()
	if not frappe.db.exists("GL Account", name):
		frappe.throw(_("Account not found"), frappe.DoesNotExistError)
	doc = frappe.get_doc("GL Account", name)
	return doc.as_dict()


@frappe.whitelist()
def save_account(payload: dict | str) -> dict:
	"""Create or update a GL Account. ``payload.name`` present → update."""
	_check_write()
	import json

	if isinstance(payload, str):
		payload = json.loads(payload)
	payload = {k: v for k, v in (payload or {}).items() if k in _ALLOWED_ACCOUNT_FIELDS or k == "name"}
	name = payload.pop("name", None)
	if name:
		doc = frappe.get_doc("GL Account", name)
		for k, v in payload.items():
			doc.set(k, v)
	else:
		doc = frappe.new_doc("GL Account")
		for k, v in payload.items():
			doc.set(k, v)
	doc.save()
	frappe.db.commit()
	return {"ok": True, "name": doc.name, "account_number": doc.account_number}


@frappe.whitelist()
def preview_account_number(company: str, account_class: str | None = None,
							branch: str | None = None, activity: str | None = None,
							parent_account: str | None = None) -> dict:
	_check_read()
	from omnexa_accounting.utils.coa_numbering import preview_account_number as _preview

	return _preview(company, account_class, branch, activity, parent_account)


@frappe.whitelist()
def get_numbering_config(company: str) -> dict:
	_check_read()
	from omnexa_accounting.utils.coa_settings import get_coa_settings, get_company_masks

	settings_name = frappe.db.get_value("CoA Settings", {"company": company}, "name")
	segments = []
	masks = get_company_masks(company) or {}
	if settings_name:
		segments = frappe.get_all(
			"CoA Numbering Segment",
			filters={"parent": settings_name, "parenttype": "CoA Settings"},
			fields=["seq", "segment_type", "value", "length", "pad_char", "separator"],
			order_by="seq asc",
		)
	return {
		"settings": settings_name,
		"segments": segments,
		"masks": masks,
		"engine_enabled": bool(frappe.db.get_value("CoA Settings", settings_name, "enable_numbering_engine")) if settings_name else False,
	}


# ---------- Account Type management ----------

_TYPE_FIELDS = [
	"name", "type_name", "label_ar", "account_class", "parent_type", "is_main",
	"is_active", "level", "seq", "default_pl_bucket", "default_cash_flow_section",
	"default_working_capital_bucket", "description",
]


@frappe.whitelist()
def get_account_types() -> dict:
	_check_read()
	rows = frappe.get_all(
		"Account Type",
		fields=_TYPE_FIELDS,
		order_by="is_main desc, seq asc, type_name asc",
	)
	main = [r for r in rows if cint0(r.is_main) or not r.parent_type]
	subs = [r for r in rows if not (cint0(r.is_main) or not r.parent_type)]
	# safety: treat level>0 as sub even if is_main flag drifted
	subs = [r for r in subs if cint0(r.level) > 0]
	main = [r for r in main if cint0(r.level) == 0]
	return {"main": main, "subs": subs, "all": rows}


@frappe.whitelist()
def save_account_type(payload: dict | str) -> dict:
	_check_write()
	import json

	if isinstance(payload, str):
		payload = json.loads(payload)
	allowed = set(_TYPE_FIELDS) - {"name", "level"}
	payload = {k: v for k, v in (payload or {}).items() if k in allowed}
	name = (payload.pop("name", None) or "").strip() or (payload.get("type_name") or "").strip()
	if not name:
		frappe.throw(_("type_name is required"))
	if frappe.db.exists("Account Type", name):
		doc = frappe.get_doc("Account Type", name)
		for k, v in payload.items():
			doc.set(k, v)
	else:
		payload["type_name"] = name
		doc = frappe.new_doc("Account Type")
		for k, v in payload.items():
			doc.set(k, v)
	doc.insert() if doc.is_new() else doc.save()
	frappe.db.commit()
	return {"ok": True, "name": doc.name}


@frappe.whitelist()
def get_type_usage(name: str) -> dict:
	_check_read()
	return {
		"main_usage": frappe.db.count("GL Account", {"main_account_type": name}),
		"sub_usage": frappe.db.count("GL Account", {"sub_account_type": name}),
	}


def cint0(v) -> int:
	try:
		return int(flt(v))
	except Exception:
		return 0
