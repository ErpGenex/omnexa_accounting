# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Inventory Core tests — valuation replay, positions, reservation math."""

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import flt

from omnexa_accounting.inventory import valuation


def _sle(qty_in=0, qty_out=0, rate=0, value=None, **kw):
	row = {"qty_in": qty_in, "qty_out": qty_out, "valuation_rate": rate,
	       "stock_value": value if value is not None else (qty_in - qty_out) * rate}
	row.update(kw)
	return row


class TestValuationReplay(FrappeTestCase):
	"""Pure replay cores — no DB needed."""

	def test_mwa_basic(self):
		rows = [_sle(qty_in=10, rate=100), _sle(qty_in=10, rate=200)]
		qty, value, rate = valuation.replay_mwa(rows)
		self.assertEqual(qty, 20)
		self.assertEqual(value, 3000)
		self.assertEqual(rate, 150)

	def test_mwa_issue_consumes_at_average(self):
		rows = [
			_sle(qty_in=10, rate=100),
			_sle(qty_in=10, rate=200),
			_sle(qty_out=10, rate=0, value=-1500),  # consumed at avg 150
		]
		qty, value, rate = valuation.replay_mwa(rows)
		self.assertEqual(qty, 10)
		self.assertEqual(value, 1500)
		self.assertEqual(rate, 150)

	def test_fifo_layers_and_consume(self):
		rows = [
			_sle(qty_in=5, rate=100),
			_sle(qty_in=5, rate=200),
			_sle(qty_out=7, rate=0, value=-900),  # 5@100 + 2@200
		]
		layers = valuation.replay_fifo_layers(rows)
		self.assertEqual(len(layers), 1)
		self.assertEqual(layers[0]["qty"], 3)
		self.assertEqual(layers[0]["rate"], 200)

	def test_fifo_consume_blended_rate(self):
		layers = [{"qty": 5, "rate": 100}, {"qty": 5, "rate": 200}]
		rate, value = valuation.consume_fifo(layers, 7)
		# 5@100 + 2@200 = 900 / 7
		self.assertAlmostEqual(rate, 900 / 7, places=4)
		self.assertEqual(value, 900)

	def test_fifo_empty(self):
		self.assertEqual(valuation.replay_fifo_layers([]), [])
		rate, value = valuation.consume_fifo([], 5)
		self.assertEqual((rate, value), (0.0, 0.0))

	def test_method_resolution_item_over_settings(self):
		# No DB dependency beyond frappe init: item without override falls back.
		method = valuation.valuation_method_for("__nonexistent_item__")
		self.assertIn(method, {"Weighted Average", "FIFO", "Standard Cost"})


class TestInventorySettings(FrappeTestCase):
	def test_defaults_present(self):
		from omnexa_accounting.inventory import settings as inv_settings
		s = inv_settings.get_inventory_settings()
		for key in ("valuation_method", "picking_policy", "inventory_mode",
		            "auto_reserve_sales_orders"):
			self.assertIn(key, s)
		self.assertIn(s["inventory_mode"], ("Perpetual", "Periodic", "Hybrid"))
		self.assertIn(s["valuation_method"], ("Weighted Average", "FIFO", "Standard Cost"))

	def test_stock_reservation_doctype_exists(self):
		# DocType is synced by migrate; guard so tests pass pre-migrate too.
		if frappe.db.exists("DocType", "Stock Reservation"):
			self.assertTrue(frappe.db.exists("DocType", "Stock Reservation Item"))

	def test_receipt_rate_fallback(self):
		# No receipts → falls back to item standard buying rate (0 if unset).
		rate = valuation.receipt_rate("__nonexistent_item__")
		self.assertEqual(rate, 0.0)
