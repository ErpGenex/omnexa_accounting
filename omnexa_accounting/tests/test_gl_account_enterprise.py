# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe.exceptions import ValidationError
from frappe.tests.utils import FrappeTestCase
from frappe.utils import random_string


class TestGLAccountEnterprise(FrappeTestCase):
	def setUp(self):
		super().setUp()
		self.company = frappe.db.get_value("Company", {}, "name", order_by="creation asc")
		if not self.company:
			self.skipTest("No company")

	def _new_account(self, **kwargs):
		doc = frappe.new_doc("Chart of Account")
		doc.company = self.company
		doc.account_name = kwargs.pop("account_name", f"Test {random_string(6)}")
		doc.account_class = kwargs.pop("account_class", "Asset")
		doc.account_type = kwargs.pop("account_type", doc.account_class)
		doc.is_group = kwargs.pop("is_group", 0)
		for k, v in kwargs.items():
			setattr(doc, k, v)
		doc.insert(ignore_permissions=True)
		self.addCleanup(lambda: frappe.delete_doc("Chart of Account", doc.name, force=1, ignore_permissions=True))
		return doc

	def test_auto_number_generation(self):
		doc = self._new_account(account_name="Auto Num Account")
		self.assertTrue(doc.account_number)

	def test_invalid_parent_class_blocked(self):
		# COA split: group/header nodes live in "Chart of Account".
		parent = frappe.get_doc({
			"doctype": "Chart of Account",
			"company": self.company,
			"account_number": f"T{random_string(6)}",
			"account_name": f"Parent Liability {random_string(6)}",
			"account_class": "Liability",
			"account_type": "Liability",
		})
		parent.insert(ignore_permissions=True)
		self.addCleanup(lambda: frappe.delete_doc("Chart of Account", parent.name, force=1, ignore_permissions=True))
		with self.assertRaises(ValidationError):
			self._new_account(
				account_name="Child Asset Under Liability",
				account_class="Asset",
				parent_account=parent.name,
				posting_type="Posting",
			)

	def test_gl_account_rejects_group(self):
		# COA split: GL Account is leaf-only.
		with self.assertRaises(ValidationError):
			self._new_account(account_name="No Groups Here", is_group=1, posting_type="Header")

	def test_control_account_requires_reconcilable(self):
		with self.assertRaises(ValidationError):
			self._new_account(account_name="Control Without Recon", posting_type="Control Account", is_reconcilable=0)
