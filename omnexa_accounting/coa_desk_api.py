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
	if not frappe.has_permission("Chart of Account", "read"):
		frappe.throw(_("Not permitted"), frappe.PermissionError)


def _check_write():
	if not (frappe.has_permission("Chart of Account", "write") or frappe.has_permission("Chart of Account", "create")):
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
		filters={"status": "Active", "is_system": 0},
		fields=["name", "activity_code", "activity_name_en", "activity_name_ar", "app_slug"],
		order_by="name",
	)


def _desk_scope() -> dict:
	"""Company/branch/activity from the global desk (navbar) context."""
	try:
		from omnexa_core.omnexa_core.session_context import get_view_context
		ctx = get_view_context() or {}
	except Exception:
		ctx = {}
	return {
		"company": ctx.get("company"),
		"branch": None if ctx.get("view_all_branches") else ctx.get("branch"),
		"activity": ctx.get("selected_activity"),
		"label": ctx.get("label"),
	}


def _resolve_scope(company=None, branch=None, activity=None) -> tuple:
	"""Explicit args win; empty args fall back to the global desk context."""
	sc = _desk_scope()
	company = company or sc["company"]
	branch = branch if branch is not None else sc["branch"]
	activity = activity or sc["activity"]
	return company, branch, activity


@frappe.whitelist()
def get_desk_scope() -> dict:
	"""Current global scope for page headers / form defaults."""
	_check_read()
	return _desk_scope()


@frappe.whitelist()
def get_coa_stats(company: str | None = None, branch: str | None = None, activity: str | None = None) -> dict:
	_check_read()
	company, branch, activity = _resolve_scope(company, branch, activity)
	if not company:
		return {"total": 0, "groups": 0, "posting": 0, "frozen": 0, "by_class": {}}
	filters = {"company": company, "is_group": 0}
	if branch:
		filters["branch"] = branch
	if activity:
		filters["activity"] = activity
	rows = frappe.get_all(
		"Chart of Account",
		filters=filters,
		fields=["account_class", "is_group", "posting_type", "is_frozen"],
	)
	stats = {"total": 0, "groups": 0, "posting": 0, "frozen": 0, "by_class": {}}
	for r in rows:
		if cint0(r.is_frozen):
			stats["frozen"] += 1
		cls = r.account_class or "Unclassified"
		stats["by_class"][cls] = stats["by_class"].get(cls, 0) + 1
	# COA split: group/header nodes live in "Chart of Account".
	coa_filters = {"company": company}
	if branch:
		coa_filters["branch"] = branch
	if activity:
		coa_filters["activity"] = activity
	coa_rows = frappe.get_all(
		"Chart of Account",
		filters=coa_filters,
		fields=["account_class"],
	)
	stats["groups"] = len(coa_rows)
	stats["posting"] = len(rows)
	stats["total"] = stats["groups"] + stats["posting"]
	for r in coa_rows:
		cls = r.account_class or "Unclassified"
		stats["by_class"][cls] = stats["by_class"].get(cls, 0) + 1
	return stats


