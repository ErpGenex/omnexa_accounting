# Auto-generated standard list report (audit gap closure)
import frappe
from frappe import _


def execute(filters=None):
	filters = frappe._dict(filters or {})
	columns = [{"label": "Quality Inspection", "fieldname": "name", "fieldtype": "Link", "options": "Quality Inspection", "width": "180px"}, {"label": "Naming Series", "fieldname": "naming_series", "fieldtype": "Select", "width": "140px", "options": "QI.YYYY.-.####"}, {"label": "Company", "fieldname": "company", "fieldtype": "Link", "width": "140px", "options": "Company"}, {"label": "Branch", "fieldname": "branch", "fieldtype": "Link", "width": "140px", "options": "Branch"}, {"label": "Activity", "fieldname": "activity", "fieldtype": "Link", "width": "140px", "options": "Activity"}, {"label": "Inspection Type", "fieldname": "inspection_type", "fieldtype": "Select", "width": "140px", "options": "Incoming\nOutgoing\nIn-Process\nRandom"}, {"label": "Item", "fieldname": "item", "fieldtype": "Link", "width": "140px", "options": "Item"}, {"label": "Item Code", "fieldname": "item_code", "fieldtype": "Data", "width": "140px"}, {"label": "Warehouse", "fieldname": "warehouse", "fieldtype": "Link", "width": "140px", "options": "Warehouse"}, {"label": "Status", "fieldname": "docstatus", "fieldtype": "Data", "width": "90px"}]
	fields = [c["fieldname"] for c in columns if c["fieldname"] != "docstatus"] + ["docstatus"]
	conditions = []
	if True and filters.get("company"):
		conditions.append("company = %(company)s")
	if True and filters.get("branch"):
		conditions.append("branch = %(branch)s")
	date_field = "inspection_date"
	if date_field and filters.get("from_date") and filters.get("to_date"):
		conditions.append(date_field + " BETWEEN %(from_date)s AND %(to_date)s")
	where = (" WHERE " + " AND ".join(conditions)) if conditions else ""
	data = frappe.db.sql(
		"SELECT " + ", ".join("`" + f + "`" for f in fields) + " FROM `tabQuality Inspection`" + where + " ORDER BY creation DESC",
		filters, as_dict=True,
	)
	for row in data:
		row["docstatus"] = {0:"Draft",1:"Submitted",2:"Cancelled"}.get(row.get("docstatus"), row.get("docstatus"))
	return columns, data
