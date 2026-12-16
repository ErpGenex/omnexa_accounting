# Auto-generated standard list report (audit gap closure)
import frappe
from frappe import _


def execute(filters=None):
	filters = frappe._dict(filters or {})
	columns = [{"label": "Stock Reconciliation", "fieldname": "name", "fieldtype": "Link", "options": "Stock Reconciliation", "width": "180px"}, {"label": "Company", "fieldname": "company", "fieldtype": "Link", "width": "140px", "options": "Company"}, {"label": "Activity", "fieldname": "activity", "fieldtype": "Link", "width": "140px", "options": "Activity"}, {"label": "Branch", "fieldname": "branch", "fieldtype": "Link", "width": "140px", "options": "Branch"}, {"label": "Cadence", "fieldname": "cadence", "fieldtype": "Select", "width": "140px", "options": "Weekly\nMonthly\nQuarterly"}, {"label": "Amended From", "fieldname": "amended_from", "fieldtype": "Link", "width": "140px", "options": "Stock Reconciliation"}, {"label": "Workflow State", "fieldname": "workflow_state", "fieldtype": "Link", "width": "140px", "options": "Workflow State"}, {"label": "External Reference", "fieldname": "external_reference", "fieldtype": "Data", "width": "140px"}, {"label": "Reconciliation Date", "fieldname": "reconciliation_date", "fieldtype": "Date", "width": "140px"}, {"label": "Status", "fieldname": "docstatus", "fieldtype": "Data", "width": "90px"}]
	fields = [c["fieldname"] for c in columns if c["fieldname"] != "docstatus"] + ["docstatus"]
	conditions = []
	if True and filters.get("company"):
		conditions.append("company = %(company)s")
	if True and filters.get("branch"):
		conditions.append("branch = %(branch)s")
	date_field = "reconciliation_date"
	if date_field and filters.get("from_date") and filters.get("to_date"):
		conditions.append(date_field + " BETWEEN %(from_date)s AND %(to_date)s")
	where = (" WHERE " + " AND ".join(conditions)) if conditions else ""
	data = frappe.db.sql(
		"SELECT " + ", ".join("`" + f + "`" for f in fields) + " FROM `tabStock Reconciliation`" + where + " ORDER BY creation DESC",
		filters, as_dict=True,
	)
	for row in data:
		row["docstatus"] = {0:"Draft",1:"Submitted",2:"Cancelled"}.get(row.get("docstatus"), row.get("docstatus"))
	return columns, data
