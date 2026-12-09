# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Activity Setup Wizard backend.

Orchestrates the 10-step activity onboarding flow on top of the existing
DocTypes — it never duplicates their logic:

    Activity → Branch Activity (per branch) → Cost Center →
    default GL accounts (ACT-{code} root auto-provisioned by doc_events) →
    Warehouses → review/submit

Steps that already live elsewhere are *referenced*, not duplicated:
roles/permissions (Role Permission Manager), taxes/currency (Branch
fields), workflow design (Workflow doctype). The wizard validates the
whole plan server-side, previews it, then commits it in one transaction.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import cint, getdate, nowdate

_API_MODULE = "omnexa_accounting.activity_setup_api"


def _check_read():
	if not frappe.has_permission("Activity", "read"):
		frappe.throw(_("Not permitted"), frappe.PermissionError)


def _cint(v) -> int:
	try:
		return int(v or 0)
	except (TypeError, ValueError):
		return 0


# ---------------------------------------------------------------------------
# Context for the wizard UI
# ---------------------------------------------------------------------------

@frappe.whitelist()
def get_setup_context(company: str | None = None) -> dict:
	"""All dropdown data the wizard needs for one company."""
	_check_read()
	company = company or frappe.defaults.get_user_default("company") \
		or frappe.db.get_single_value("Global Defaults", "default_company")
	branches = frappe.get_all(
		"Branch",
		filters={"company": company, "status": "Active"} if company else {"status": "Active"},
		fields=["name", "branch_name", "branch_code", "company", "is_head_office",
				"default_vat_rate", "country_code"],
		order_by="is_head_office desc, branch_name asc",
	)
	activities = frappe.get_all(
		"Activity",
		filters={"status": ["!=", "Retired"], "is_system": 0},
		fields=["name", "activity_code", "activity_name_en", "activity_name_ar",
				"sector", "app_slug", "module", "status", "cost_center",
				"default_income_account", "default_expense_account", "default_cogs_account"],
		order_by="activity_name_en asc",
	)
	static_acts = set(frappe.get_all("Activity", filters={"is_system": 1}, pluck="name"))
	assignments = [
		a for a in frappe.get_all(
			"Branch Activity",
			fields=["name", "company", "branch", "activity", "financial_mode", "status",
					"effective_from", "effective_to"],
		)
		if a.activity not in static_acts
	]
	cost_centers = frappe.get_all(
		"Cost Center",
		filters={"company": company} if company else {},
		fields=["name", "cost_center_name", "company", "activity", "branch"],
		order_by="cost_center_name asc",
	)
	warehouses = frappe.get_all(
		"Warehouse",
		filters={"company": company, "is_group": 0} if company else {"is_group": 0},
		fields=["name", "warehouse_name", "warehouse_code", "company", "branch",
				"activity", "warehouse_type", "disabled"],
		order_by="warehouse_name asc",
	)
	accounts = frappe.get_all(
		"Chart of Account",
		filters={"company": company, "is_group": 0} if company else {"is_group": 0},
		fields=["name", "account_number", "account_name", "account_name_ar",
				"account_label", "activity", "account_class"],
		order_by="account_number asc",
		limit_page_length=0,
	)
	companies = frappe.get_all("Company", filters={"status": "Active"},
							   pluck="name", order_by="name asc")
	modules = frappe.get_all("Module Def", pluck="name", order_by="name asc")
	return {
		"company": company,
		"companies": companies,
		"branches": branches,
		"activities": activities,
		"assignments": assignments,
		"cost_centers": cost_centers,
		"warehouses": warehouses,
		"accounts": accounts,
		"modules": modules,
	}


# ---------------------------------------------------------------------------
# Payload normalization + validation (shared by preview & submit)
# ---------------------------------------------------------------------------

def _parse_payload(payload) -> dict:
	if isinstance(payload, str):
		payload = frappe.parse_json(payload)
	if not isinstance(payload, dict):
		frappe.throw(_("payload must be a JSON object"))
	return payload


