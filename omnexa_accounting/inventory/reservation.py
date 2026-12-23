# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Stock Reservation service — commit stock against orders without moving it.

A reservation is a non-submittable document with a lifecycle managed here:
Active → Partially Consumed → Consumed | Released | Cancelled.
Reserved qty reduces ``available_qty`` but never touches the SLE.
"""

from __future__ import annotations

import frappe
from frappe.utils import flt, nowdate

ACTIVE_STATUSES = ("Active", "Partially Consumed")


def _refresh_status(doc) -> None:
	"""Recompute parent status from child consumed/released quantities."""
	any_open = False
	consumed_any = False
	for row in doc.get("items") or []:
		open_qty = flt(row.qty) - flt(row.consumed_qty) - flt(row.released_qty)
		if open_qty > 0:
			any_open = True
		if flt(row.consumed_qty) > 0:
			consumed_any = True
	if any_open:
		doc.status = "Partially Consumed" if consumed_any else "Active"
	else:
		doc.status = "Consumed" if consumed_any else "Released"


def reserve_stock(company: str, items: list[dict], customer: str | None = None,
                  sales_order: str | None = None, branch: str | None = None,
                  remarks: str | None = None) -> str:
	"""Create an Active Stock Reservation. Returns reservation name.

	``items``: [{"item": ..., "warehouse": ..., "qty": ...}]
	"""
	clean = [
		{"item": i["item"], "warehouse": i["warehouse"], "qty": flt(i["qty"])}
		for i in items
		if i.get("item") and i.get("warehouse") and flt(i.get("qty")) > 0
	]
	if not clean:
		frappe.throw("At least one item/warehouse/qty line is required.", title="Stock Reservation")
	doc = frappe.new_doc("Stock Reservation")
	doc.company = company
	doc.branch = branch
	doc.customer = customer
	doc.sales_order = sales_order
	doc.reserve_date = nowdate()
	doc.status = "Active"
	doc.remarks = remarks
	for i in clean:
		doc.append("items", i)
	doc.insert(ignore_permissions=True)
	return doc.name


def _get_active(name: str):
	doc = frappe.get_doc("Stock Reservation", name)
	if doc.status not in ACTIVE_STATUSES:
		frappe.throw(f"Reservation {name} is {doc.status} — no further changes allowed.",
			             title="Stock Reservation")
	return doc


def release_reservation(name: str, reason: str | None = None) -> None:
	"""Release all remaining reserved qty (order cancelled / no longer needed)."""
	doc = _get_active(name)
	for row in doc.get("items") or []:
		row.released_qty = flt(row.qty) - flt(row.consumed_qty)
	if reason:
		doc.remarks = ((doc.remarks or "") + f"\nReleased: {reason}").strip()
	_refresh_status(doc)
	doc.save(ignore_permissions=True)


def consume_reservation(name: str, item: str, warehouse: str, qty: float) -> float:
	"""Consume up to `qty` of a reserved line (e.g., on dispatch). Returns consumed."""
	doc = _get_active(name)
	remaining = flt(qty)
	for row in doc.get("items") or []:
		if row.item != item or row.warehouse != warehouse or remaining <= 0:
			continue
		open_qty = flt(row.qty) - flt(row.consumed_qty) - flt(row.released_qty)
		take = min(open_qty, remaining)
		if take <= 0:
			continue
		row.consumed_qty = flt(row.consumed_qty) + take
		remaining = flt(remaining - take)
	_refresh_status(doc)
	doc.save(ignore_permissions=True)
	return flt(qty) - remaining


def cancel_reservation(name: str) -> None:
	"""Cancel a reservation outright (no consumption)."""
	doc = frappe.get_doc("Stock Reservation", name)
	doc.status = "Cancelled"
	for row in doc.get("items") or []:
		row.released_qty = flt(row.qty) - flt(row.consumed_qty)
	doc.save(ignore_permissions=True)


# ---------------------------------------------------------------------------
# Sales Order integration (opt-in via Omnexa Stock Settings)
# ---------------------------------------------------------------------------

def _default_warehouse(company: str, activity: str | None = None, branch: str | None = None) -> str | None:
	from omnexa_accounting.inventory.positions import default_warehouse
	return default_warehouse(company, activity=activity, branch=branch)


def _order_warehouse(row, doc) -> str | None:
	return (
		getattr(row, "warehouse", None)
		or getattr(doc, "set_warehouse", None)
		or getattr(doc, "warehouse", None)
		or _default_warehouse(doc.company, activity=getattr(doc, "activity", None), branch=getattr(doc, "branch", None))
	)


def auto_reserve_on_submit(doc, method: str | None = None) -> None:
	"""doc_events on_submit for Sales Order — gated by settings."""
	from omnexa_accounting.inventory import settings as inv_settings

	if not inv_settings.get_inventory_settings().get("auto_reserve_sales_orders"):
		return
	if getattr(doc, "stock_reservation", None):
		return  # already linked
	items = []
	for row in doc.get("items") or []:
		if not row.item:
			continue
		if not frappe.db.get_value("Item", row.item, "is_stock_item"):
			continue
		wh = _order_warehouse(row, doc)
		if not wh:
			continue
		items.append({"item": row.item, "warehouse": wh, "qty": flt(row.qty) - flt(getattr(row, "delivered_qty", 0) or 0)})
	if not items:
		return
	name = reserve_stock(
		company=doc.company,
		items=items,
		customer=getattr(doc, "customer", None),
		sales_order=doc.name,
		branch=getattr(doc, "branch", None),
	)
	if doc.meta.has_field("stock_reservation"):
		doc.db_set("stock_reservation", name, update_modified=False)
	else:
		doc.db_set("external_reference", f"Stock Reservation: {name}", update_modified=False)


def auto_release_on_cancel(doc, method: str | None = None) -> None:
	"""doc_events on_cancel for Sales Order — release linked reservation."""
	name = getattr(doc, "stock_reservation", None)
	if not name and doc.meta.has_field("external_reference"):
		ref = getattr(doc, "external_reference", "") or ""
		if ref.startswith("Stock Reservation: "):
			name = ref.split(":", 1)[1].strip()
	if not name:
		return
	try:
		release_reservation(name, reason=f"Sales Order {doc.name} cancelled")
	except frappe.DoesNotExistError:
		pass
