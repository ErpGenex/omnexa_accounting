# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Inventory engine settings — read from Omnexa Stock Settings (omnexa_core).

All knobs are data, not code: per-server differences live in the Single
document, so the same source ships to every compatible server.

Caching is per-request (``frappe.local``) — settings edits take effect on
the next request with zero stale-cache risk.
"""

from __future__ import annotations

import frappe

_LOCAL_KEY = "_omnexa_inventory_settings"

DEFAULTS = {
	"valuation_method": "Weighted Average",
	"picking_policy": "Manual",
	"inventory_mode": "Perpetual",
	# Negative-stock enforcement lives in omnexa_core compliance_guard
	# (feature flag global_inventory_prevent_negative_stock) — single engine.
	"auto_reserve_sales_orders": 0,
	"post_gl_at_valuation_rate": 0,
	"enforce_batch_expiry_on_transactions": 0,
	"enforce_fefo_for_expiring_items": 0,
}


def get_inventory_settings() -> dict:
	"""Return effective settings merged over DEFAULTS (memoised per request)."""
	cached = getattr(frappe.local, _LOCAL_KEY, None)
	if cached is not None:
		return cached
	settings = dict(DEFAULTS)
	try:
		if frappe.db.exists("DocType", "Omnexa Stock Settings"):
			doc = frappe.get_single("Omnexa Stock Settings")
			for key in DEFAULTS:
				value = getattr(doc, key, None)
				if value not in (None, ""):
					settings[key] = value
	except Exception:
		# Settings must never break stock posting — fall back to defaults.
		frappe.log_error(frappe.get_traceback(), "inventory.get_inventory_settings")
	setattr(frappe.local, _LOCAL_KEY, settings)
	return settings


def clear_settings_cache() -> None:
	if hasattr(frappe.local, _LOCAL_KEY):
		delattr(frappe.local, _LOCAL_KEY)