@frappe.whitelist()
def get_coa_tree(company: str | None = None, branch: str | None = None, activity: str | None = None, query: str | None = None) -> list[dict]:
	"""Flat account rows for client-side tree building (lft/rgt order)."""
	_check_read()
	company, branch, activity = _resolve_scope(company, branch, activity)
	if not company:
		return []
	filters = {"company": company, "is_group": 0}
	if branch:
		filters["branch"] = branch
	if activity:
		filters["activity"] = activity
	fields = _GL_FIELDS + ["lft", "rgt"]
	rows = frappe.get_all(
		"Chart of Account",
		filters=filters,
		fields=fields,
		order_by="lft asc",
		limit_page_length=0,
	)
	# COA split: prepend group/header nodes from "Chart of Account" so the
	# client-side tree (keyed on parent_account -> name) renders the full
	# hierarchy. GL leaves keep posting flags; COA rows are groups.
	coa_filters = {"company": company}
	if branch:
		coa_filters["branch"] = branch
	if activity:
		coa_filters["activity"] = activity
	coa_rows = frappe.get_all(
		"Chart of Account",
		filters=coa_filters,
		fields=[
			"name", "account_number", "account_name", "account_name_ar",
			"account_label", "tree_label", "company", "branch", "activity",
			"account_class", "account_type", "main_account_type",
			"sub_account_type", "parent_account", "lft", "rgt", "modified",
		],
		order_by="lft asc",
		limit_page_length=0,
	)
	coa_out = []
	for r in coa_rows:
		row = dict(r)
		row["is_group"] = 1
		row["posting_type"] = "Header"
		row["node_type"] = "coa"
		for k in ("is_frozen", "allow_direct_posting", "pl_bucket",
				  "cash_flow_section", "working_capital_bucket",
				  "consolidation_account_code", "group_reporting_tag",
				  "intercompany_account", "is_stock_valuation",
				  "is_reconcilable", "is_bank_account", "is_cash_account",
				  "is_tax_account", "is_inventory_account",
				  "requires_cost_center", "requires_project",
				  "account_currency", "external_reference",
				  "display_code", "manual_number_override"):
			row.setdefault(k, None)
		coa_out.append(row)
	for r in rows:
		r["node_type"] = "gl"
	rows = coa_out + list(rows)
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
def get_parent_candidates(company: str | None = None,
						  main_account_type: str | None = None,
						  sub_account_type: str | None = None,
						  account_class: str | None = None) -> list[dict]:
	"""Group accounts (Chart of Account, is_group=1) eligible as parents.

	Filtered by the chosen account class / main / sub account types so the
	account form only offers parents that match the new account's typing.
	"""
	_check_read()
	company, _branch, _activity = _resolve_scope(company, None, None)
	if not company:
		return []
	rows = frappe.get_all(
		"Chart of Account",
		filters={"company": company, "is_group": 1},
		fields=["name", "account_number", "account_name", "account_name_ar",
				"account_label", "tree_label", "account_class",
				"main_account_type", "sub_account_type", "parent_account",
				"lft", "rgt"],
		order_by="lft asc",
		limit_page_length=0,
	)
	# Type-aware matching: a parent is eligible when each chosen criterion
	# either matches its stored type or the parent is untyped in that slot.
	# For the main type we also accept ancestors — e.g. a group typed
	# "Current Assets" can parent an account typed "Bank" (child of Current
	# Assets) only when the *main* selection is Current Assets/Assets.
	chain_cache: dict = {}

	def type_chain(type_name: str | None) -> set:
		if not type_name:
			return set()
		if type_name in chain_cache:
			return chain_cache[type_name]
		chain = set()
		seen = set()
		cur = type_name
		while cur and cur not in seen:
			seen.add(cur)
			chain.add(cur)
			cur = frappe.db.get_value("Account Type", cur, "parent_type")
		chain_cache[type_name] = chain
		return chain

	def eligible(r) -> bool:
		if account_class and r.get("account_class") \
				and r["account_class"] != account_class:
			return False
		if main_account_type:
			# match against the group's main type or (fallback) its sub type
			anchors = [r.get("main_account_type"), r.get("sub_account_type")]
			if not any(main_account_type in type_chain(a) for a in anchors if a):
				return False
		if sub_account_type and r.get("sub_account_type") \
				and not (type_chain(r["sub_account_type"]) & type_chain(sub_account_type)):
			return False
		return True

	return [r for r in rows if eligible(r)]


@frappe.whitelist()
def get_account(name: str) -> dict:
	_check_read()
	if not frappe.db.exists("Chart of Account", name):
		frappe.throw(_("Account not found"), frappe.DoesNotExistError)
	doc = frappe.get_doc("Chart of Account", name)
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
		doc = frappe.get_doc("Chart of Account", name)
		for k, v in payload.items():
			doc.set(k, v)
	else:
		doc = frappe.new_doc("Chart of Account")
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
	meta = {}
	if settings_name:
		segments = frappe.get_all(
			"CoA Numbering Segment",
			filters={"parent": settings_name, "parenttype": "CoA Settings"},
			fields=[
				"seq", "segment_key", "segment_name_en", "segment_name_ar",
				"segment_category", "data_type", "segment_type", "value",
				"length", "pad_char", "separator", "is_required",
				"allow_general_value", "general_value", "parent_segment",
				"validation_rule", "is_active", "include_in_account_code",
				"include_in_account_combination", "effective_from", "effective_to",
			],
			order_by="seq asc",
		)
		meta = frappe.db.get_value(
			"CoA Settings", settings_name,
			["config_status", "schema_version", "published_at", "published_by"],
			as_dict=True) or {}
	return {
		"settings": settings_name,
		"segments": segments,
		"masks": masks,
		"config_status": meta.get("config_status") or "Published",
		"schema_version": meta.get("schema_version") or 0,
		"published_at": meta.get("published_at"),
		"published_by": meta.get("published_by"),
		"engine_enabled": bool(frappe.db.get_value("CoA Settings", settings_name, "enable_numbering_engine")) if settings_name else False,
	}


