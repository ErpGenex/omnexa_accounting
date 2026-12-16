# Auto-generated standard list report (audit gap closure)
import frappe
from frappe import _


def execute(filters=None):
	filters = frappe._dict(filters or {})
	columns = [{"label": "Bank Statement Import", "fieldname": "name", "fieldtype": "Link", "options": "Bank Statement Import", "width": "180px"}, {"label": "Company", "fieldname": "company", "fieldtype": "Link", "width": "140px", "options": "Company"}, {"label": "Activity", "fieldname": "activity", "fieldtype": "Link", "width": "140px", "options": "Activity"}, {"label": "Branch", "fieldname": "branch", "fieldtype": "Link", "width": "140px", "options": "Branch"}, {"label": "Bank Account", "fieldname": "bank_account", "fieldtype": "Link", "width": "140px", "options": "Bank Account"}, {"label": "Currency", "fieldname": "currency", "fieldtype": "Link", "width": "140px", "options": "Currency"}, {"label": "Import Source", "fieldname": "import_source", "fieldtype": "Select", "width": "140px", "options": "Manual\nCSV\nAPI"}, {"label": "Statement Reference", "fieldname": "statement_reference", "fieldtype": "Data", "width": "140px"}, {"label": "Status", "fieldname": "status", "fieldtype": "Select", "width": "140px", "options": "Draft\nMatched\nReviewed\nPosted"}, {"label": "Status", "fieldname": "docstatus", "fieldtype": "Data", "width": "90px"}]
	fields = [c["fieldname"] for c in columns if c["fieldname"] != "docstatus"] + ["docstatus"]
	conditions = []
	if True and filters.get("company"):
		conditions.append("company = %(company)s")
	if True and filters.get("branch"):
		conditions.append("branch = %(branch)s")
	date_field = "statement_date"
	if date_field and filters.get("from_date") and filters.get("to_date"):
		conditions.append(date_field + " BETWEEN %(from_date)s AND %(to_date)s")
	where = (" WHERE " + " AND ".join(conditions)) if conditions else ""
	data = frappe.db.sql(
		"SELECT " + ", ".join("`" + f + "`" for f in fields) + " FROM `tabBank Statement Import`" + where + " ORDER BY creation DESC",
		filters, as_dict=True,
	)
	for row in data:
		row["docstatus"] = {0:"Draft",1:"Submitted",2:"Cancelled"}.get(row.get("docstatus"), row.get("docstatus"))
	return columns, data
