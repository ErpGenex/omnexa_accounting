# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Smoke + tie-out tests for IFRS disclosure script reports."""

import importlib

import frappe
from frappe.tests.utils import FrappeTestCase

from omnexa_accounting.utils.ifrs_disclosure import net_profit_for_period

REPORT_MODULES = {
	"Statement of Other Comprehensive Income": "statement_of_other_comprehensive_income",
	"Related Party Transactions IAS 24": "related_party_transactions_ias_24",
	"Income Tax Reconciliation IAS 12": "income_tax_reconciliation_ias_12",
	"Fair Value Measurements IFRS 13": "fair_value_measurements_ifrs_13",
	"Lease Disclosures IFRS 16": "lease_disclosures_ifrs_16",
	"IFRS 18 Statement of Profit or Loss": "ifrs_18_statement_of_profit_or_loss",
}


class TestIFRSDisclosureReports(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		cls.company = frappe.db.get_value("Company", {}, "name", order_by="creation asc")
		if not cls.company:
			return
		cls.filters = {
			"company": cls.company,
			"from_date": "2000-01-01",
			"to_date": "2100-12-31",
		}

	def _execute(self, report_name):
		folder = REPORT_MODULES[report_name]
		module = importlib.import_module(
			f"omnexa_accounting.omnexa_accounting.report.{folder}.{folder}"
		)
		return module.execute(dict(self.filters))

	def test_reports_execute(self):
		if not self.company:
			self.skipTest("No company")
		for report_name in REPORT_MODULES:
			with self.subTest(report=report_name):
				columns, data = self._execute(report_name)
				self.assertTrue(columns)
				self.assertIsInstance(data, list)

	def test_ifrs18_profit_or_loss_ties_to_gl(self):
		if not self.company:
			self.skipTest("No company")
		columns, data = self._execute("IFRS 18 Statement of Profit or Loss")
		pl_row = next(
			(r for r in data if r.get("account_name") == "Profit or loss for the period"),
			None,
		)
		self.assertIsNotNone(pl_row, "IFRS 18 report missing P&L total row")
		expected = net_profit_for_period(self.filters)
		self.assertAlmostEqual(pl_row["amount"], expected, places=2)

	def test_soci_has_comprehensive_income_section(self):
		if not self.company:
			self.skipTest("No company")
		columns, data = self._execute("Statement of Other Comprehensive Income")
		sections = {r.get("section") for r in data}
		self.assertTrue(any("comprehensive" in (s or "").lower() for s in sections))
