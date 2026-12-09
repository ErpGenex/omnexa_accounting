# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""T3.2 — Default Account Mapping resolution engine.

Resolution chain (most specific wins):
    Branch Activity → Project → Branch → Company

Only ``status = Active`` profiles participate. ``inheritance_mode``:
  OVERRIDE      — this mapping wins for the scope
  INHERIT       — defer to the parent scope
  BLOCK         — explicitly unmapped (stops resolution, returns None)
  NOT_APPLICABLE— treated like INHERIT

Historical transactions are never reposted — resolution happens at posting
time only (enforcement wired by T3.3 posting rules).
"""

from __future__ import annotations

import frappe
from frappe.utils import getdate, nowdate

_SCOPE_ORDER = ("Branch Activity", "Project", "Branch", "Company")
_INHERIT_MODES = {"INHERIT", "NOT_APPLICABLE"}


def _profile_rows(company: str, category: str, branch: str | None,
				  activity: str | None, branch_activity: str | None,
				  project: str | None = None) -> dict:
	"""Fetch active profiles for the category, keyed by scope_type."""
	out = {}
	for row in frappe.get_all(
		"Account Mapping Profile",
		filters={"category": category, "status": "Active"},
		fields=["name", "scope_type", "scope_link", "gl_account", "inheritance_mode",
				"effective_from"],
	):
		# effective_from in the future → not yet active
		eff = row.get("effective_from")
		if eff and getdate(eff) > getdate(nowdate()):
			continue
		mode = (row.get("inheritance_mode") or "OVERRIDE").strip()
		if mode in _INHERIT_MODES:
			continue
		out.setdefault(row.scope_type, []).append(row)
	return out


def _scope_matches(row: dict, company: str, branch: str | None,
				   activity: str | None, branch_activity: str | None,
				   project: str | None = None) -> bool:
	st = row["scope_type"]
	if st == "Company":
		return row["scope_link"] == company
	if st == "Branch":
		return bool(branch) and row["scope_link"] == branch
	if st == "Project":
		return bool(project) and row["scope_link"] == project
	if st == "Branch Activity":
		if branch_activity and row["scope_link"] == branch_activity:
			return True
		# fall back: match the Branch Activity record for this company+branch+activity
		if company and branch and activity:
			ba = frappe.db.get_value(
				"Branch Activity",
				{"company": company, "branch": branch, "activity": activity},
				"name",
			)
			return bool(ba) and row["scope_link"] == ba
	return False


def resolve_gl_account(company: str, category: str, branch: str | None = None,
					   activity: str | None = None,
					   branch_activity: str | None = None,
					   project: str | None = None) -> str | None:
	"""Resolve the GL Account for a category at the most specific scope.

	Returns the GL Account name, or None when unmapped/BLOCKed.
	"""
	if not company or not category:
		return None
	rows = _profile_rows(company, category, branch, activity, branch_activity, project)
	for scope_type in _SCOPE_ORDER:
		candidates = [r for r in rows.get(scope_type, []) if _scope_matches(r, company, branch, activity, branch_activity, project)]
		if not candidates:
			continue
		# BLOCK wins over OVERRIDE within same scope
		for r in candidates:
			if (r.get("inheritance_mode") or "").strip() == "BLOCK":
				return None
		return candidates[0]["gl_account"]
	return None


def resolve_mapping_chain(company: str, category: str, branch: str | None = None,
						  activity: str | None = None,
						  project: str | None = None) -> list[dict]:
	"""Audit view: every scope level's resolution for a category."""
	chain = []
	rows = _profile_rows(company, category, branch, activity, None, project)
	for scope_type in _SCOPE_ORDER:
		match = next((r for r in rows.get(scope_type, [])
					  if _scope_matches(r, company, branch, activity, None, project)), None)
		chain.append({
			"scope": scope_type,
			"matched": bool(match),
			"profile": match["name"] if match else None,
			"gl_account": match["gl_account"] if match else None,
			"mode": (match or {}).get("inheritance_mode"),
		})
	return chain


def apply_template(template: str, scope_type: str, scope_link: str,
				   company: str | None = None) -> dict:
	"""Idempotently create mapping profiles from a template for one scope.

	``scope_type``: Company | Branch | Branch Activity | Project. ``company`` required to
	resolve ``account_number`` lines against the right CoA.
	"""
	if not frappe.db.exists("Account Mapping Template", template):
		frappe.throw(f"Unknown template {template}")
	tpl = frappe.get_doc("Account Mapping Template", template)
	created, skipped = [], []
	for line in tpl.lines or []:
		gl = line.gl_account
		if not gl and line.account_number and company:
			gl = frappe.db.get_value(
				"Chart of Account", {"company": company, "account_number": line.account_number}, "name"
			)
		if not gl:
			skipped.append({"category": line.category, "reason": "unresolved account"})
			continue
		code = f"{scope_type[:3].upper()}-{scope_link}-{line.category}".replace(" ", "-")[:60]
		exists = frappe.db.exists(
			"Account Mapping Profile",
			{"scope_type": scope_type, "scope_link": scope_link, "category": line.category,
			 "status": "Active"},
		)
		if exists:
			skipped.append({"category": line.category, "reason": "already mapped"})
			continue
		doc = frappe.get_doc({
			"doctype": "Account Mapping Profile",
			"profile_code": code,
			"title": f"{tpl.title} → {line.category}",
			"scope_type": scope_type,
			"scope_doctype": {"Company": "Company", "Branch": "Branch",
							  "Branch Activity": "Branch Activity",
							  "Project": "Project"}.get(scope_type),
			"scope_link": scope_link,
			"category": line.category,
			"gl_account": gl,
			"inheritance_mode": line.inheritance_mode or "OVERRIDE",
			"status": "Active",
		})
		doc.insert(ignore_permissions=True)
		created.append(doc.name)
	frappe.db.commit()
	return {"created": created, "skipped": skipped}


@frappe.whitelist()
def preview_mapping(company: str, category: str, branch: str | None = None,
					activity: str | None = None, project: str | None = None) -> dict:
	"""Manager preview: resolution chain for one category."""
	return {
		"resolved_gl_account": resolve_gl_account(company, category, branch, activity, project=project),
		"chain": resolve_mapping_chain(company, category, branch, activity, project),
	}
