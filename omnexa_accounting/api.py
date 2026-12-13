from __future__ import annotations

import json

import frappe


@frappe.whitelist()
def preview_co_allocation(lines: str | None = None) -> dict:
	"""Wave F — CO cost center allocation preview (no JE)."""
	from omnexa_accounting.co_parity import preview_co_allocation as _preview

	raw = json.loads(lines) if isinstance(lines, str) else (lines or [])
	if not isinstance(raw, list):
		frappe.throw("lines must be a JSON array")
	return _preview(raw)


@frappe.whitelist()
def get_exchange_rate(
	company: str,
	from_currency: str,
	to_currency: str | None = None,
	exchange_date: str | None = None,
) -> dict:
	"""Latest Currency Exchange Rate for invoice currency auto-fill."""
	from frappe.utils import today

	from omnexa_accounting.utils.currency import get_exchange_rate as _rate

	if not to_currency:
		to_currency = frappe.db.get_value("Company", company, "default_currency")
	rate = _rate(company, from_currency, to_currency, exchange_date or today())
	return {"exchange_rate": rate, "to_currency": to_currency}


@frappe.whitelist()
def preview_sector_kpi(scenario: str | None = None, params: str | None = None) -> dict:
	"""SAP Wave C — sector KPI preview (omnexa_core bridge)."""
	from omnexa_core.omnexa_core.vertical_api import preview_sector_kpi as _core_preview

	return _core_preview("accounting", scenario=scenario, params=params)


@frappe.whitelist()
def get_item_price(
	item: str,
	price_list: str | None = None,
	uom: str | None = None,
	qty: float = 0,
	customer: str | None = None,
	supplier: str | None = None,
	for_: str = "selling",
) -> dict:
	"""Resolve sell/buy rate: Item Price (price list) then Pricing Rule.

	Returns {price_rate, source, price_list, rule} or {price_rate: 0} when
	nothing applies. Server-side mirror used by invoice validation.
	"""
	from frappe.utils import flt, getdate, today

	if not item:
		return {"price_rate": 0}

	today_d = getdate(today())
	base_rate = 0.0
	source = ""

	if price_list:
		rows = frappe.get_all(
			"Item Price",
			filters={"item": item, "price_list": price_list, "disabled": 0},
			fields=["name", "uom", "price_rate", "min_qty", "valid_from", "valid_upto"],
			order_by="modified desc",
		)
		for r in rows:
			if uom and r.uom and r.uom != uom:
				continue
			if flt(r.min_qty) and flt(qty) < flt(r.min_qty):
				continue
			if r.valid_from and getdate(r.valid_from) > today_d:
				continue
			if r.valid_upto and getdate(r.valid_upto) < today_d:
				continue
			base_rate = flt(r.price_rate)
			source = "Item Price"
			break

	if not base_rate:
		field = "standard_selling_rate" if for_ == "selling" else "standard_buying_rate"
		base_rate = flt(frappe.db.get_value("Item", item, field))
		source = "Item Standard Rate" if base_rate else ""

	if not base_rate:
		return {"price_rate": 0}

	# Pricing Rules — highest priority first, first applicable wins
	item_group = frappe.db.get_value("Item", item, "item_group")
	rules = frappe.get_all(
		"Pricing Rule",
		filters={"disabled": 0},
		fields=["name", "title", "apply_on", "item", "item_group", "rate_or_discount",
				"discount_percentage", "rate", "priority", "customer", "supplier",
				"valid_from", "valid_upto"],
		order_by="priority desc, modified desc",
	)
	party = customer if for_ == "selling" else supplier
	for r in rules:
		if r.valid_from and getdate(r.valid_from) > today_d:
			continue
		if r.valid_upto and getdate(r.valid_upto) < today_d:
			continue
		if r.apply_on == "Item" and r.item != item:
			continue
		if r.apply_on == "Item Group" and (not item_group or r.item_group != item_group):
			continue
		# party scoping: selling rules may target a customer, buying rules a supplier
		if for_ == "selling" and r.supplier:
			continue
		if for_ == "buying" and r.customer:
			continue
		if r.customer and customer and r.customer != customer:
			continue
		if r.supplier and supplier and r.supplier != supplier:
			continue
		if (r.customer or r.supplier) and not party:
			continue
		if r.rate_or_discount == "Rate":
			return {"price_rate": flt(r.rate), "source": "Pricing Rule", "rule": r.name}
		return {
			"price_rate": round(base_rate * (1 - flt(r.discount_percentage) / 100), 6),
			"source": "Pricing Rule",
			"rule": r.name,
		}

	return {"price_rate": base_rate, "source": source or "Item Standard Rate"}
