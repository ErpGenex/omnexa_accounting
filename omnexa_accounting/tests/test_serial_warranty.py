# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Serial Number & Warranty — unit tests (DB-free where possible)."""

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import getdate

from omnexa_accounting.utils import serial_warranty as sw


class TestParseSerials(FrappeTestCase):
	def test_comma_newline_semicolon_tab(self):
		text = "SN-1, SN-2\nSN-3;SN-4\tSN-5"
		self.assertEqual(sw.parse_serials(text), ["SN-1", "SN-2", "SN-3", "SN-4", "SN-5"])

	def test_dedup_and_trim(self):
		self.assertEqual(sw.parse_serials(" A , A ,B "), ["A", "B"])

	def test_empty(self):
		self.assertEqual(sw.parse_serials(""), [])
		self.assertEqual(sw.parse_serials(None), [])


class TestWarrantyWindow(FrappeTestCase):
	def _meta(self, **kw):
		base = {
			"warranty_enabled": 1,
			"warranty_period": 1,
			"warranty_period_unit": "Years",
			"warranty_start_event": "Sales Invoice",
		}
		base.update(kw)
		return base

	def test_disabled(self):
		start, end, status = sw.compute_warranty_window(self._meta(warranty_enabled=0), "2026-01-01")
		self.assertIsNone(start)

	def test_one_year_from_invoice(self):
		start, end, status = sw.compute_warranty_window(self._meta(), "2026-01-15")
		self.assertEqual(getdate(start), getdate("2026-01-15"))
		self.assertEqual(getdate(end), getdate("2027-01-15"))
		self.assertEqual(status, "Active")

	def test_months_and_leap(self):
		start, end, _ = sw.compute_warranty_window(
			self._meta(warranty_period=6, warranty_period_unit="Months"), "2024-02-29"
		)
		self.assertEqual(getdate(end), getdate("2024-08-29"))

	def test_manual_event_not_activated(self):
		_, _, status = sw.compute_warranty_window(
			self._meta(warranty_start_event="Manual"), "2026-01-01"
		)
		self.assertEqual(status, "Not Activated")

	def test_zero_period_not_activated(self):
		_, end, status = sw.compute_warranty_window(self._meta(warranty_period=0), "2026-01-01")
		self.assertIsNone(end)
		self.assertEqual(status, "Not Activated")


class TestFieldGuards(FrappeTestCase):
	def test_item_meta_safe(self):
		meta = sw._item_meta("__nonexistent_item__")
		self.assertEqual(meta, {})

	def test_has_field(self):
		self.assertTrue(sw._has_field("Item", "has_serial_no"))
		self.assertFalse(sw._has_field("Item", "no_such_field_xyz"))


