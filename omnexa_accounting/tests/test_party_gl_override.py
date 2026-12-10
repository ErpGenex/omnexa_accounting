# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import random_string, today

from omnexa_accounting.utils.invoice_posting import _party_gl_account, post_sales_invoice_gl


class _FakeSalesInvoice:
	"""Minimal stand-in for a submitted Sales Invoice document."""

	def __init__(self, **kwargs):
		self.docstatus = 1
		self.branch = None
		self.activity = None
		self.is_return = 0
		self.tax_total = 0
		self.meta = None
		for key, value in kwargs.items():
			setattr(self, key, value)


class TestPartyGLOverride(FrappeTestCase):
	"""Phase-10 gap: party.gl_account override path in invoice posting."""

	def setUp(self):
		super().setUp()
		# the desk session may carry a branch/company view restriction that
		# would block test docs — lift it for the duration of the test
		self._saved_view_branch = frappe.defaults.get_user_default("omnexa_view_branch")
		self._saved_view_company = frappe.defaults.get_user_default("omnexa_view_company")
		frappe.defaults.set_user_default("omnexa_view_branch", "__ALL__")
		frappe.defaults.set_user_default("omnexa_view_company", "")
		self.addCleanup(self._restore_view_context)
		self.company = frappe.db.get_value(
			"Company",
			{
				"default_receivable_gl": ["is", "set"],
				"default_sales_revenue_gl": ["is", "set"],
			},
			"name",
		)
		if not self.company:
			self.skipTest("No company with receivable/income GL defaults")
		meta = frappe.get_meta("Chart of Account")
		filters = {"company": self.company, "is_group": 0}
		if meta.has_field("posting_type"):
			filters["posting_type"] = "Posting"
		self.override_account = frappe.db.get_value("Chart of Account", filters, "name")
		if not self.override_account:
			self.skipTest("No postable leaf account in Chart of Account")
		# keep org fields coherent — the session default branch may belong
		# to a different company than the GL-defaulted one
		self.branch = frappe.db.get_value("Branch", {"company": self.company}, "name")
		cust = {
			"doctype": "Customer",
			"customer_name": f"PT GL Override {random_string(6)}",
			"company": self.company,
		}
		if self.branch and frappe.get_meta("Customer").has_field("branch"):
			cust["branch"] = self.branch
		self.customer = frappe.get_doc(cust).insert(ignore_permissions=True)
		self.addCleanup(self._delete_customer)

	def _restore_view_context(self):
		frappe.defaults.set_user_default("omnexa_view_branch", self._saved_view_branch or "__ALL__")
		frappe.defaults.set_user_default("omnexa_view_company", self._saved_view_company or "")

	def _delete_customer(self):
		if frappe.db.exists("Customer", self.customer.name):
			frappe.delete_doc("Customer", self.customer.name, force=1, ignore_permissions=True)

	def _fake_invoice(self, name=None):
		return _FakeSalesInvoice(
			name=name or f"PT-SINV-{random_string(8)}",
			company=self.company,
			customer=self.customer.name,
			posting_date=today(),
			net_total=1000,
			grand_total=1000,
		)

	def test_party_gl_account_returns_override(self):
		frappe.db.set_value("Customer", self.customer.name, "gl_account", self.override_account)
		self.assertEqual(
			_party_gl_account(self.customer.name, "Customer"),
			self.override_account,
		)

	def test_party_gl_account_none_without_override(self):
		frappe.db.set_value("Customer", self.customer.name, "gl_account", None)
		self.assertIsNone(_party_gl_account(self.customer.name, "Customer"))

	def test_party_gl_account_ignores_missing_account(self):
		frappe.db.set_value("Customer", self.customer.name, "gl_account", "NOPE-404-GL")
		self.assertIsNone(_party_gl_account(self.customer.name, "Customer"))

	def test_posting_uses_party_account_override(self):
		frappe.db.set_value("Customer", self.customer.name, "gl_account", self.override_account)
		inv = self._fake_invoice()
		je_name = post_sales_invoice_gl(inv)
		self.assertTrue(je_name)
		self.addCleanup(self._delete_je, je_name)
		debit_line = frappe.db.get_value(
			"Journal Entry Account",
			{"parent": je_name, "debit": [">", 0]},
			"account",
		)
		self.assertEqual(debit_line, self.override_account)

	def test_posting_falls_back_to_company_default(self):
		frappe.db.set_value("Customer", self.customer.name, "gl_account", None)
		inv = self._fake_invoice()
		je_name = post_sales_invoice_gl(inv)
		self.assertTrue(je_name)
		self.addCleanup(self._delete_je, je_name)
		debit_line = frappe.db.get_value(
			"Journal Entry Account",
			{"parent": je_name, "debit": [">", 0]},
			"account",
		)
		self.assertEqual(
			debit_line,
			frappe.db.get_value("Company", self.company, "default_receivable_gl"),
		)

	def _delete_je(self, je_name):
		if not frappe.db.exists("Journal Entry", je_name):
			return
		je = frappe.get_doc("Journal Entry", je_name)
		if je.docstatus == 1:
			je.flags.ignore_permissions = True
			je.cancel()
		frappe.delete_doc("Journal Entry", je_name, force=1, ignore_permissions=True)
