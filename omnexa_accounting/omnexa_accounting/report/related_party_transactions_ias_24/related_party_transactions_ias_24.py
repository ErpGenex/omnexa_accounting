# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""IAS 24 — Related Party Transactions disclosure.

Related parties are resolved from ``Party Relationship`` records:
both the parent ``Party`` and its ``related_party`` are related
parties. Each Party maps to its linked ``Customer`` / ``Supplier``
(and ``Employee``) master, which is then matched against
Sales Invoice, Purchase Invoice, Payment Entry and Journal Entry
activity in the period.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt, getdate

from omnexa_core.omnexa_core.branch_access import get_allowed_branches


def execute(filters=None):
	filters = frappe._dict(filters or {})
	if not filters.get("company"):
		frappe.throw(_("Company filter is required."), title=_("Filters"))
	if not filters.get("from_date") or not filters.get("to_date"):
		frappe.throw(_("From Date and To Date are required."), title=_("Filters"))

	columns = [
		{"label": _("Section"), "fieldname": "section", "fieldtype": "Data", "width": 200
	},
		{"label": _("Related Party"), "fieldname": "party", "fieldtype": "Data", "width": 180
	},
		{"label": _("Party Name"), "fieldname": "party_name", "fieldtype": "Data", "width": 200
	},
		{"label": _("Documents"), "fieldname": "doc_count", "fieldtype": "Int", "width": 90
	},
		{"label": _("Amount"), "fieldname": "amount", "fieldtype": "Currency", "width": 140
	},
	]
	data = _build_rows(filters)
	return columns, data


def _related_party_keys() -> dict[str, str]:
	"""Map transaction party values (Customer/Supplier/Employee names) → display name."""
	rels = frappe.get_all(
		"Party Relationship",
		fields=["parent", "related_party", "relationship_type", "status"],
		filters={"status": ["!=", "Ended"]},
	)
	party_names = set()
	for r in rels:
		party_names.add(r.parent)
		if r.related_party:
			party_names.add(r.related_party)
	if not party_names:
		return {}

	mapping: dict[str, str] = {}
	for p in frappe.get_all(
		"Party",
		filters={"name": ["in", list(party_names)]},
		fields=["name", "party_name_en", "customer", "supplier", "employee"],
	):
		label = p.party_name_en or p.name
		for key in (p.customer, p.supplier, p.employee):
			if key:
				mapping.setdefault(key, label)
	# Parties may also be referenced directly by name in JE party field
	for name in party_names:
		mapping.setdefault(name, name)
	return mapping


def _allowed_branches(filters):
	allowed = get_allowed_branches(company=filters.company)
	if allowed is None:
		return None
	if not allowed:
		return []
	return list(allowed)


def _doc_rows(filters, doctype, party_field, amount_field, date_field="posting_date", party_type=None):
	if doctype not in frappe.get_all("DocType", filters={"name": doctype}, pluck="name"):
		return []
	meta = frappe.get_meta(doctype)
	fields = {f.fieldname for f in meta.fields}
	if party_field not in fields or amount_field not in fields:
		return []
	date_f = date_field if date_field in fields else "creation"
	branch_f = "branch" if "branch" in fields else None

	conditions = ["docstatus = 1", f"{date_f} BETWEEN %(from_date)s AND %(to_date)s"]
	params = frappe._dict({"from_date": filters.from_date, "to_date": filters.to_date})
	if doctype == "Sales Invoice":
		conditions.append("company = %(company)s")
		params.company = filters.company
	elif doctype == "Purchase Invoice":
		conditions.append("company = %(company)s")
		params.company = filters.company
	elif doctype == "Payment Entry":
		conditions.append("company = %(company)s")
		params.company = filters.company
	allowed = _allowed_branches(filters)
	if allowed is not None:
		if not allowed:
			return []
		if branch_f:
			params.allowed_branches = tuple(allowed)
			conditions.append(f"{branch_f} in %(allowed_branches)s")

	rows = frappe.db.sql(
		f"""
		SELECT {party_field} AS party, COUNT(*) AS doc_count, SUM({amount_field}) AS amount
		FROM `tab{doctype}`
		WHERE {' AND '.join(conditions)} AND {party_field} IS NOT NULL AND {party_field} != ''
		GROUP BY {party_field}
		""",
		params,
		as_dict=True,
	)
	return rows


def _je_party_rows(filters, party_keys):
	conditions = [
		"je.company = %(company)s",
		"je.docstatus = 1",
		"je.posting_date BETWEEN %(from_date)s AND %(to_date)s",
		"jea.party IS NOT NULL",
		"jea.party != ''",
	]
	params = frappe._dict(
		{
			"company": filters.company,
			"from_date": filters.from_date,
			"to_date": filters.to_date,
			"parties": tuple(party_keys),
		}
	)
	allowed = _allowed_branches(filters)
	if allowed is not None:
		if not allowed:
			return []
		params.allowed_branches = tuple(allowed)
		conditions.append("je.branch in %(allowed_branches)s")
	rows = frappe.db.sql(
		f"""
		SELECT jea.party AS party, COUNT(DISTINCT je.name) AS doc_count,
			SUM(jea.debit) AS debit, SUM(jea.credit) AS credit
		FROM `tabJournal Entry` je
		INNER JOIN `tabJournal Entry Account` jea ON jea.parent = je.name
		WHERE {' AND '.join(conditions)} AND jea.party IN %(parties)s
		GROUP BY jea.party
		""",
		params,
		as_dict=True,
	)
	return rows


def _build_rows(filters):
	party_map = _related_party_keys()
	if not party_map:
		return [
			{
				"section": _("IAS 24 — Related Party Transactions"),
				"party_name": _(
					"No related party relationships are defined. "
					"Create Party Relationship records to populate this disclosure."
				),
				"bold": 1,
			}
		]

	data = [
		{
			"section": _("IAS 24 — Related Party Transactions"),
			"account_name": _("Balances and transactions with related parties"),
			"bold": 1,
			"year_header": 1,
		}
	]

	sections = [
		("Sales to related parties", "Sales Invoice", "customer", "grand_total"),
		("Purchases from related parties", "Purchase Invoice", "supplier", "grand_total"),
		("Receipts from / payments to related parties", "Payment Entry", "party", "paid_amount"),
	]
	for section_label, doctype, party_field, amount_field in sections:
		rows = _doc_rows(filters, doctype, party_field, amount_field)
		total = 0.0
		any_row = False
		for row in rows:
			if row.party not in party_map:
				continue
			any_row = True
			amt = flt(row.amount)
			total += amt
			data.append(
				{
					"section": _(section_label),
					"party": row.party,
					"party_name": party_map.get(row.party, row.party),
					"doc_count": row.doc_count,
					"amount": amt,
				}
			)
		if any_row:
			data.append(
				{
					"section": _(section_label),
					"party_name": _("Total"),
					"amount": total,
					"bold": 1,
					"is_total_row": 1,
				}
			)

	je_rows = _je_party_rows(filters, set(party_map))
	je_total = 0.0
	for row in je_rows:
		amt = flt(row.debit) - flt(row.credit)
		je_total += abs(amt)
		data.append(
			{
				"section": _("Journal entries with related parties"),
				"party": row.party,
				"party_name": party_map.get(row.party, row.party),
				"doc_count": row.doc_count,
				"amount": amt,
			}
		)
	if je_rows:
		data.append(
			{
				"section": _("Journal entries with related parties"),
				"party_name": _("Total"),
				"amount": je_total,
				"bold": 1,
				"is_total_row": 1,
			}
		)
	return data
