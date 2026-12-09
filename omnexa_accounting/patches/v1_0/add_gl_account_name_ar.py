# Copyright (c) 2026, Omnexa and contributors
"""Backfill account_name_ar from English name when empty (initial bilingual seed)."""


def execute():
	import frappe

	if not frappe.db.has_column("Chart of Account", "account_name_ar"):
		return

	frappe.db.sql(
		"""
		UPDATE `tabChart of Account`
		SET account_name_ar = account_name
		WHERE IFNULL(account_name_ar, '') = '' AND IFNULL(account_name, '') != ''
		"""
	)
	frappe.db.commit()
