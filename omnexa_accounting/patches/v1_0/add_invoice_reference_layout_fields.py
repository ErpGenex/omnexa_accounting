import frappe


def execute():
	# ---- Sales Invoice parent: missing reference-layout fields ----
	si_fields = [
		("invoice_display_no", "Data", "Invoice No.", "posting_date", 0, None),
		("payment_terms_text", "Data", "Payment Terms", "payment_mode", 0, None),
		("general_notes", "Small Text", "General Notes", "tax_shipping_section", 0, None),
		("discount_total", "Currency", "Discount Total", "tax_total", 0, None),
		("warehouse", "Link", "Warehouse", "set_warehouse", 0, None),
	]
	for fn, ft, label, after, reqd, opts in si_fields:
		if frappe.db.exists("Custom Field", {"dt": "Sales Invoice", "fieldname": fn}):
			continue
		doc = {"doctype": "Custom Field", "dt": "Sales Invoice", "fieldname": fn,
		       "fieldtype": ft, "label": label, "insert_after": after}
		if opts: doc["options"] = opts
		frappe.get_doc(doc).insert(ignore_permissions=True)
	# make warehouse a Link
	frappe.db.set_value("Custom Field", {"dt": "Sales Invoice", "fieldname": "warehouse"}, "options", "Warehouse")
	frappe.db.set_value("Custom Field", {"dt": "Sales Invoice", "fieldname": "warehouse"}, "fieldtype", "Link")

	# ---- Sales Invoice Item child: description/discount/warehouse ----
	item_fields = [
		("item_name_disp", "Data", "Description", "item_code", 0, None),
		("discount_percent", "Percent", "Discount %", "rate", 0, None),
		("warehouse", "Link", "Warehouse", "tax_rule", 0, "Warehouse"),
	]
	for fn, ft, label, after, reqd, opts in item_fields:
		if frappe.db.exists("Custom Field", {"dt": "Sales Invoice Item", "fieldname": fn}):
			continue
		doc = {"doctype": "Custom Field", "dt": "Sales Invoice Item", "fieldname": fn,
		       "fieldtype": ft, "label": label, "insert_after": after}
		if opts: doc["options"] = opts
		frappe.get_doc(doc).insert(ignore_permissions=True)
