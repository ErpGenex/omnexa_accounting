# Auto-generated standard list report (audit gap closure)
import frappe
from frappe import _


def execute(filters=None):
	filters = frappe._dict(filters or {})
	columns = [{"label": "Stock Transfer Request", "fieldname": "name", "fieldtype": "Link", "options": "Stock Transfer Request", "width": "180px"}, {"label": "Company", "fieldname": "company", "fieldtype": "Link", "width": "140px", "options": "Company"}, {"label": "Branch", "fieldname": "branch", "fieldtype": "Link", "width": "140px", "options": "Branch"}, {"label": "From Warehouse", "fieldname": "from_warehouse", "fieldtype": "Link", "width": "140px", "options": "Warehouse"}, {"label": "To Warehouse", "fieldname": "to_warehouse", "fieldtype": "Link", "width": "140px", "options": "Warehouse"}, {"label": "Status", "fieldname": "status", "fieldtype": "Select", "width": "140px", "options": "Draft\nApproved\nIn Transit\nCompleted\nCancelled"}, {"label": "Transit Warehouse", "fieldname": "transit_warehouse", "fieldtype": "Link", "width": "140px", "options": "Warehouse"}, {"label": "Reference", "fieldname": "reference", "fieldtype": "Data", "width": "140px"}, {"label": "Executed Stock Entry", "fieldname": "executed_stock_entry", "fieldtype": "Link", "width": "140px", "options": "Stock Entry"}, {"label": "Status", "fieldname": "docstatus", "fieldtype": "Data", "width": "90px"}]
	fields = [c["fieldname"] for c in columns if c["fieldname"] != "docstatus"] + ["docstatus"]
	conditions = []
	if True and filters.get("company"):
		conditions.append("company = %(company)s")
	if True and filters.get("branch"):
		conditions.append("branch = %(branch)s")
	date_field = "request_date"
	if date_field and filters.get("from_date") and filters.get("to_date"):
		conditions.append(date_field + " BETWEEN %(from_date)s AND %(to_date)s")
	where = (" WHERE " + " AND ".join(conditions)) if conditions else ""
	data = frappe.db.sql(
		"SELECT " + ", ".join("`" + f + "`" for f in fields) + " FROM `tabStock Transfer Request`" + where + " ORDER BY creation DESC",
		filters, as_dict=True,
	)
	for row in data:
		row["docstatus"] = {0:"Draft",1:"Submitted",2:"Cancelled"}.get(row.get("docstatus"), row.get("docstatus"))
	return columns, data
