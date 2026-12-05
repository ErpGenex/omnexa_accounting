# Copyright (c) 2026, Omnexa
"""Phase 5 acceptance tests — spec §17 (28 cases) for the Financing module.

Each test maps to one acceptance case. Tests create isolated fixtures and
clean up after themselves; they skip when site prerequisites are absent.
"""
from frappe.tests.utils import FrappeTestCase

import frappe
from frappe.utils import add_days, flt, nowdate

from omnexa_accounting.omnexa_accounting.doctype.financing_agreement.financing_agreement import (
	scan_overdue_agreements,
)
from omnexa_accounting.utils.account_mapping import resolve_gl_account


def _company():
	return frappe.db.get_value("Company", {}, "name")


def _branch(company):
	return frappe.db.get_value("Branch", {"company": company}, "name")


def _activity():
	return frappe.db.get_value("Activity", {"status": "Active"}, "name")


class TestFinancingAcceptance(FrappeTestCase):
	"""28 acceptance cases for Financing Agreement / Disbursement / Repayment /
	Profit Distribution / Risk Event."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		cls.company = _company()
		cls.branch = _branch(cls.company) if cls.company else None
		cls.activity = _activity()
		cls.companies = frappe.get_all("Company", pluck="name")
		cls.financiers = [c for c in cls.companies if c != cls.company][:3] or cls.companies[:3]
		cls.created = []

	def setUp(self):
		if not self.company:
			self.skipTest("No Company on site")

	def tearDown(self):
		for dt, name in reversed(self.created):
			if frappe.db.exists(dt, name):
				frappe.delete_doc(dt, name, force=True, ignore_permissions=True)
		frappe.db.commit()
		super().tearDown()

	# ---------- helpers ----------

	def _agreement(self, **overrides):
		doc = frappe.new_doc("Financing Agreement")
		doc.update({
			"financing_type": "Repayable Loan",
			"legal_borrower_or_investee": self.company,
			"company": self.company,
			"branch": self.branch,
			"activity": self.activity,
			"currency": "USD",
			"approved_financing_limit": 100000,
			"committed_amount": 100000,
			"effective_date": nowdate(),
			"maturity_date": add_days(nowdate(), 365),
			"profit_sharing_percentage": 10,
			"requested_by": "Administrator",
		})
		doc.update(overrides)
		doc.insert(ignore_permissions=True)
		self.created.append(("Financing Agreement", doc.name))
		return doc

	def _approve_activate(self, agr):
		agr.approve()
		agr.activate()
		return agr

	def _disbursement(self, agr, amount=50000, **overrides):
		doc = frappe.new_doc("Financing Disbursement")
		doc.update({
			"agreement": agr.name,
			"disbursement_type": "Partial",
			"amount": amount,
			"posting_date": nowdate(),
			"status": "Pending Approval",
			"requested_by": "Administrator",
		})
		doc.update(overrides)
		doc.insert(ignore_permissions=True)
		self.created.append(("Financing Disbursement", doc.name))
		return doc

	def _disburse(self, agr, amount, **overrides):
		d = self._disbursement(agr, amount, **overrides)
		d.approve()
		d.disburse()
		return d

	def _repayment(self, agr, total, principal=0, profit=0, **overrides):
		doc = frappe.new_doc("Financing Repayment")
		doc.update({
			"agreement": agr.name,
			"settlement_type": "Partial",
			"total_amount": total,
			"principal_amount": principal,
			"profit_amount": profit,
			"posting_date": nowdate(),
			"status": "Pending Approval",
			"requested_by": "Administrator",
		})
		doc.update(overrides)
		doc.insert(ignore_permissions=True)
		self.created.append(("Financing Repayment", doc.name))
		return doc

	def _settle(self, agr, total, principal=0, profit=0, **overrides):
		r = self._repayment(agr, total, principal, profit, **overrides)
		r.approve()
		r.settle()
		return r

	def _need_financiers(self, n):
		if len(self.financiers) < n:
			self.skipTest(f"Need {n} companies for financier links")

	def _profit_distribution(self, agr, net_profit=10000):
		doc = frappe.new_doc("Financing Profit Distribution")
		doc.update({
			"agreement": agr.name,
			"net_profit": net_profit,
			"status": "Pending Approval",
			"requested_by": "Administrator",
		})
		doc.insert(ignore_permissions=True)
		self.created.append(("Financing Profit Distribution", doc.name))
		return doc

	# ---------- spec §17 cases ----------

	def test_01_internal_company_financing(self):
		agr = self._agreement(financing_type="Internal Company")
		self.assertEqual(agr.financing_type, "Internal Company")
		self.assertEqual(agr.agreement_status, "Draft")

	def test_02_external_financing(self):
		agr = self._agreement(financing_type="External Investor")
		self.assertEqual(agr.financing_type, "External Investor")

	def test_03_bank_funded_source_allocation(self):
		agr = self._agreement(financing_type="Multiple Sources")
		agr.append("source_allocations", {
			"provider": self.company, "source_type": "CompanyBank",
			"share_percentage": 100, "committed_amount": 100000,
		})
		agr.save(ignore_permissions=True)
		self.assertEqual(len(agr.source_allocations), 1)

	def test_04_branch_funded(self):
		agr = self._agreement(financing_type="Branch", source_type="BranchTreasury")
		self.assertEqual(agr.financing_type, "Branch")

	def test_05_activity_funded(self):
		agr = self._agreement(financing_type="Activity", source_type="ActivityTreasury")
		self.assertEqual(agr.financing_type, "Activity")

	def test_06_multi_source_project(self):
		agr = self._agreement(financing_type="Multiple Sources")
		agr.append("source_allocations", {"provider": self.company, "source_type": "CompanyBank", "share_percentage": 60, "committed_amount": 60000})
		agr.append("source_allocations", {"provider": self.company, "source_type": "ExternalInvestor", "share_percentage": 40, "committed_amount": 40000})
		agr.save(ignore_permissions=True)
		total = sum(flt(r.share_percentage) for r in agr.source_allocations)
		self.assertEqual(total, 100)

	def test_07_one_financier_many_projects(self):
		a1 = self._agreement()
		a2 = self._agreement()
		self.assertEqual(a1.legal_borrower_or_investee, a2.legal_borrower_or_investee)
		self.assertNotEqual(a1.name, a2.name)

	def test_08_partial_disbursement(self):
		agr = self._approve_activate(self._agreement(committed_amount=100000))
		d = self._disburse(agr, 30000, disbursement_type="Partial")
		agr.reload()
		self.assertEqual(flt(agr.disbursed_amount), 30000)
		self.assertEqual(d.status, "Disbursed")

	def test_09_full_disbursement(self):
		agr = self._approve_activate(self._agreement(committed_amount=50000, approved_financing_limit=50000))
		d = self._disburse(agr, 50000, disbursement_type="Full")
		agr.reload()
		self.assertEqual(flt(agr.disbursed_amount), 50000)

	def test_10_limit_enforcement(self):
		agr = self._approve_activate(self._agreement(committed_amount=40000))
		with self.assertRaises(frappe.ValidationError):
			self._disbursement(agr, 50000)

	def test_11_insufficient_remaining_capacity(self):
		agr = self._approve_activate(self._agreement(committed_amount=10000))
		self._disburse(agr, 8000)
		with self.assertRaises(frappe.ValidationError):
			self._disbursement(agr, 5000)  # only 2000 remaining

	def test_12_principal_profit_repayment_split(self):
		agr = self._approve_activate(self._agreement(committed_amount=50000, approved_financing_limit=50000))
		self._disburse(agr, 50000)
		r = self._settle(agr, 22000, principal=20000, profit=2000)
		agr.reload()
		self.assertEqual(flt(agr.outstanding_principal), 30000)
		self.assertEqual(r.status, "Settled")
		self.assertEqual(flt(r.principal_amount), 20000)
		self.assertEqual(flt(r.profit_amount), 2000)

	def test_13_partial_principal_repayment(self):
		agr = self._approve_activate(self._agreement(committed_amount=40000, approved_financing_limit=40000))
		self._disburse(agr, 40000)
		self._settle(agr, 10000, principal=10000)
		agr.reload()
		self.assertEqual(flt(agr.outstanding_principal), 30000)
		self.assertNotEqual(agr.agreement_status, "Closed")

	def test_14_full_settlement_zeroes_outstanding(self):
		agr = self._approve_activate(self._agreement(committed_amount=20000, approved_financing_limit=20000))
		self._disburse(agr, 20000)
		self._settle(agr, 20000, principal=20000)
		agr.reload()
		self.assertEqual(flt(agr.outstanding_principal), 0)

	def test_15_profit_calculation_pro_rata(self):
		self._need_financiers(2)
		agr = self._approve_activate(self._agreement())
		fa, fb = self.financiers[0], self.financiers[1]
		agr.append("profit_distribution_schedule", {"financier": fa, "share_percentage": 60})
		agr.append("profit_distribution_schedule", {"financier": fb, "share_percentage": 40})
		agr.save(ignore_permissions=True)
		p = self._profit_distribution(agr, 10000)
		p.calculate()
		shares = {r.financier: flt(r.calculated_amount) for r in p.lines}
		self.assertEqual(shares.get(fa), 6000)
		self.assertEqual(shares.get(fb), 4000)
		self.assertEqual(flt(p.total_calculated), 10000)

	def test_16_profit_calc_normalizes_shares(self):
		self._need_financiers(2)
		agr = self._approve_activate(self._agreement())
		agr.append("profit_distribution_schedule", {"financier": self.financiers[0], "share_percentage": 30})
		agr.append("profit_distribution_schedule", {"financier": self.financiers[1], "share_percentage": 30})
		agr.save(ignore_permissions=True)
		p = self._profit_distribution(agr, 10000)
		p.calculate()
		total = sum(flt(r.calculated_amount) for r in p.lines)
		self.assertEqual(total, 10000)  # normalized to 50/50 of basis

	def test_17_multi_financier_shares(self):
		self._need_financiers(3)
		agr = self._approve_activate(self._agreement())
		for f, s in zip(self.financiers, (50, 30, 20)):
			agr.append("profit_distribution_schedule", {"financier": f, "share_percentage": s})
		agr.save(ignore_permissions=True)
		p = self._profit_distribution(agr, 9000)
		p.calculate()
		shares = {r.financier: flt(r.calculated_amount) for r in p.lines}
		fx, fy, fz = self.financiers
		self.assertEqual(shares[fx], 4500)
		self.assertEqual(shares[fy], 2700)
		self.assertEqual(shares[fz], 1800)

	def test_18_loss_scenario_risk_event(self):
		agr = self._approve_activate(self._agreement(committed_amount=30000))
		ev = frappe.new_doc("Financing Risk Event")
		ev.update({
			"agreement": agr.name, "event_type": "Loss", "severity": "Critical",
			"event_date": nowdate(), "amount_at_risk": 30000,
			"description": "Project loss scenario", "company": self.company,
		})
		ev.insert(ignore_permissions=True)
		self.created.append(("Financing Risk Event", ev.name))
		ev.resolve("Loss allocated per agreement terms")
		self.assertEqual(ev.status, "Resolved")

	def test_19_project_cancellation(self):
		agr = self._approve_activate(self._agreement())
		status = agr.terminate("Project cancelled by client")
		self.assertEqual(status, "Terminated")
		evs = frappe.get_all("Financing Risk Event", filters={"agreement": agr.name, "event_type": "Cancellation"}, pluck="name")
		self.assertTrue(evs)
		for e in evs:
			frappe.delete_doc("Financing Risk Event", e, force=True, ignore_permissions=True)

	def test_20_delayed_collection_overdue_scan(self):
		agr = self._approve_activate(self._agreement())
		agr.append("repayment_schedule", {
			"due_date": add_days(nowdate(), -5),
			"principal_amount": 5000, "profit_amount": 500, "status": "Pending",
		})
		agr.save(ignore_permissions=True)
		created1 = scan_overdue_agreements()
		created2 = scan_overdue_agreements()
		mine1 = [e for e in created1 if frappe.db.get_value("Financing Risk Event", e, "agreement") == agr.name]
		mine2 = [e for e in created2 if frappe.db.get_value("Financing Risk Event", e, "agreement") == agr.name]
		self.assertTrue(mine1, "expected an overdue event for this agreement")
		self.assertFalse(mine2, "second scan must be idempotent")
		for e in frappe.get_all("Financing Risk Event", filters={"agreement": agr.name}, pluck="name"):
			frappe.delete_doc("Financing Risk Event", e, force=True, ignore_permissions=True)

	def test_21_profit_distribution_approval(self):
		self._need_financiers(1)
		agr = self._approve_activate(self._agreement())
		agr.append("profit_distribution_schedule", {"financier": self.financiers[0], "share_percentage": 100})
		agr.save(ignore_permissions=True)
		p = self._profit_distribution(agr, 5000)
		p.calculate()
		p.approve()
		self.assertEqual(p.status, "Approved")
		self.assertEqual(flt(p.total_approved), 5000)

	def test_22_distribution_payment_syncs_back(self):
		self._need_financiers(1)
		agr = self._approve_activate(self._agreement())
		agr.append("profit_distribution_schedule", {"financier": self.financiers[0], "share_percentage": 100})
		agr.save(ignore_permissions=True)
		p = self._profit_distribution(agr, 8000)
		p.calculate()
		p.approve()
		p.mark_paid()
		agr.reload()
		line = agr.profit_distribution_schedule[0]
		self.assertEqual(flt(line.paid_amount), 8000)
		self.assertEqual(p.status, "Paid")

	def test_23_disbursement_posts_journal_entry(self):
		cash = resolve_gl_account(self.company, "Cash")
		recv = resolve_gl_account(self.company, "Financing Receivable")
		if not (cash and recv):
			self.skipTest("Financing account mapping not configured")
		agr = self._approve_activate(self._agreement(committed_amount=20000, approved_financing_limit=20000))
		d = self._disburse(agr, 20000)
		d.reload()
		self.assertTrue(d.journal_entry, "expected journal_entry link on disbursement")
		self.assertEqual(frappe.db.get_value("Journal Entry", d.journal_entry, "docstatus"), 1)

	def test_24_payment_reference_trail(self):
		agr = self._approve_activate(self._agreement(committed_amount=10000, approved_financing_limit=10000))
		d = self._disbursement(agr, 10000)
		d.approve()
		d.disburse(payment_reference="TRX-TEST-001")
		d.reload()
		self.assertEqual(d.payment_reference, "TRX-TEST-001")

	def test_25_guest_cannot_read_financing(self):
		frappe.set_user("Guest")
		try:
			self.assertFalse(frappe.has_permission("Financing Agreement", "read"))
		finally:
			frappe.set_user("Administrator")

	def test_26_duplicate_disbursement_key_rejected(self):
		agr = self._approve_activate(self._agreement(committed_amount=30000))
		self._disbursement(agr, 10000, idempotency_key="ACC-KEY-1")
		with self.assertRaises(frappe.ValidationError):
			self._disbursement(agr, 10000, idempotency_key="ACC-KEY-1")

	def test_27_version_lock_preserves_terms(self):
		agr = self._approve_activate(self._agreement(committed_amount=25000))
		agr.approved_financing_limit = 999999
		with self.assertRaises(frappe.ValidationError):
			agr.save(ignore_permissions=True)

	def test_28_closure_after_full_settlement(self):
		agr = self._approve_activate(self._agreement(committed_amount=15000, approved_financing_limit=15000))
		self._disburse(agr, 15000)
		agr.reload()
		with self.assertRaises(frappe.ValidationError):
			agr.close()
		self._settle(agr, 15000, principal=15000)
		agr.reload()
		status = agr.close()
		self.assertEqual(status, "Closed")
		self.assertEqual(agr.agreement_status, "Closed")