def _norm_activity(p: dict) -> dict:
	a = p.get("activity") or {}
	return {
		"mode": (a.get("mode") or "new").strip(),  # new | existing
		"name": (a.get("name") or "").strip(),     # existing Activity name
		"activity_code": (a.get("activity_code") or "").strip().lower().replace(" ", "_"),
		"activity_name_en": (a.get("activity_name_en") or "").strip(),
		"activity_name_ar": (a.get("activity_name_ar") or "").strip(),
		"sector": (a.get("sector") or "").strip(),
		"app_slug": (a.get("app_slug") or "").strip(),
		"module": (a.get("module") or "").strip() or None,
		"description": (a.get("description") or "").strip(),
		"status": (a.get("status") or "Active").strip(),
	}


def _norm_assignments(p: dict) -> list[dict]:
	out = []
	for row in p.get("assignments") or []:
		out.append({
			"branch": (row.get("branch") or "").strip(),
			"financial_mode": (row.get("financial_mode") or "branch_dependent").strip(),
			"effective_from": row.get("effective_from") or None,
			"effective_to": row.get("effective_to") or None,
			"own_legal_entity": cint(row.get("own_legal_entity")),
		})
	return out


def _norm_cost_center(p: dict) -> dict:
	cc = p.get("cost_center") or {}
	return {
		"mode": (cc.get("mode") or "none").strip(),  # none | existing | create
		"cost_center": (cc.get("cost_center") or "").strip(),
		"cost_center_name": (cc.get("cost_center_name") or "").strip(),
	}


def _norm_defaults(p: dict) -> dict:
	d = p.get("defaults") or {}
	return {
		"default_income_account": (d.get("default_income_account") or "").strip() or None,
		"default_expense_account": (d.get("default_expense_account") or "").strip() or None,
		"default_cogs_account": (d.get("default_cogs_account") or "").strip() or None,
		"ensure_root": bool(d.get("ensure_root", True)),
	}


def _norm_warehouses(p: dict) -> list[dict]:
	out = []
	for row in p.get("warehouses") or []:
		out.append({
			"mode": (row.get("mode") or "existing").strip(),  # existing | create
			"warehouse": (row.get("warehouse") or "").strip(),
			"warehouse_name": (row.get("warehouse_name") or "").strip(),
			"warehouse_code": (row.get("warehouse_code") or "").strip(),
			"warehouse_type": (row.get("warehouse_type") or "").strip() or None,
		})
	return out