# ---------- Account Type management ----------

_TYPE_FIELDS = [
	"name", "type_name", "type_code", "label_ar", "account_class", "parent_type", "is_main",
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
		"main_usage": frappe.db.count("Chart of Account", {"main_account_type": name}),
		"sub_usage": frappe.db.count("Chart of Account", {"sub_account_type": name}),
	}


def cint0(v) -> int:
	try:
		return int(flt(v))
	except Exception:
		return 0


# ---------- Activity accounts management ----------

_ACTIVITY_FIELDS = [
	"name", "activity_code", "activity_name_en", "activity_name_ar", "status",
	"default_income_account", "default_expense_account", "default_cogs_account",
]


@frappe.whitelist()
def get_activity_overview(company: str | None = None, activity: str | None = None) -> dict:
	"""Per-activity CoA overview for a company: root node, account counts,
	default accounts and posted journal-line counts.

	Scope resolves from the global desk context when args are omitted;
	``activity`` narrows the table to the navbar-selected activity.
	"""
	_check_read()
	company, _branch, activity = _resolve_scope(company, None, activity)
	if not company:
		return {"activities": [], "general": {"gl_accounts": 0, "journal_lines": 0}}
	filters = {"status": "Active", "is_system": 0}
	if activity:
		filters["name"] = activity
	activities = frappe.get_all(
		"Activity",
		filters=filters,
		fields=_ACTIVITY_FIELDS,
		order_by="activity_name_en asc",
	)
	# GL Account counts per activity (NULL/empty -> general bucket)
	gl_counts = dict(
		frappe.db.sql(
			"""SELECT COALESCE(NULLIF(activity,''),'') k, COUNT(*) c
			   FROM `tabChart of Account` WHERE company=%s GROUP BY k""",
			(company,),
		)
	)
	# Journal Entry lines per activity (submitted docs only)
	je_counts = dict(
		frappe.db.sql(
			"""SELECT COALESCE(NULLIF(jea.activity,''),'') k, COUNT(*) c
			   FROM `tabJournal Entry Account` jea
			   JOIN `tabJournal Entry` je ON je.name = jea.parent
			   WHERE je.company=%s AND je.docstatus=1 GROUP BY k""",
			(company,),
		)
	)
	# Existing activity roots: ACT-{code} nodes now live in Chart of Account.
	roots = dict(
		frappe.db.sql(
			"""SELECT account_name, name FROM `tabChart of Account`
			   WHERE company=%s AND account_name LIKE 'ACT-%%'""",
			(company,),
		)
	)
	out = []
	for a in activities:
		code = a.activity_code or a.name
		root_name = f"ACT-{code}"
		a["gl_accounts"] = cint0(gl_counts.get(a.name, 0))
		a["journal_lines"] = cint0(je_counts.get(a.name, 0))
		a["root_account"] = roots.get(root_name)
		out.append(a)
	general = {
		"gl_accounts": cint0(gl_counts.get("", 0)),
		"journal_lines": cint0(je_counts.get("", 0)),
	}
	return {"activities": out, "general": general}


@frappe.whitelist()
def get_posting_accounts(company: str | None = None, activity: str | None = None) -> list[dict]:
	"""Leaf posting accounts for default-account pickers.

	Scope resolves from the global desk context; when an activity is
	selected, accounts tagged to OTHER activities are excluded (untagged
	"general" accounts remain available).
	"""
	_check_read()
	company, _branch, activity = _resolve_scope(company, None, activity)
	if not company:
		return []
	filters = {"company": company, "is_group": 0}
	rows = frappe.get_all(
		"Chart of Account",
		filters=filters,
		fields=["name", "account_number", "account_name", "account_name_ar", "account_label", "activity"],
		order_by="account_number asc",
		limit_page_length=0,
	)
	if activity:
		rows = [r for r in rows if not r.get("activity") or r.activity == activity]
	for r in rows:
		for k, v in list(r.items()):
			if hasattr(v, "isoformat"):
				r[k] = str(v)
	return rows


