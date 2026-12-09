# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Add a DB-level unique index on (company, account_number) for GL Account.

The DocType validate() already rejects duplicates per company in Python;
this index is defense-in-depth against races and bulk imports. Skips
silently when the index exists or duplicates are present (duplicates are
reported via Error Log instead of aborting migrate).
"""

import frappe

INDEX_NAME = "unique_company_account_number"


def execute():
	indexes = frappe.db.sql(
		"""SELECT DISTINCT INDEX_NAME FROM information_schema.STATISTICS
		   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tabChart of Account'"""
	)
	if any(r[0] == INDEX_NAME for r in indexes):
		return

	dupes = frappe.db.sql(
		"""SELECT company, account_number, COUNT(*) c FROM `tabChart of Account`
		   GROUP BY company, account_number HAVING c > 1 LIMIT 20"""
	)
	if dupes:
		frappe.log_error(
			"GL Account (company, account_number) duplicates block unique index: "
			+ "; ".join(f"{d[0]}/{d[1]} x{d[2]}" for d in dupes),
			"add_gl_account_company_number_unique",
		)
		return

	frappe.db.sql(
		f"ALTER TABLE `tabChart of Account` ADD UNIQUE KEY `{INDEX_NAME}` (`company`, `account_number`)"
	)
	frappe.db.commit()
