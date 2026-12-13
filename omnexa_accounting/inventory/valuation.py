# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""IAS 2 valuation engine — FIFO / Weighted Average / Standard Cost.

Pure replay over Stock Ledger Entry rows: no valuation tables, no parallel
balances. The ledger is the single source; this module is the single
interpreting engine. LIFO is intentionally unsupported (IAS 2).

Per-item override: ``Item.valuation_method`` wins over the
``Omnexa Stock Settings.valuation_method`` default.
"""

from __future__ import annotations

import frappe
from frappe.utils import flt

from omnexa_accounting.inventory import positions, settings as inv_settings

METHOD_WA = "Weighted Average"
METHOD_FIFO = "FIFO"
METHOD_STANDARD = "Standard Cost"
_VALID_METHODS = {METHOD_WA, METHOD_FIFO, METHOD_STANDARD}


def _norm_method(method: str | None) -> str:
	method = (method or "").strip()
	return method if method in _VALID_METHODS else METHOD_WA


def valuation_method_for(item: str, company: str | None = None) -> str:
	"""Resolve effective method: item override → site default → Weighted Average."""
	item_method = None
	if item and frappe.db.exists("Item", item):
		item_method = frappe.db.get_value("Item", item, "valuation_method")
	if item_method:
		return _norm_method(item_method)
	return _norm_method(inv_settings.get_inventory_settings().get("valuation_method"))


# ---------------------------------------------------------------------------
# Pure replay cores (unit-testable, no DB)
# ---------------------------------------------------------------------------

def replay_mwa(rows: list[dict]) -> tuple[float, float, float]:
	"""(qty, value, rate) — moving weighted average over SLE rows.

	Receipts establish value at their rate; issues consume at the running
	average (recomputed after each receipt).
	"""
	qty = value = 0.0
	for r in rows:
		qin, qout = flt(r.get("qty_in")), flt(r.get("qty_out"))
		if qin:
			rate = flt(r.get("valuation_rate"))
			if rate <= 0 and qin:
				rate = flt(r.get("stock_value")) / qin
			value += qin * rate
			qty += qin
		if qout:
			avg = value / qty if qty > 0 else flt(r.get("valuation_rate"))
			consumed = qout * avg
			value -= consumed
			qty -= qout
	return flt(qty), flt(value), flt(value / qty) if qty > 0 else 0.0


def replay_fifo_layers(rows: list[dict]) -> list[dict]:
	"""Remaining FIFO layers [{qty, rate}] after replaying rows in order."""
	layers: list[dict] = []
	for r in rows:
		qin, qout = flt(r.get("qty_in")), flt(r.get("qty_out"))
		if qin:
			rate = flt(r.get("valuation_rate"))
			if rate <= 0:
				rate = flt(r.get("stock_value")) / qin if qin else 0.0
			layers.append({"qty": qin, "rate": rate})
		if qout:
			remaining = qout
			while remaining > 0 and layers:
				take = min(layers[0]["qty"], remaining)
				layers[0]["qty"] = flt(layers[0]["qty"] - take)
				remaining = flt(remaining - take)
				if layers[0]["qty"] <= 0:
					layers.pop(0)
	return [{"qty": l["qty"], "rate": l["rate"]} for l in layers if l["qty"] > 0]


def consume_fifo(layers: list[dict], qty: float) -> tuple[float, float]:
	"""Consume `qty` from FIFO layers (copy) → (rate, value).

	Returns blended rate across consumed layers. Layers are not mutated —
	pass the output of replay_fifo_layers.
