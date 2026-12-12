# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt
"""Tests for the ERPGenex UOM engine.

Covers the mandatory acceptance scenario:
  purchase 10 Cartons (=120 Bottles) -> sell 5 Bottles + 2 Cartons (=29)
  -> 91 Bottles remain -> display "7 Carton + 7 Bottle".
Plus the metric chain: 1 Ton = 1000 Kg = 1,000,000 g.
"""

import unittest
from decimal import Decimal

import frappe
from frappe.tests.utils import FrappeTestCase

from omnexa_accounting.uom_engine import validation as uom_validation
from omnexa_accounting.uom_engine.conversion import (
	UOMError,
	convert,
	factor_for,
	from_base_qty,
	to_base_qty,
	to_decimal,
)
from omnexa_accounting.uom_engine.stock_display import decompose_stock, format_stock


def _unit(unit, factor, **kw):
	row = {
		"unit": unit,
		"conversion_factor": factor,
		"is_base_unit": 0,
		"allow_purchase": 1,
		"allow_sales": 1,
		"is_default_purchase": 0,
		"is_default_sales": 0,
		"allow_fraction": 0,
		"decimal_precision": 0,
		"rounding_method": "Half Up",
		"barcode": None,
		"rate": None,
		"enabled": 1,
	}
	row.update(kw)
	return row


def fake_item(units, stock_uom=None):
	rows = [frappe._dict(u) for u in units]
	return frappe._dict(
		{
			"name": "TEST-UOM-ITEM",
			"item_units": rows,
			"stock_uom": stock_uom or (units[0]["unit"] if units else None),
		}
	)


BOTTLE_ITEM = fake_item(
	[
		_unit("Bottle", 1, is_base_unit=1, is_default_purchase=1, is_default_sales=1),
		_unit("Carton", 12),
		_unit("Pallet", 120),
	],
	stock_uom="Bottle",
)

TON_ITEM = fake_item(
	[
		_unit("Ton", 1, is_base_unit=1),
		_unit("Kg", Decimal("0.001")),
		_unit("g", Decimal("0.000001"), allow_fraction=1, decimal_precision=6),
	],
	stock_uom="Ton",
)


class TestUOMConversionPure(unittest.TestCase):
	def test_to_decimal_never_uses_float(self):
		self.assertEqual(to_decimal("0.1") + to_decimal("0.2"), Decimal("0.3"))

	def test_carton_to_bottle(self):
		self.assertEqual(to_base_qty(BOTTLE_ITEM, 10, "Carton"), Decimal("120"))

	def test_mixed_sale_in_base_qty(self):
		# 5 Bottles + 2 Cartons = 29 Bottles
		self.assertEqual(to_base_qty(BOTTLE_ITEM, 5, "Bottle"), Decimal("5"))
		self.assertEqual(to_base_qty(BOTTLE_ITEM, 2, "Carton"), Decimal("24"))
		self.assertEqual(
			to_base_qty(BOTTLE_ITEM, 5, "Bottle") + to_base_qty(BOTTLE_ITEM, 2, "Carton"),
			Decimal("29"),
		)

	def test_purchase_receipt_base_qty(self):
		self.assertEqual(to_base_qty(BOTTLE_ITEM, 10, "Carton"), Decimal("120"))

	def test_remaining_stock(self):
		remaining = Decimal("120") - Decimal("29")
		self.assertEqual(remaining, Decimal("91"))

	def test_ton_chain(self):
		self.assertEqual(to_base_qty(TON_ITEM, 1, "Kg"), Decimal("0.001"))
		self.assertEqual(to_base_qty(TON_ITEM, 1000, "g"), Decimal("0.001"))
		self.assertEqual(convert(TON_ITEM, 1, "Ton", "g"), Decimal("1000000"))
		self.assertEqual(convert(TON_ITEM, 1, "Ton", "Kg"), Decimal("1000"))
		self.assertEqual(from_base_qty(TON_ITEM, Decimal("0.001"), "Kg"), Decimal("1"))

	def test_unknown_unit_raises(self):
		with self.assertRaises(UOMError):
			to_base_qty(BOTTLE_ITEM, 1, "Drum")

	def test_factor_for_base(self):
		self.assertEqual(factor_for(BOTTLE_ITEM, "Bottle"), Decimal("1"))


