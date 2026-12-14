# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import flt, nowdate


class TestIntercompanyTransaction(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		cls.companies = frappe.get_all("Company", pluck="name", order_by="creation", limit=2)
		assert len(cls.companies) >= 2, "need at least 2 companies"
		cls.co_a, cls.co_b = cls.companies[0], cls.companies[1]
		for company in cls.companies:
			cls._ensure_account_mappings(company)

	@classmethod
	def _find_leaf(cls, company, account_name_like):
		return frappe.db.get_value(
			"Chart of Account",
			{"company": company, "is_group": 0, "account_name": ["like", f"%{account_name_like}%"]
	},
			"name",
		)

	@classmethod
	def _ensure_mapping(cls, company, category, account_name_like):
		if frappe.db.exists(
			"Account Mapping Profile",
			{"category": category, "scope_type": "Company", "scope_link": company, "status": "Active"
	},
		):
			return
		account = cls._find_leaf(company, account_name_like)
		if not account:
			return
		code = f"ICT-TEST-{category[:12]}-{company}"[:80]
		if frappe.db.exists("Account Mapping Profile", code):
			code = f"{code}-{frappe.generate_hash(length=4)}"
		frappe.get_doc(
			{
				"doctype": "Account Mapping Profile",
				"profile_code": code,
				"title": f"Test {category} — {company}",
				"scope_type": "Company",
				"scope_doctype": "Company",
				"scope_link": company,
				"category": category,
				"gl_account": account,
				"inheritance_mode": "OVERRIDE",
				"status": "Active",
			}
		).insert(ignore_permissions=True)

	@classmethod
	def _ensure_account_mappings(cls, company):
		"""Guarantee the categories intercompany posting resolves."""
		cls._ensure_mapping(company, "Other Income", "Income")
		cls._ensure_mapping(company, "Other Expense", "Expense")
		cls._ensure_mapping(company, "Cash", "Petty Cash")

	def _mk(self, **kw):
		args = dict(
			doctype="Intercompany Transaction",
			naming_series="ICT-.YYYY.-",
			transaction_type="Expense Recharge",
			direction="Receivable",
			company=self.co_a,
			counterparty_company=self.co_b,
			posting_date=nowdate(),
			currency=frappe.db.get_value("Company", self.co_a, "default_currency") or "USD",
			amount=1000,
			tax_amount=0,
		)
		args.update(kw)
		return frappe.get_doc(args)

	def test_same_company_rejected(self):
		doc = self._mk(counterparty_company=self.co_a)
		self.assertRaises(frappe.ValidationError, doc.insert)

	def test_zero_amount_rejected(self):
		doc = self._mk(amount=0)
		self.assertRaises(frappe.ValidationError, doc.insert)

	def test_idempotency(self):
		doc = self._mk(idempotency_key="ICT-TEST-1")
		doc.insert()
		dup = self._mk(idempotency_key="ICT-TEST-1")
		self.assertRaises(frappe.ValidationError, dup.insert)
		doc.delete()

	def test_post_creates_mirrored_jes(self):
		doc = self._mk()
		doc.insert()
		try:
			doc.post()
			self.assertEqual(doc.status, "Posted")
			self.assertTrue(doc.journal_entry_primary)
			self.assertTrue(doc.journal_entry_counterparty)
			# primary JE belongs to co_a, counterparty JE to co_b
			self.assertEqual(frappe.db.get_value("Journal Entry", doc.journal_entry_primary, "company"), self.co_a)
			self.assertEqual(frappe.db.get_value("Journal Entry", doc.journal_entry_counterparty, "company"), self.co_b)
			# both submitted and balanced
			for je in (doc.journal_entry_primary, doc.journal_entry_counterparty):
				self.assertEqual(frappe.db.get_value("Journal Entry", je, "docstatus"), 1)
				accs = frappe.db.sql(
					"SELECT debit, credit FROM `tabJournal Entry Account` WHERE parent=%s", je
				)
				self.assertAlmostEqual(sum(r[0] for r in accs), sum(r[1] for r in accs), places=2)
		finally:
			self._cleanup(doc)

	def test_settle_partial_and_full(self):
		doc = self._mk()
		doc.insert()
		try:
			doc.post()
			doc.settle(400)
			self.assertEqual(doc.status, "Partially Settled")
			self.assertEqual(flt(doc.settled_amount), 400)
			self.assertEqual(len(doc.settlements), 1)
			doc.settle(600)
			self.assertEqual(doc.status, "Settled")
			self.assertEqual(len(doc.settlements), 2)
		finally:
			self._cleanup(doc)

	def test_settle_over_open_rejected(self):
		doc = self._mk()
		doc.insert()
		try:
			doc.post()
			self.assertRaises(frappe.ValidationError, doc.settle, 5000)
		finally:
			self._cleanup(doc)

	def test_cancel_blocked_after_settle(self):
		doc = self._mk()
		doc.insert()
		try:
			doc.post()
			doc.settle(100)
			self.assertRaises(frappe.ValidationError, doc.cancel)
		finally:
			self._cleanup(doc, force=True)

	def _cleanup(self, doc, force=False):
		try:
			if doc.status in {"Posted", "Partially Settled"}:
				for f in ("journal_entry_primary", "journal_entry_counterparty"):
					je = getattr(doc, f, None)
					if je and frappe.db.get_value("Journal Entry", je, "docstatus") == 1:
						frappe.get_doc("Journal Entry", je).cancel()
			doc.reload()
			doc.status = "Cancelled"
			doc.save(ignore_permissions=True)
			doc.delete()
		except Exception:
			frappe.db.rollback()