def validate_setup(payload: dict) -> tuple[dict, list[str], list[str]]:
	"""Return (normalized, errors, warnings). Never writes anything."""
	p = _parse_payload(payload)
	company = (p.get("company") or "").strip()
	errors: list[str] = []
	warnings: list[str] = []

	if not company or not frappe.db.exists("Company", company):
		errors.append(_("Company is required and must exist."))
		company = ""

	act = _norm_activity(p)
	assignments = _norm_assignments(p)
	cc = _norm_cost_center(p)
	defaults = _norm_defaults(p)
	warehouses = _norm_warehouses(p)

	# --- Activity ---
	activity_name = ""
	if act["mode"] == "existing":
		if act["name"] and frappe.db.get_value("Activity", act["name"], "is_system"):
			frappe.throw(_("Static activities cannot be managed from this wizard."), title=_("Validation"))
		if not act["name"] or not frappe.db.exists("Activity", act["name"]):
			errors.append(_("Selected activity does not exist."))
		else:
			activity_name = act["name"]
			act["activity_code"] = act["activity_code"] or \
				frappe.db.get_value("Activity", act["name"], "activity_code") or ""
	else:
		if not act["activity_code"]:
			errors.append(_("Activity code is required."))
		if not act["activity_name_en"]:
			errors.append(_("Activity name (EN) is required."))
		existing = frappe.db.get_value(
			"Activity", {"activity_code": act["activity_code"]}, "name") \
			if act["activity_code"] else None
		if existing:
			# Idempotent retry: a "new" activity whose code already exists is
			# treated as an update of that record instead of hard-failing.
			warnings.append(_("Activity code '{0}' already exists — will update '{1}'.").format(
				act["activity_code"], existing))
			act["mode"] = "existing"
			act["name"] = existing
			activity_name = existing

	# --- Assignments ---
	branches_of_company = set()
	if company:
		branches_of_company = set(frappe.get_all(
			"Branch", filters={"company": company}, pluck="name"))
	seen_branches = set()
	for row in assignments:
		if not row["branch"]:
			errors.append(_("Assignment row missing branch."))
			continue
		if row["branch"] in seen_branches:
			errors.append(_("Duplicate branch assignment: {0}").format(row["branch"]))
		seen_branches.add(row["branch"])
		if company and row["branch"] not in branches_of_company:
			errors.append(_("Branch {0} does not belong to company {1}.").format(
				row["branch"], company))
		b_company = frappe.db.get_value("Branch", row["branch"], "company")
		if b_company and company and b_company != company:
			errors.append(_("Branch {0} belongs to {1}, not {2}.").format(
				row["branch"], b_company, company))
		if row["financial_mode"] not in ("branch_dependent", "independent"):
			errors.append(_("Invalid financial_mode: {0}").format(row["financial_mode"]))
		if row["effective_from"] and row["effective_to"] \
				and getdate(row["effective_to"]) < getdate(row["effective_from"]):
			errors.append(_("Effective To before Effective From on {0}.").format(row["branch"]))
		if activity_name and row["branch"]:
			dupe = frappe.db.exists("Branch Activity", {
				"company": company, "branch": row["branch"], "activity": activity_name})
			if dupe:
				warnings.append(_("Activity already assigned to {0} — will update.").format(row["branch"]))

	# --- Cost center ---
	if cc["mode"] == "existing":
		if not cc["cost_center"] or not frappe.db.exists("Cost Center", cc["cost_center"]):
			errors.append(_("Selected cost center does not exist."))
		elif company and frappe.db.get_value("Cost Center", cc["cost_center"], "company") != company:
			errors.append(_("Cost center belongs to a different company."))
	elif cc["mode"] == "create":
		if not cc["cost_center_name"]:
			errors.append(_("Cost center name is required."))

	# --- Default accounts: must be leaf posting accounts of the company ---
	for field in ("default_income_account", "default_expense_account", "default_cogs_account"):
		acc = defaults[field]
		if not acc:
			continue
		row = frappe.db.get_value(
			"Chart of Account", acc, ["company", "is_group", "allow_direct_posting"], as_dict=True)
		if not row:
			errors.append(_("Account {0} not found.").format(acc))
			continue
		if company and row.company != company:
			errors.append(_("Account {0} belongs to {1}, not {2}.").format(acc, row.company, company))
		if _cint(row.is_group):
			errors.append(_("Account {0} is a group account.").format(acc))

	# --- Warehouses ---
	for row in warehouses:
		if row["mode"] == "create":
			if not row["warehouse_name"]:
				errors.append(_("Warehouse name is required for create rows."))
			if not row["warehouse_code"]:
				row["warehouse_code"] = frappe.generate_hash(length=6)
		elif row["mode"] == "existing":
			if not row["warehouse"] or not frappe.db.exists("Warehouse", row["warehouse"]):
				errors.append(_("Selected warehouse does not exist."))
			elif _cint(frappe.db.get_value("Warehouse", row["warehouse"], "disabled")):
				errors.append(_("Warehouse {0} is disabled.").format(row["warehouse"]))

	return {
		"company": company,
		"activity": act,
		"assignments": assignments,
		"cost_center": cc,
		"defaults": defaults,
		"warehouses": warehouses,
	}, errors, warnings