class TestSerialLifecycleIntegration(FrappeTestCase):
	"""End-to-end inside the test transaction (rolled back automatically).

	Skipped unless a usable company/warehouse/customer already exist —
	creates its own uniquely-named item + serials + invoice, never touches
	production rows.
	"""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		# Align test masters with the user's permitted org scope — the desk
		# activity selection narrows scope even for Administrator.
		cls.activity = None
		cls.warehouse = None
		cls.company = None
		ctx_company = None
		try:
			from omnexa_core.omnexa_core.session_context import get_view_context
			_vc = get_view_context()
			cls.activity = (_vc.get("selected_activity") or "").strip() or None
			ctx_company = _vc.get("company")
		except Exception:
			pass
		if cls.activity:
			# Branch scope limits this session to the context branch/company —
			# the warehouse must live in the context company.
			filters = {"activity": cls.activity, "is_group": 0}
			if ctx_company:
				filters["company"] = ctx_company
			cls.warehouse = (frappe.get_all(
				"Warehouse", filters=filters,
				pluck="name", limit=1) or [None])[0]
			if cls.warehouse:
				cls.company = frappe.db.get_value("Warehouse", cls.warehouse, "company")
		if not cls.warehouse:
			companies = frappe.get_all("Company", pluck="name", limit=5)
			for c in companies:
				try:
					from omnexa_accounting.inventory.positions import default_warehouse
					cls.warehouse = default_warehouse(c)
				except Exception:
					cls.warehouse = None
				if cls.warehouse:
					cls.company = c
					break
		if cls.warehouse:
			cls.company = cls.company or frappe.db.get_value("Warehouse", cls.warehouse, "company")
			cls.activity = cls.activity or frappe.db.get_value("Warehouse", cls.warehouse, "activity")
			cls.branch = frappe.db.get_value("Warehouse", cls.warehouse, "branch")
		cls.customer = (frappe.get_all("Customer", filters={"status": "Active"},
		               pluck="name", limit=1) or [None])[0]
		cls.uom = (frappe.get_all("UOM", pluck="name", limit=1) or [None])[0]
		# GL accounts tagged to the same activity — stock JE validation
		# requires account.activity == document activity.
		cls.inv_account = cls.exp_account = None
		if cls.company and cls.activity:
			cls.inv_account = (frappe.get_all(
				"Chart of Account",
				filters={"company": cls.company, "activity": cls.activity,
				         "account_type": "Asset", "is_group": 0},
				pluck="name", limit=1) or [None])[0]
			cls.exp_account = (frappe.get_all(
				"Chart of Account",
				filters={"company": cls.company, "activity": cls.activity,
				         "account_type": "Expense", "is_group": 0},
				pluck="name", limit=1) or [None])[0]
		cls._skip = not (cls.company and cls.warehouse and cls.customer and cls.uom)

	def setUp(self):
		if self._skip:
			self.skipTest("No company/warehouse/customer available")
		# Point stock GL resolution at activity-matched accounts for the
		# duration of this test (rolled back with the transaction).
		if self.inv_account:
			frappe.db.set_value("Company", self.company,
			                    {"default_inventory_gl": self.inv_account,
			                     "default_cogs_gl": self.exp_account or self.inv_account,
			                     "default_opex_gl": self.exp_account or self.inv_account})
			frappe.db.set_value("Warehouse", self.warehouse,
			                    {"stock_adjustment_gl_account": self.exp_account or self.inv_account,
			                     "inventory_gl_account": self.inv_account})
		self.item_code = "SW-TEST-" + frappe.generate_hash(length=6).upper()
		self.serials = ["SN-T-" + frappe.generate_hash(length=5).upper() for _ in range(2)]

	def _make_item(self, has_serial=True, warranty=True):
		it = frappe.new_doc("Item")
		it.item_code = self.item_code
		it.item_name = "SW Test Item"
		it.product_type = "Traditional Product"
		it.stock_uom = self.uom
		it.is_stock_item = 1
		it.is_sales_item = 1
		it.company = self.company
		if self.branch and it.meta.has_field("branch"):
			it.branch = self.branch
		if self.inv_account and it.meta.has_field("inventory_control_account"):
			it.inventory_control_account = self.inv_account
		it.has_serial_no = 1 if has_serial else 0
		it.warranty_enabled = 1 if warranty else 0
		it.warranty_period = 1
		it.warranty_period_unit = "Years"
		it.warranty_start_event = "Sales Invoice"
		it.warranty_policy = "Test warranty policy"
		it.insert(ignore_permissions=True)
		return it.name

	def _receive_stock(self, item, qty=2):
		se = frappe.new_doc("Stock Entry")
		se.company = self.company
		se.activity = self.activity
		if self.branch:
			se.branch = self.branch
		se.purpose = "Material Receipt"
		se.posting_date = frappe.utils.nowdate()
		se.to_warehouse = self.warehouse
		se.append("items", {
			"item": item, "item_code": item, "t_warehouse": self.warehouse,
			"qty": qty, "rate": 10,
			"serial_no": ",".join(self.serials[:qty]),
		})
		se.insert(ignore_permissions=True)
		se.submit()
		return se.name

	def _make_invoice(self, item, qty=2):
		si = frappe.new_doc("Sales Invoice")
		si.company = self.company
		si.activity = self.activity
		if self.branch:
			si.branch = self.branch
		si.customer = self.customer
		si.posting_date = frappe.utils.nowdate()
		si.set_warehouse = self.warehouse
		si.update_stock = 1
		si.append("items", {
			"item": item, "qty": qty, "rate": 100,
			"serial_no": ",".join(self.serials[:qty]),
		})
		return si

	def test_receipt_creates_serials_active(self):
		item = self._make_item()
		self._receive_stock(item)
		for s in self.serials:
			rec = frappe.db.get_value(
				"Serial Number", {"serial_no": s, "item": item},
				["status", "warehouse"], as_dict=True,
			)
			self.assertIsNotNone(rec)
			self.assertEqual(rec.status, "Active")
			self.assertEqual(rec.warehouse, self.warehouse)

	def test_invoice_submit_marks_delivered_with_warranty(self):
		item = self._make_item()
		self._receive_stock(item)
		si = self._make_invoice(item)
		si.insert()
		si.submit()
		for s in self.serials:
			rec = frappe.db.get_value(
				"Serial Number", {"serial_no": s, "item": item},
				["status", "sales_invoice", "customer", "warranty_status",
				 "warranty_start_date", "warranty_end_date"], as_dict=True,
			)
			self.assertEqual(rec.status, "Delivered")
			self.assertEqual(rec.sales_invoice, si.name)
			self.assertEqual(rec.customer, self.customer)
			self.assertEqual(rec.warranty_status, "Active")
			self.assertTrue(rec.warranty_start_date)
			self.assertTrue(rec.warranty_end_date)

	def test_cancel_releases_serials(self):
		item = self._make_item()
		self._receive_stock(item)
		si = self._make_invoice(item)
		si.insert()
		si.submit()
		si.cancel()
		for s in self.serials:
			rec = frappe.db.get_value(
				"Serial Number", {"serial_no": s, "item": item},
				["status", "sales_invoice"], as_dict=True,
			)
			self.assertEqual(rec.status, "Active")
			self.assertIsNone(rec.sales_invoice)

	def test_submit_blocked_on_serial_count_mismatch(self):
		item = self._make_item()
		self._receive_stock(item)
		si = self._make_invoice(item, qty=2)
		si.items[0].serial_no = self.serials[0]  # only 1 of 2
		si.insert()
		with self.assertRaises(frappe.ValidationError):
			si.submit()

	def test_submit_blocked_on_unregistered_serial(self):
		item = self._make_item()
		si = self._make_invoice(item)
		si.items[0].serial_no = "GHOST-" + frappe.generate_hash(length=5)
		si.insert()
		with self.assertRaises(frappe.ValidationError):
			si.submit()

	def test_duplicate_serial_across_rows_blocked(self):
		item = self._make_item()
		self._receive_stock(item)
		si = self._make_invoice(item)
		row2 = {
			"item": item, "qty": 1, "rate": 100,
			"serial_no": self.serials[0],
		}
		# row1 already uses both serials; row2 reuses serials[0]
		si.append("items", row2)
		si.insert()
		with self.assertRaises(frappe.ValidationError):
			si.submit()

	def test_return_marks_returned(self):
		item = self._make_item()
		self._receive_stock(item)
		si = self._make_invoice(item)
		si.insert()
		si.submit()
		ret = frappe.new_doc("Sales Invoice")
		ret.company = self.company
		ret.activity = self.activity
		if self.branch:
			ret.branch = self.branch
		ret.customer = self.customer
		ret.is_return = 1
		ret.return_against = si.name
		ret.posting_date = frappe.utils.nowdate()
		for s in self.serials:
			pass
		ret.append("items", {
			"item": item, "qty": 2, "rate": 100,
			"serial_no": ",".join(self.serials),
		})
		ret.insert()
		ret.submit()
		for s in self.serials:
			rec = frappe.db.get_value(
				"Serial Number", {"serial_no": s, "item": item},
				["status", "return_invoice"], as_dict=True,
			)
			self.assertEqual(rec.status, "Returned")
			self.assertEqual(rec.return_invoice, ret.name)