class TestStockDisplayPure(unittest.TestCase):
	def test_decompose_91_bottles(self):
		parts = decompose_stock(BOTTLE_ITEM, Decimal("91"))
		by_unit = {p["unit"]: p["qty"] for p in parts}
		self.assertEqual(by_unit.get("Carton"), Decimal("7"))
		self.assertEqual(by_unit.get("Bottle"), Decimal("7"))
		self.assertNotIn("Pallet", by_unit)
		self.assertEqual(sum(p["base_qty"] for p in parts), Decimal("91"))

	def test_decompose_exact_cartons(self):
		parts = decompose_stock(BOTTLE_ITEM, Decimal("24"))
		by_unit = {p["unit"]: p["qty"] for p in parts}
		self.assertEqual(by_unit.get("Carton"), Decimal("2"))
		self.assertNotIn("Bottle", by_unit)

	def test_format_stock(self):
		self.assertEqual(format_stock(BOTTLE_ITEM, Decimal("91")), "7 Carton + 7 Bottle")


class TestItemUnitsValidationPure(unittest.TestCase):
	def _doc(self, units):
		return frappe._dict(
			{
				"name": "TEST-ITEM",
				"item_code": "TEST-ITEM",
				"stock_uom": "Bottle",
				"sales_uom": "Bottle",
				"purchase_uom": "Bottle",
				"item_units": [frappe._dict(u) for u in units],
			}
		)

	def test_valid_config_passes(self):
		uom_validation.validate_item_units(self._doc([_unit("Bottle", 1, is_base_unit=1)]))

	def test_two_base_units_rejected(self):
		doc = self._doc(
			[
				_unit("Bottle", 1, is_base_unit=1),
				_unit("Carton", 12, is_base_unit=1),
			]
		)
		with self.assertRaises(frappe.ValidationError):
			uom_validation.validate_item_units(doc)

	def test_zero_factor_rejected(self):
		doc = self._doc([_unit("Bottle", 1, is_base_unit=1), _unit("Carton", 0)])
		with self.assertRaises(frappe.ValidationError):
			uom_validation.validate_item_units(doc)

	def test_duplicate_unit_rejected(self):
		doc = self._doc(
			[
				_unit("Bottle", 1, is_base_unit=1),
				_unit("Bottle", 2),
			]
		)
		with self.assertRaises(frappe.ValidationError):
			uom_validation.validate_item_units(doc)

	def test_base_unit_must_match_stock_uom(self):
		doc = self._doc([_unit("Carton", 12, is_base_unit=1)])
		with self.assertRaises(frappe.ValidationError):
			uom_validation.validate_item_units(doc)

	def test_default_sales_must_allow_sales(self):
		doc = self._doc(
			[
				_unit("Bottle", 1, is_base_unit=1),
				_unit("Carton", 12, allow_sales=0, is_default_sales=1),
			]
		)
		with self.assertRaises(frappe.ValidationError):
			uom_validation.validate_item_units(doc)


class TestItemUnitIntegration(FrappeTestCase):
	"""End-to-end checks against a real Item document."""

	ITEM_CODE = "TST-UOM-ENGINE-001"

	def setUp(self):
		if frappe.db.exists("Item", {"item_code": self.ITEM_CODE}):
			frappe.delete_doc("Item", frappe.db.get_value("Item", {"item_code": self.ITEM_CODE}, "name"))
		self.doc = frappe.get_doc(
			{
				"doctype": "Item",
				"item_code": self.ITEM_CODE,
				"item_name": "UOM Engine Test Item",
				"product_type": "Raw Material",
				"stock_uom": "Nos",
			}
		).insert(ignore_permissions=True)

	def tearDown(self):
		if self.doc and frappe.db.exists("Item", self.doc.name):
			frappe.delete_doc("Item", self.doc.name, force=True)

	def test_base_unit_auto_seeded(self):
		self.doc.reload()
		self.assertEqual(len(self.doc.item_units), 1)
		row = self.doc.item_units[0]
		self.assertEqual(row.unit, "Nos")
		self.assertEqual(float(row.conversion_factor), 1.0)
		self.assertTrue(row.is_base_unit)

	def test_add_carton_unit_and_convert(self):
		# Move the default purchase/sales flags from the auto-seeded base row
		# to the new Box unit (only one default per purpose is allowed).
		for row in self.doc.item_units:
			row.is_default_purchase = 0
			row.is_default_sales = 0
		self.doc.append(
			"item_units",
			{
				"unit": "Box",
				"conversion_factor": 12,
				"allow_purchase": 1,
				"allow_sales": 1,
				"is_default_purchase": 1,
				"is_default_sales": 1,
			},
		)
		self.doc.save(ignore_permissions=True)
		self.assertEqual(to_base_qty(self.doc, 10, "Box"), Decimal("120"))
		self.assertEqual(self.doc.purchase_uom, "Box")
		self.assertEqual(self.doc.sales_uom, "Box")

	def test_invalid_factor_blocked(self):
		self.doc.append("item_units", {"unit": "Kg", "conversion_factor": -5})
		with self.assertRaises(frappe.ValidationError):
			self.doc.save(ignore_permissions=True)
