# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Tests for the activity setup wizard API and the unified workspace API."""

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import random_string

from omnexa_accounting import activity_setup_api, accounting_workspace_api


class TestActivitySetupAPI(FrappeTestCase):
	def setUp(self):
		super().setUp()
		self.company = frappe.db.get_value("Company", {}, "name", order_by="creation asc")
		self.branch = frappe.db.get_value("Branch", {"company": self.company}, "name")
		if not self.company or not self.branch:
			self.skipTest("No company/branch")
		self.suffix = random_string(6).lower()
		self.activity_code = f"t_{self.suffix}"
		self.created = {"activity": None, "branch_activities": [], "cost_centers": [],
				"warehouses": [], "gl_accounts": []}

	def tearDown(self):
		# GL leaves first, then COA group nodes (ACT roots), then dependents.
		if self.created["activity"]:
			for r in frappe.get_all(
				"Chart of Account", filters={"activity": self.activity_code}, pluck="name"
			):
				frappe.delete_doc("Chart of Account", r, force=True, ignore_permissions=True)
			for r in frappe.get_all(
				"Chart of Account", filters={"activity": self.activity_code}, pluck="name"
			):
				frappe.delete_doc("Chart of Account", r, force=True, ignore_permissions=True)
		for name in self.created["warehouses"]:
			if frappe.db.exists("Warehouse", name):
				frappe.delete_doc("Warehouse", name, force=True, ignore_permissions=True)
		for name in self.created["cost_centers"]:
			if frappe.db.exists("Cost Center", name):
				frappe.delete_doc("Cost Center", name, force=True, ignore_permissions=True)
		for name in self.created["branch_activities"]:
			if frappe.db.exists("Branch Activity", name):
				frappe.delete_doc("Branch Activity", name, force=True, ignore_permissions=True)
		if self.created["activity"] and frappe.db.exists("Activity", self.activity_code):
			frappe.delete_doc("Activity", self.activity_code, force=True, ignore_permissions=True)
		frappe.db.commit()
		super().tearDown()

	def _payload(self, **over):
		p = {
			"company": self.company,
			"activity": {
				"mode": "new",
				"activity_code": self.activity_code,
				"activity_name_en": f"Test Activity {self.suffix}",
				"activity_name_ar": "",
				"status": "Active",
			},
			"assignments": [{
				"branch": self.branch,
				"financial_mode": "branch_dependent",
				"own_legal_entity": 0,
			}],
			"cost_center": {"mode": "none"},
			"defaults": {"ensure_root": True},
			"warehouses": [],
		}
		p.update(over)
		return p

	def test_preview_requires_company(self):
		r = activity_setup_api.preview_setup(self._payload(company=None))
		self.assertFalse(r["ok"])

	def test_preview_requires_activity_fields(self):
		p = self._payload()
		p["activity"]["activity_code"] = ""
		p["activity"]["activity_name_en"] = ""
		r = activity_setup_api.preview_setup(p)
		self.assertFalse(r["ok"])
		self.assertTrue(r["errors"])

	def test_preview_rejects_unknown_branch(self):
		p = self._payload()
		p["assignments"][0]["branch"] = "NO-SUCH-BRANCH"
		r = activity_setup_api.preview_setup(p)
		self.assertFalse(r["ok"])

	def test_submit_creates_full_chain(self):
		p = self._payload(cost_center={"mode": "create", "cost_center_name": f"CC {self.suffix}"},
				warehouses=[{"mode": "create", "warehouse_name": f"WH {self.suffix}",
							 "warehouse_code": f"W{self.suffix[:4]}", "warehouse_type": "Raw Material"}])
		res = activity_setup_api.submit_setup(p)
		self.assertTrue(res["ok"], res.get("errors"))
		r = res["results"]
		self.created["activity"] = r["activity"]["name"]
		self.created["branch_activities"] = [b["name"] for b in r["branch_activities"]]
		if r.get("cost_center"):
			self.created["cost_centers"].append(r["cost_center"]["name"])
		self.created["warehouses"] = [w["name"] for w in r["warehouses"]]

		self.assertTrue(frappe.db.exists("Activity", self.activity_code))
		for ba in self.created["branch_activities"]:
			self.assertTrue(frappe.db.exists("Branch Activity", ba))
		# ACT root (Chart of Account) + canonical leaf accounts provisioned
		roots = frappe.get_all("Chart of Account", filters={"activity": self.activity_code},
							   pluck="name")
		self.assertTrue(roots, "expected ACT root group")
		self.assertTrue(self.created["warehouses"])

	def test_submit_is_idempotent(self):
		p = self._payload()
		r1 = activity_setup_api.submit_setup(p)
		r2 = activity_setup_api.submit_setup(p)
		self.assertTrue(r1["ok"] and r2["ok"])
		self.created["activity"] = r2["results"]["activity"]["name"]
		self.created["branch_activities"] = [b["name"] for b in r2["results"]["branch_activities"]]
		# same record names on second run — no duplicates created
		self.assertEqual(r1["results"]["activity"]["name"], r2["results"]["activity"]["name"])
		self.assertEqual(
			[b["name"] for b in r1["results"]["branch_activities"]],
			[b["name"] for b in r2["results"]["branch_activities"]],
		)


class TestAccountingWorkspaceAPI(FrappeTestCase):
	def test_context_shape(self):
		frappe.set_user("Administrator")
		ctx = accounting_workspace_api.get_workspace_context()
		self.assertIn("company", ctx)
		self.assertIn("kpis", ctx)
		self.assertIn("je_queue", ctx)
		self.assertIn("data_quality", ctx)
		self.assertIn("is_accountant", ctx)
		self.assertIn("is_manager", ctx)
		if ctx.get("is_manager"):
			self.assertIn("approvals", ctx)
			self.assertIn("activity_activity", ctx)
			self.assertIn("branch_activity", ctx)
