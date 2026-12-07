# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Party Outstanding Summary — receivables/payables consolidated per Party.

Groups open Sales Invoice / Purchase Invoice balances by the unified
``Party`` registry record (falling back to the raw customer/supplier name
when no Party envelope exists).
"""

import frappe
from frappe import _
from frappe.utils import flt


def execute(filters=None):
	filters = frappe._dict(filters or {})
	if not filters.get("company"):
		frappe.throw(_("Company filter is required."), title=_("Filters"))

	columns = [
		{"label": _("Party"), "fieldname": "party", "fieldtype": "Link",
		 "options": "Party", "width": 160},
		{"label": _("Party Name (AR)"), "fieldname": "party_name_ar", "width": 180},
		{"label": _("Party Name (EN)"), "fieldname": "party_name_en", "width": 180},
		{"label": _("Type"), "fieldname": "party_type", "width": 110},
		{"label": _("Receivable"), "fieldname": "receivable", "fieldtype": "Currency", "width": 130},
		{"label": _("Payable"), "fieldname": "payable", "fieldtype": "Currency", "width": 130},
		{"label": _("Net Position"), "fieldname": "net", "fieldtype": "Currency", "width": 130},
		{"label": _("Customers"), "fieldname": "customers", "fieldtype": "Int", "width": 90},
		{"label": _("Suppliers"), "fieldname": "suppliers", "fieldtype": "Int", "width": 90},
	]

	# customer -> party map
	cust_party = {}
	for r in frappe.get_all("Customer", fields=["name", "party"], limit_page_length=0):
		cust_party[r.name] = r.party or ""
	supp_party = {}
	for r in frappe.get_all("Supplier", fields=["name", "party"], limit_page_length=0):
		supp_party[r.name] = r.party or ""

	def _sums(doctype, party_field, party_map, party_filter):
		conds = ["company = %(company)s", "docstatus = 1", "outstanding_amount != 0"]
		if filters.get("from_date"):
			conds.append("posting_date >= %(from_date)s")
		if filters.get("to_date"):
			conds.append("posting_date <= %(to_date)s")
		if party_filter:
			conds.append(f"{party_field} = %(party)s")
		q = f"""
			SELECT {party_field} AS ref, SUM(outstanding_amount) AS amt, COUNT(*) AS n
			FROM `tab{doctype}`
			WHERE {' AND '.join(conds)}
			GROUP BY {party_field}
		"""
		out = {}
		for ref, amt, n in frappe.db.sql(q, filters):
			key = party_map.get(ref) or f"{doctype}:{ref}"
			out.setdefault(key, {"amt": 0.0, "n": 0})
			out[key]["amt"] += flt(amt)
			out[key]["n"] += int(n)
		return out

	recv = _sums("Sales Invoice", "customer", cust_party, filters.get("party"))
	pay = _sums("Purchase Invoice", "supplier", supp_party, filters.get("party"))

	# optional activity filter: keep only parties tagged to that activity
	act = filters.get("activity")
	party_names = set(recv) | set(pay)
	if act and party_names:
		act_parties = set(
			r.name for r in frappe.get_all(
				"Party", filters={"activity": act}, fields=["name"], limit_page_length=0)
		)
		party_names = {p for p in party_names
					   if not frappe.db.exists("Party", p) or p in act_parties}

	party_meta = {}
	valid = [p for p in party_names if frappe.db.exists("Party", p)]
	if valid:
		for r in frappe.get_all("Party", filters={"name": ["in", valid]},
							   fields=["name", "party_name_ar", "party_name_en",
									   "party_type"], limit_page_length=0):
			party_meta[r.name] = r

	rows = []
	for key in sorted(party_names):
		rc, py = recv.get(key, {"amt": 0.0, "n": 0}), pay.get(key, {"amt": 0.0, "n": 0})
		meta = party_meta.get(key)
		is_party = bool(meta)
		if is_party:
			pname, par, pen, ptype = key, meta.party_name_ar, meta.party_name_en, meta.party_type
		else:
			# fallback row for un-enveloped customer/supplier
			ref = key.split(":", 1)[-1] if ":" in key else key
			pname, par, pen, ptype = "", "", "", ""
			nm = frappe.db.get_value("Customer", ref) or frappe.db.get_value("Supplier", ref) or ref
			pen = nm
		net = flt(rc["amt"]) - flt(py["amt"])
		rows.append({
			"party": key if is_party else "",
			"party_name_ar": par or "",
			"party_name_en": pen or "",
			"party_type": ptype or ("Unenveloped" if not is_party else ""),
			"receivable": flt(rc["amt"]),
			"payable": flt(py["amt"]),
			"net": net,
			"customers": rc["n"],
			"suppliers": py["n"],
		})
	rows.sort(key=lambda r: -abs(r["net"]))
	return columns, rows
