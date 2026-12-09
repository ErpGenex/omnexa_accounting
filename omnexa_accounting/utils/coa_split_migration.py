# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""COA split migration — move GL Account group nodes into Chart of Account.

Phase COA-2 of the Chart-of-Account split (see Docs/coa-split):
  1. Every ``GL Account`` row with ``is_group=1`` becomes a
     ``Chart of Account`` document (group node).
  2. Leaf ``GL Account`` rows keep their identity; ``parent_account`` /
     ``old_parent`` are repointed to the new COA names via an explicit map.
  3. Group rows are deleted from ``tabChart of Account`` once every reference
     resolves.

Idempotent: skips groups already present in COA (matched by company +
account_number) and leaves whose parent already resolves to COA.
"""

from __future__ import annotations

import frappe
from frappe.utils import cint


_GROUP_FIELDS = [
	"account_number", "account_name", "account_name_ar", "account_label",
	"tree_label", "company", "branch", "activity", "account_class",
	"account_type", "main_account_type", "sub_account_type",
	"working_capital_bucket", "consolidation_account_code",
	"group_reporting_tag", "intercompany_account", "external_reference",
	"segment_values", "account_schema_version", "company_code",
	"branch_code", "display_code", "supporting_attachment",
]


def _existing_coa_map(company: str) -> dict[tuple, str]:
	"""(company, account_number) -> COA name for already-migrated groups."""
	out = {}
	for r in frappe.get_all(
		"Chart of Account",
		filters={"company": company},
		fields=["name", "account_number"],
		limit_page_length=100000,
	):
		out[(company, r.account_number)] = r.name
	return out


def _create_coa_node(group: dict, parent_coa_name: str | None) -> str:
	payload = {f: group.get(f) for f in _GROUP_FIELDS if group.get(f) not in (None, "")}
	payload.update({
		"doctype": "Chart of Account",
		"company": group["company"],
		"parent_account": parent_coa_name,
	})
	doc = frappe.get_doc(payload)
	doc.flags.ignore_permissions = True
	doc.insert(ignore_permissions=True)
	return doc.name


def migrate_company(company: str, dry_run: bool = False) -> dict:
	groups = frappe.get_all(
		"Chart of Account",
		filters={"company": company, "is_group": 1},
		fields=["name", *_GROUP_FIELDS, "parent_account", "old_parent", "lft"],
		order_by="lft asc",
		limit_page_length=100000,
	)
	if not groups:
		return {"company": company, "groups": 0, "created": 0, "repointed": 0, "deleted": 0}

	coa_map = _existing_coa_map(company)
	name_map: dict[str, str] = {}   # old GL group name -> COA name
	created = 0

	for g in groups:
		key = (company, g.get("account_number"))
		if key in coa_map:
			name_map[g["name"]] = coa_map[key]
			continue
		# translate parent through the map (parents have lower lft -> created first)
		parent_old = g.get("parent_account") or None
		parent_coa = name_map.get(parent_old) if parent_old else None
		if parent_old and parent_coa is None and parent_old in [x["name"] for x in groups]:
			# parent group exists but wasn't migrated (shouldn't happen with lft order)
			parent_coa = None
		if dry_run:
			name_map[g["name"]] = f"<dry:{g['name']}>"
			continue
		coa_name = _create_coa_node(g, parent_coa)
		name_map[g["name"]] = coa_name
		coa_map[key] = coa_name
		created += 1

	repointed = 0
	deleted = 0
	if not dry_run:
		# repoint leaf parent links
		leaves = frappe.get_all(
			"Chart of Account",
			filters={"company": company, "is_group": 0,
				"parent_account": ["in", list(name_map.keys())]},
			fields=["name", "parent_account", "old_parent"],
			limit_page_length=100000,
		)
		for leaf in leaves:
			newp = name_map.get(leaf.parent_account)
			newo = name_map.get(leaf.old_parent)
			if newp or newo:
				frappe.db.set_value(
					"Chart of Account", leaf.name,
					"parent_account", newp or leaf.parent_account,
					update_modified=False,
				)
				if newo:
					frappe.db.set_value(
						"Chart of Account", leaf.name, "old_parent", newo,
						update_modified=False,
					)
				repointed += 1
		# delete migrated group rows
		for g in groups:
			if frappe.db.exists("Chart of Account", g["name"]):
				try:
					frappe.delete_doc("Chart of Account", g["name"], force=True,
						ignore_permissions=True)
					deleted += 1
				except Exception:
					frappe.log_error(frappe.get_traceback(),
						f"COA split: cannot delete group {g['name']}")
	frappe.db.commit()
	return {"company": company, "groups": len(groups), "created": created,
		"repointed": repointed, "deleted": deleted}


def migrate_all(dry_run: bool = False) -> list[dict]:
	companies = [r.company for r in frappe.get_all(
		"Chart of Account", filters={"is_group": 1}, fields=["company"],
		group_by="company")]
	return [migrate_company(c, dry_run=dry_run) for c in companies]