"""
	remaining = flt(qty)
	value = 0.0
	for layer in layers:
		if remaining <= 0:
			break
		take = min(layer["qty"], remaining)
		value += take * flt(layer["rate"])
		remaining = flt(remaining - take)
	consumed = flt(qty) - remaining
	rate = value / consumed if consumed > 0 else 0.0
	return flt(rate), flt(value)


# ---------------------------------------------------------------------------
# DB wrappers
# ---------------------------------------------------------------------------

def periodic_unit_rate(item: str, company: str | None = None) -> float:
	"""Unit rate used to VALUE stock in Periodic inventory mode.

	Periodic ledgers store quantities only (valuation_rate = 0), so value is
	derived at read time: item standard buying rate → last positively-valued
	SLE rate (covers mixed perpetual history) → 0.
	"""
	std = flt(frappe.db.get_value("Item", item, "standard_buying_rate") or 0)
	if std > 0:
		return std
	row = frappe.db.sql(
		"""SELECT valuation_rate, stock_value, qty_in FROM `tabStock Ledger Entry`
		   WHERE item = %s AND is_cancelled = 0 AND stock_value > 0
		   ORDER BY posting_date DESC, creation DESC, name DESC LIMIT 1""",
		(item,),
		as_dict=True,
	)
	if row:
		r = row[0]
		rate = flt(r.valuation_rate)
		if rate <= 0 and flt(r.qty_in):
			rate = flt(r.stock_value) / flt(r.qty_in)
		if rate > 0:
			return rate
	return 0.0


def is_periodic_mode(company: str | None = None) -> bool:
	return inv_settings.get_inventory_settings().get("inventory_mode") == "Periodic"


def stock_position(item: str, warehouse: str | None = None, company: str | None = None,
                   posting_date: str | None = None) -> dict:
	"""{qty, value, rate, method} for item (optionally per warehouse)."""
	method = valuation_method_for(item, company)
	rows = positions.sle_rows(item, warehouse=warehouse, company=company, posting_date=posting_date)
	if is_periodic_mode(company):
		# Periodic: quantities are authoritative; value = qty × unit rate.
		qty = flt(sum(flt(r.get("qty_in")) - flt(r.get("qty_out")) for r in rows))
		rate = periodic_unit_rate(item, company)
		return {"qty": qty, "value": flt(qty * rate), "rate": rate,
				"method": method, "mode": "Periodic"}
	if method == METHOD_FIFO:
		layers = replay_fifo_layers(rows)
		qty = flt(sum(l["qty"] for l in layers))
		value = flt(sum(l["qty"] * l["rate"] for l in layers))
		rate = flt(value / qty) if qty > 0 else 0.0
	elif method == METHOD_STANDARD:
		qty = flt(sum(flt(r.get("qty_in")) - flt(r.get("qty_out")) for r in rows))
		rate = flt(frappe.db.get_value("Item", item, "standard_buying_rate") or 0)
		value = flt(qty * rate)
	else:
		qty, value, rate = replay_mwa(rows)
	return {"qty": qty, "value": value, "rate": rate, "method": method}


def receipt_rate(item: str, company: str | None = None) -> float:
	"""Rate for inbound adjustments (reconciliation surplus, opening stock).

	Last receipt valuation rate → item standard buying rate → 0.
	"""
	row = frappe.db.sql(
		"""SELECT valuation_rate, stock_value, qty_in FROM `tabStock Ledger Entry`
		   WHERE item = %s AND is_cancelled = 0 AND qty_in > 0
		   ORDER BY posting_date DESC, creation DESC, name DESC LIMIT 1""",
		(item,),
		as_dict=True,
	)
	if row:
		r = row[0]
		rate = flt(r.valuation_rate)
		if rate <= 0 and flt(r.qty_in):
			rate = flt(r.stock_value) / flt(r.qty_in)
		if rate > 0:
			return rate
	return flt(frappe.db.get_value("Item", item, "standard_buying_rate") or 0)


def issue_rate(item: str, warehouse: str | None, company: str | None,
               qty: float, posting_date: str | None = None) -> float:
	"""Valuation rate to book an outbound movement of `qty`.

	Returns 0.0 when undeterminable — callers fall back to the transaction
	rate so posting never blocks on missing valuation data.
	"""
	method = valuation_method_for(item, company)
	if method == METHOD_STANDARD:
		return flt(frappe.db.get_value("Item", item, "standard_buying_rate") or 0)
	rows = positions.sle_rows(item, warehouse=warehouse, company=company, posting_date=posting_date)
	if method == METHOD_FIFO:
		layers = replay_fifo_layers(rows)
		rate, _value = consume_fifo(layers, flt(qty))
		return rate
	_qty, _value, rate = replay_mwa(rows)
	if rate <= 0:
		# No valuation history — fall back to last receipt rate, then 0.
		for r in reversed(rows):
			if flt(r.get("qty_in")) > 0:
				rate = flt(r.get("valuation_rate")) or (
					flt(r.get("stock_value")) / flt(r.get("qty_in")) if flt(r.get("qty_in")) else 0.0
				)
				break
	return rate
