frappe.query_reports['purchase_budget'] = {
	filters: [{"fieldname": "company", "fieldtype": "Link", "options": "Company", "label": "Company", "reqd": 0}, {"fieldname": "branch", "fieldtype": "Link", "options": "Branch", "label": "Branch", "reqd": 0}]
};
