# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""DB-level unique indexes on (company, business_code) for core masters.

Defense-in-depth against races and bulk imports — the controllers already
validate uniqueness per company in Python. Skips silently when the index
exists or duplicates are present (duplicates are logged, migrate continues).
"""

import frappe

TARGETS = [
	("tabCustomer", "uniq_cust_company_code", "customer_code"),
	("tabSupplier", "uniq_supp_company_code", "supplier_code"),
	("tabEmployee", "uniq_emp_company_code", "employee_code"),
	("tabItem", "uniq_item_company_code", "item_code"),
]


def _index_exists(table: str, index_name: str) -> bool:
	rows = frappe.db.sql(
		"""SELECT DISTINCT INDEX_NAME FROM information_schema.STATISTICS
		   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s""",
		(table,),
	)
	return any(r[0] == index_name for r in rows)


def execute():
	for table, index_name, code_field in TARGETS:
		if not frappe.db.has_table(table):
			continue
		if _index_exists(table, index_name):
			continue
		dupes = frappe.db.sql(
			f"""SELECT company, `{code_field}` c, COUNT(*) n FROM `{table}`
				GROUP BY company, `{code_field}` HAVING n > 1 LIMIT 20"""
		)
		if dupes:
			frappe.log_error(
				title=f"Business code unique index skipped: {table}",
				message=f"Duplicate (company, {code_field}) rows present; index {index_name} not created.\n"
				+ "\n".join(str(d) for d in dupes),
			)
			continue
		frappe.db.sql(
			f"ALTER TABLE `{table}` ADD UNIQUE KEY `{index_name}` (`company`, `{code_field}`)"
		)
	frappe.db.commit()
