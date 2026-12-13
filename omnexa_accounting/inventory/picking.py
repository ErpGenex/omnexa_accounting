# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Outbound picking suggestions — FIFO / FEFO / Batch / Serial.

Consumes only SLE-derived positions plus Batch/Serial masters. Suggestions
are advisory: the actual stock movement still flows through Stock Entry,
keeping a single posting path.
"""

from __future__ import annotations

import frappe
from frappe.utils import flt, getdate, nowdate

from omnexa_accounting.inventory import positions, settings as inv_settings

POLICY_MANUAL = "Manual"


def _batch_rows(item: str, warehouse: str, company: str | None) -> list[dict]:
	"""Positive batch balances with expiry + oldest receipt date."""
	balances = positions.qty_by_batch(item, warehouse, company)
	if not balances:
		return []
	batches = {b: frappe.db.get_value("Batch", b, ["expiry_date", "manufacturing_date"], as_dict=True)
	           for b in balances}
	# oldest inbound SLE per batch for FIFO tie-break
	oldest = dict(
		frappe.db.sql(
			"""SELECT batch_no, MIN(posting_date) FROM `tabStock Ledger Entry`
			   WHERE item = %s AND warehouse = %s AND is_cancelled = 0
			     AND batch_no IS NOT NULL AND batch_no != '' AND qty_in > 0
			   GROUP BY batch_no""",
			(item, warehouse),
		)
	)
	rows = []
	for batch, qty in balances.items():
		meta = batches.get(batch) or {}
		rows.append({
			"batch_no": batch,
			"qty": qty,
			"expiry_date": meta.get("expiry_date"),
			"oldest_receipt": oldest.get(batch),
		})
	return rows


def _order_key(row: dict, policy: str):
	expiry = row.get("expiry_date")
	if policy == "FEFO":
		# earliest expiry first; missing expiry last; tie → oldest receipt
		return (expiry is None, getdate(expiry) if expiry else getdate("2999-12-31"),
		        row.get("oldest_receipt") or "", row["batch_no"])
	# FIFO / Batch: oldest receipt first
	return (row.get("oldest_receipt") or "9999-12-31", row["batch_no"])


def suggest_picking(item: str, warehouse: str, qty: float,
                    policy: str | None = None, company: str | None = None) -> dict:
	"""Return {"suggestions": [...], "warnings": [...]} for an outbound qty.

	Each suggestion: {batch_no|serial_no, qty, expiry_date?}.
	"""
	policy = policy or inv_settings.get_inventory_settings().get("picking_policy") or POLICY_MANUAL
	settings = inv_settings.get_inventory_settings()
	remaining = flt(qty)
	suggestions: list[dict] = []
	warnings: list[str] = []

	if policy == POLICY_MANUAL or remaining <= 0:
		return {"suggestions": suggestions, "warnings": warnings}

	if policy == "Serial" or frappe.db.get_value("Item", item, "has_serial_no"):
		# Serial-tracked items: one suggestion per serial.
		serials = positions.qty_by_serial(item, warehouse, company)
		for serial, sqty in sorted(serials.items()):
			if remaining <= 0:
				break
			if sqty <= 0:
				continue
			take = min(sqty, remaining)
			suggestions.append({"serial_no": serial, "qty": take})
			remaining = flt(remaining - take)
		if remaining > 0:
			warnings.append(f"Serial picking covers {flt(qty) - remaining} of {qty} — shortfall {remaining}.")
		return {"suggestions": suggestions, "warnings": warnings}

	rows = _batch_rows(item, warehouse, company)
	rows.sort(key=lambda r: _order_key(r, policy))
	today = getdate(nowdate())
	enforce_expiry = settings.get("enforce_batch_expiry_on_transactions")

	for row in rows:
		if remaining <= 0:
			break
		expiry = row.get("expiry_date")
		if enforce_expiry and expiry and getdate(expiry) < today:
			warnings.append(f"Batch {row['batch_no']} is expired ({expiry}) — skipped.")
			continue
		take = min(row["qty"], remaining)
		suggestions.append({
			"batch_no": row["batch_no"],
			"qty": take,
			"expiry_date": expiry,
		})
		remaining = flt(remaining - take)

	if remaining > 0:
		warnings.append(f"Picking covers {flt(qty) - remaining} of {qty} — shortfall {remaining}.")
	return {"suggestions": suggestions, "warnings": warnings}