@frappe.whitelist()
def save_activity_defaults(activity: str, default_income_account: str | None = None,
						   default_expense_account: str | None = None,
						   default_cogs_account: str | None = None) -> dict:
	"""Update an Activity's default GL accounts (leaf posting accounts only)."""
	if not frappe.has_permission("Activity", "write"):
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	if not frappe.db.exists("Activity", activity):
		frappe.throw(_("Unknown Activity: {0}").format(activity), frappe.DoesNotExistError)
	updates = {
		"default_income_account": default_income_account,
		"default_expense_account": default_expense_account,
		"default_cogs_account": default_cogs_account,
	}
	for field, acc in updates.items():
		if acc:
			ok = frappe.db.get_value(
				"Chart of Account", acc, ["is_group", "allow_direct_posting"], as_dict=True
			)
			if not ok:
				frappe.throw(_("Invalid account for {0}: {1}").format(field, acc))
			if cint0(ok.is_group):
				frappe.throw(_("Account {0} is a group account").format(acc))
	doc = frappe.get_doc("Activity", activity)
	for k, v in updates.items():
		doc.set(k, v or None)
	doc.save()
	frappe.db.commit()
	return {"ok": True, "activity": activity}


@frappe.whitelist()
def ensure_activity_root(activity: str, company: str | None = None) -> dict:
	"""Idempotently create the ACT-{code} group root for an activity."""
	_check_write()
	company, _b, _a = _resolve_scope(company, None, None)
	if not company:
		frappe.throw(_("No company in scope"))
	if frappe.db.get_value("Activity", activity, "is_system"):
		frappe.throw(_("Static/system activities have no CoA accounts."))
	from omnexa_accounting.utils.activity_coa import get_or_create_activity_root

	name = get_or_create_activity_root(company, activity)
	return {"ok": True, "root_account": name}


@frappe.whitelist()
def delete_account(name: str) -> dict:
	"""Delete an unused leaf GL Account.

	Refuses group nodes, accounts with children, and accounts referenced by
	posted transactions (journal entries, invoices, payments) or used as
	Activity default accounts.
	"""
	_check_write()
	if not frappe.db.exists("Chart of Account", name):
		frappe.throw(_("Account not found"), frappe.DoesNotExistError)
	doc = frappe.get_doc("Chart of Account", name)
	if cint0(doc.is_group):
		frappe.throw(_("Group accounts cannot be deleted."))
	if frappe.db.exists("Chart of Account", {"parent_account": name}) or \
			frappe.db.exists("Chart of Account", {"parent_account": name}):
		frappe.throw(_("Account has child accounts and cannot be deleted."))
	usage = []
	for dt, field in (
		("Journal Entry Account", "account"),
		("Sales Invoice Item", "account"),
		("Purchase Invoice Item", "account"),
		("Payment Entry Reference", "reference_name"),
	):
		try:
			if frappe.db.exists(dt, {field: name}):
				usage.append(dt)
		except frappe.db.TableMissingError:
			pass
	for field in ("default_income_account", "default_expense_account",
				  "default_cogs_account"):
		if frappe.db.exists("Activity", {field: name}):
			usage.append("Activity defaults")
			break
	if usage:
		frappe.throw(_("Account has transactions/references and cannot be deleted: {0}").format(", ".join(usage)))
	doc.delete()
	frappe.db.commit()
	return {"ok": True, "deleted": name}


@frappe.whitelist()
def export_coa_excel(company: str | None = None, branch: str | None = None,
					activity: str | None = None, query: str | None = None) -> None:
	"""Download the chart of accounts as a styled XLSX file."""
	_check_read()
	from frappe.utils.xlsxutils import build_xlsx_response

	company, branch, activity = _resolve_scope(company, branch, activity)
	if not company:
		frappe.throw(_("No company in scope"))
	rows = get_coa_tree(company, branch, activity, query)
	data = [[
		"#", "Account Number", "Account Name", "الاسم العربي", "Node",
		"Class", "Account Type", "Branch", "Activity", "Posting", "Frozen",
	]]
	for i, r in enumerate(rows, 1):
		data.append([
			i,
			r.get("account_number") or "",
			r.get("account_name") or "",
			r.get("account_name_ar") or "",
			"Group" if r.get("node_type") == "coa" or cint0(r.get("is_group")) else "Posting",
			r.get("account_class") or "",
			r.get("account_type") or r.get("main_account_type") or "",
			r.get("branch") or "",
			r.get("activity") or "",
			r.get("posting_type") or "",
			"Yes" if cint0(r.get("is_frozen")) else "",
		])
	fname = "chart_of_accounts_{0}".format((company or "all").replace(" ", "_"))
	build_xlsx_response(data, fname)