def _build_plan(norm: dict) -> list[dict]:
	"""Human-readable action plan for preview/review."""
	plan = []
	act = norm["activity"]
	if act["mode"] == "new":
		plan.append({"step": 1, "action": "create_activity",
					 "detail": f"{act['activity_code']} — {act['activity_name_en']}"})
	else:
		plan.append({"step": 1, "action": "update_activity",
					 "detail": act["name"]})
	for row in norm["assignments"]:
		plan.append({"step": 2, "action": "assign_branch",
					 "detail": f"{row['branch']} · {row['financial_mode']}"})
	cc = norm["cost_center"]
	if cc["mode"] == "create":
		plan.append({"step": 5, "action": "create_cost_center", "detail": cc["cost_center_name"]})
	elif cc["mode"] == "existing":
		plan.append({"step": 5, "action": "link_cost_center", "detail": cc["cost_center"]})
	for f in ("default_income_account", "default_expense_account", "default_cogs_account"):
		if norm["defaults"][f]:
			plan.append({"step": 6, "action": "set_default_account",
						 "detail": f"{f}: {norm['defaults'][f]}"})
	if norm["defaults"]["ensure_root"]:
		plan.append({"step": 6, "action": "ensure_activity_root",
					 "detail": "ACT-{code} group + 3 canonical accounts (auto)"})
	for row in norm["warehouses"]:
		if row["mode"] == "create":
			plan.append({"step": 7, "action": "create_warehouse",
						 "detail": row["warehouse_name"]})
	return plan


# ---------------------------------------------------------------------------
# Preview (no writes)
# ---------------------------------------------------------------------------

@frappe.whitelist()
def preview_setup(payload) -> dict:
	"""Validate the plan and return what would happen — zero writes."""
	_check_read()
	norm, errors, warnings = validate_setup(payload)
	return {
		"ok": not errors,
		"errors": errors,
		"warnings": warnings,
		"plan": _build_plan(norm),
		"normalized": norm,
	}


# ---------------------------------------------------------------------------
# Submit (single transaction)
# ---------------------------------------------------------------------------

def _perm_any(doctype: str, ptypes=("write", "create")) -> bool:
	return any(frappe.has_permission(doctype, p) for p in ptypes)


