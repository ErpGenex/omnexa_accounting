# Auto-generated standard list report (audit gap closure)
import frappe
from frappe import _


def execute(filters=None):
	filters = frappe._dict(filters or {})
	columns = [{"label": "Timesheet Entry", "fieldname": "name", "fieldtype": "Link", "options": "Timesheet Entry", "width": "180px"}, {"label": "Company", "fieldname": "company", "fieldtype": "Link", "width": "140px", "options": "Company"}, {"label": "Branch", "fieldname": "branch", "fieldtype": "Link", "width": "140px", "options": "Branch"}, {"label": "Project Template", "fieldname": "project_template", "fieldtype": "Link", "width": "140px", "options": "Project Template"}, {"label": "Project Contract", "fieldname": "project_contract", "fieldtype": "Link", "width": "140px", "options": "Project Contract"}, {"label": "BOQ Item", "fieldname": "boq_item", "fieldtype": "Link", "width": "140px", "options": "BOQ Item"}, {"label": "Employee", "fieldname": "employee", "fieldtype": "Link", "width": "140px", "options": "Employee"}, {"label": "Task Title", "fieldname": "task_title", "fieldtype": "Data", "width": "140px"}, {"label": "Sales Invoice", "fieldname": "sales_invoice", "fieldtype": "Link", "width": "140px", "options": "Sales Invoice"}, {"label": "Status", "fieldname": "docstatus", "fieldtype": "Data", "width": "90px"}]
	fields = [c["fieldname"] for c in columns if c["fieldname"] != "docstatus"] + ["docstatus"]
	conditions = []
	if True and filters.get("company"):
		conditions.append("company = %(company)s")
	if True and filters.get("branch"):
		conditions.append("branch = %(branch)s")
	date_field = "posting_date"
	if date_field and filters.get("from_date") and filters.get("to_date"):
		conditions.append(date_field + " BETWEEN %(from_date)s AND %(to_date)s")
	where = (" WHERE " + " AND ".join(conditions)) if conditions else ""
	data = frappe.db.sql(
		"SELECT " + ", ".join("`" + f + "`" for f in fields) + " FROM `tabTimesheet Entry`" + where + " ORDER BY creation DESC",
		filters, as_dict=True,
	)
	for row in data:
		row["docstatus"] = {0:"Draft",1:"Submitted",2:"Cancelled"}.get(row.get("docstatus"), row.get("docstatus"))
	return columns, data
