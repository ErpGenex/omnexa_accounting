# Copyright (c) 2026, Omnexa
"""Permission-matrix tests for the Accounting Workspace role gates."""

from unittest.mock import patch

import frappe
from frappe.tests.utils import FrappeTestCase

from omnexa_accounting import accounting_workspace_api as api


def _roles(*roles):
	return patch.object(frappe, "get_roles", return_value=list(roles))


class TestAccountingRoleMatrix(FrappeTestCase):
	ACCOUNTING = {"Accounts Manager", "Accounts User", "Auditor",
	              "System Manager"}
	MANAGER_ONLY = {"Company Admin"}
	NON_ACCOUNTING = {"Projects User", "Sales User", "Stock User", "HR User",
	                  "Customer", "Supplier"}

	def setUp(self):
		self._prev = frappe.session.user
		frappe.set_user("acct-test@local")

	def tearDown(self):
		frappe.set_user(self._prev)

	def test_accountant_roles(self):
		for role in self.ACCOUNTING:
			with _roles(role):
				self.assertTrue(api._can_accountant(), role)
				self.assertTrue(api._can_manager(), role)

	def test_manager_only_roles(self):
		for role in self.MANAGER_ONLY:
			with _roles(role):
				self.assertFalse(api._can_accountant(), role)
				self.assertTrue(api._can_manager(), role)

	def test_non_accounting_roles(self):
		for role in self.NON_ACCOUNTING:
			with _roles(role):
				self.assertFalse(api._can_accountant(), role)
				self.assertFalse(api._can_manager(), role)

	def test_workspace_context_restricts_non_accounting(self):
		"""Non-accounting roles get a restricted context (no KPI data)."""
		with _roles("Sales User"), \
				patch.object(frappe, "has_permission", return_value=True):
			ctx = api.get_workspace_context()
			self.assertFalse(ctx.get("is_accountant"))
			self.assertFalse(ctx.get("is_manager"))

	def test_workspace_context_requires_journal_read(self):
		"""Users without Journal Entry read permission are denied outright."""
		frappe.set_user("Guest")
		with self.assertRaises(frappe.PermissionError):
			api.get_workspace_context()