@frappe.whitelist(methods=["POST"])
def submit_setup(payload) -> dict:
	"""Execute the wizard plan. One commit at the end; rolls back on error."""
	p = _parse_payload(payload)
	norm, errors, warnings = validate_setup(p)
	if errors:
		frappe.throw("<br>".join(errors), title=_("Setup validation failed"))

	# Server-side permission gates per touched DocType
	act = norm["activity"]
	if act["mode"] == "new" and not frappe.has_permission("Activity", "create"):
		frappe.throw(_("No create permission on Activity"), frappe.PermissionError)
	if act["mode"] == "existing" and not frappe.has_permission("Activity", "write"):
		frappe.throw(_("No write permission on Activity"), frappe.PermissionError)
	if norm["assignments"] and not _perm_any("Branch Activity"):
		frappe.throw(_("No write permission on Branch Activity"), frappe.PermissionError)
	if norm["cost_center"]["mode"] == "create" and not _perm_any("Cost Center"):
		frappe.throw(_("No write permission on Cost Center"), frappe.PermissionError)
	if any(norm["defaults"].values()) and not _perm_any("Chart of Account") \
			and not frappe.has_permission("Activity", "write"):
		frappe.throw(_("No permission to set default accounts"), frappe.PermissionError)
	if any(w["mode"] == "create" for w in norm["warehouses"]) \
			and not _perm_any("Warehouse"):
		frappe.throw(_("No write permission on Warehouse"), frappe.PermissionError)

	company = norm["company"]
	results = {"activity": None, "branch_activities": [], "cost_center": None,
			   "accounts": {}, "warehouses": [], "warnings": warnings}

	# 1) Activity — create or update
	if act["mode"] == "new":
		doc = frappe.get_doc({
			"doctype": "Activity",
			"activity_code": act["activity_code"],
			"activity_name_en": act["activity_name_en"],
			"activity_name_ar": act["activity_name_ar"],
			"sector": act["sector"],
			"app_slug": act["app_slug"],
			"module": act["module"],
			"description": act["description"],
			"status": act["status"],
		})
		doc.insert()
		activity_name = doc.name
		results["activity"] = {"name": doc.name, "created": True}
	else:
		activity_name = act["name"]
		doc = frappe.get_doc("Activity", activity_name)
		changed = False
		for f in ("activity_name_en", "activity_name_ar", "sector", "app_slug",
				  "module", "description", "status"):
			if act[f] and doc.get(f) != act[f]:
				doc.set(f, act[f])
				changed = True
		if changed:
			doc.save()
		results["activity"] = {"name": activity_name, "created": False}

	# 2) Branch assignments
	for row in norm["assignments"]:
		dupe = frappe.db.exists("Branch Activity", {
			"company": company, "branch": row["branch"], "activity": activity_name})
		if dupe:
			ba = frappe.get_doc("Branch Activity", dupe)
			ba.financial_mode = row["financial_mode"]
			ba.own_legal_entity = row["own_legal_entity"]
			ba.effective_from = row["effective_from"]
			ba.effective_to = row["effective_to"]
			ba.status = "Active"
			ba.save()
			results["branch_activities"].append({"name": ba.name, "updated": True})
		else:
			ba = frappe.get_doc({
				"doctype": "Branch Activity",
				"company": company,
				"branch": row["branch"],
				"activity": activity_name,
				"financial_mode": row["financial_mode"],
				"own_legal_entity": row["own_legal_entity"],
				"effective_from": row["effective_from"],
				"effective_to": row["effective_to"],
				"status": "Active",
			})
			ba.insert()
			results["branch_activities"].append({"name": ba.name, "created": True})

	# 5) Cost center (before defaults so the link can be set on the activity)
	cc = norm["cost_center"]
	if cc["mode"] == "create":
		ccdoc = frappe.get_doc({
			"doctype": "Cost Center",
			"cost_center_name": cc["cost_center_name"],
			"company": company,
			"activity": activity_name,
		})
		ccdoc.insert()
		results["cost_center"] = {"name": ccdoc.name, "created": True}
	elif cc["mode"] == "existing":
		results["cost_center"] = {"name": cc["cost_center"], "created": False}
	# link cost_center onto the activity when provided
	if results["cost_center"] and frappe.db.get_value(
			"Activity", activity_name, "cost_center") != results["cost_center"]["name"]:
		frappe.db.set_value("Activity", activity_name, "cost_center",
							results["cost_center"]["name"], update_modified=False)

	# 6) Default accounts + ACT root
	defaults = norm["defaults"]
	acc_updates = {k: v for k, v in defaults.items() if k != "ensure_root" and v}
	if acc_updates:
		adoc = frappe.get_doc("Activity", activity_name)
		for k, v in acc_updates.items():
			adoc.set(k, v)
		adoc.save()
		for k, v in acc_updates.items():
			results["accounts"][k] = v
	if defaults["ensure_root"] and company:
		from omnexa_accounting.utils.activity_coa import get_or_create_activity_root
		root = get_or_create_activity_root(company, activity_name)
		results["accounts"]["activity_root"] = root

	# 7) Warehouses
	for row in norm["warehouses"]:
		if row["mode"] == "create":
			wh = frappe.get_doc({
				"doctype": "Warehouse",
				"warehouse_name": row["warehouse_name"],
				"warehouse_code": row["warehouse_code"],
				"company": company,
				"branch": norm["assignments"][0]["branch"] if norm["assignments"] else None,
				"activity": activity_name,
				"warehouse_type": row["warehouse_type"],
				"is_group": 0,
			})
			wh.insert()
			results["warehouses"].append({"name": wh.name, "created": True})
		else:
			results["warehouses"].append({"name": row["warehouse"], "created": False})

	frappe.db.commit()
	return {"ok": True, "results": results}


@frappe.whitelist()
def get_activity_status(activity: str) -> dict:
	"""Post-setup summary for one activity (used by the review step)."""
	_check_read()
	if not frappe.db.exists("Activity", activity):
		frappe.throw(_("Unknown Activity: {0}").format(activity), frappe.DoesNotExistError)
	acts = frappe.get_all(
		"Branch Activity",
		filters={"activity": activity},
		fields=["name", "company", "branch", "financial_mode", "status"],
	)
	return {
		"activity": frappe.db.get_value(
			"Activity", activity,
			["name", "activity_code", "activity_name_en", "activity_name_ar",
			 "cost_center", "default_income_account", "default_expense_account",
			 "default_cogs_account"], as_dict=True),
		"branch_activities": acts,
		"warehouses": frappe.get_all(
			"Warehouse", filters={"activity": activity, "is_group": 0},
			fields=["name", "warehouse_name", "branch", "company", "disabled"]),
	}
