# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Invoice Wizard — create real invoice documents from source documents.

Supported flows (all produce DRAFT invoices for review before submit):

- Sales Quotation / Sales Order → Sales Invoice
- Sales Invoice → Credit Note (is_return)
- Purchase Order → Purchase Invoice (sets ``po_reference``)
- Purchase Invoice → Debit Note (is_return)
- Three-Way Match check: PO vs Purchase Receipt vs Purchase Invoice

Item rows are copied field-by-field across the shared schema — only
fields present on both child doctypes are transferred.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt

FLOWS = {
	"sq_to_sinv": {
		"label": "عرض سعر → فاتورة مبيعات",
		"category": "sales",
		"source": "Sales Quotation",
		"target": "Sales Invoice",
		"source_field": "sales_quotation",
	},
	"so_to_sinv": {
		"label": "أمر بيع → فاتورة مبيعات",
		"category": "sales",
		"source": "Sales Order",
		"target": "Sales Invoice",
		"source_field": "sales_order",
	},
	"sinv_return": {
		"label": "إشعار دائن (مرتجع مبيعات)",
		"category": "sales",
		"source": "Sales Invoice",
		"target": "Sales Invoice",
		"source_field": "return_against",
		"is_return": True,
	},
	"po_to_pinv": {
		"label": "أمر شراء → فاتورة مشتريات",
		"category": "purchase",
		"source": "Purchase Order",
		"target": "Purchase Invoice",
		"source_field": "po_reference",
	},
	"pinv_return": {
		"label": "إشعار مدين (مرتجع مشتريات)",
		"category": "purchase",
		"source": "Purchase Invoice",
		"target": "Purchase Invoice",
		"source_field": "return_against",
		"is_return": True,
	},
}

# Header fields copied from source to target when both exist.
HEADER_COPY = [
	"company", "branch", "currency", "activity", "project", "cost_center",
	"customer", "supplier", "party_activity", "party_kind",
]

# Item fields copied when present on both child tables.
ITEM_COPY = [
	"item", "item_code", "item_name", "description", "qty", "rate", "amount",
	"tax_rule", "income_account", "expense_account", "cost_center", "warehouse",
	"uom", "stock_uom", "conversion_factor", "discount_percentage", "project",
]

_SKIP_ITEM = {"name", "creation", "modified", "modified_by", "owner", "docstatus",
			  "idx", "parent", "parentfield", "parenttype"}


def _flow(key: str) -> dict:
	flow = FLOWS.get(key)
	if not flow:
		frappe.throw(_("Unknown invoice flow: {0}").format(key), title=_("Invoice Wizard"))
	return flow


def _load_source(flow: dict, source_name: str):
	if not source_name or not frappe.db.exists(flow["source"], source_name):
		frappe.throw(_("Source document {0} not found.").format(source_name), title=_("Invoice Wizard"))
	src = frappe.get_doc(flow["source"], source_name)
	if src.docstatus != 1:
		frappe.throw(_("Source document must be submitted."), title=_("Invoice Wizard"))
	return src


def _copy_header(src, dst, flow: dict) -> None:
	src_meta = src.meta
	dst_fields = {f.fieldname for f in dst.meta.fields}
	for field in HEADER_COPY:
		if field in dst_fields and src_meta.has_field(field):
			value = getattr(src, field, None)
			if value not in (None, ""):
				setattr(dst, field, value)
	dst.posting_date = frappe.utils.today()
	if flow.get("is_return"):
		dst.is_return = 1
		dst.return_against = src.name


def _copy_items(src, dst) -> int:
	# resolve child doctype from the parent's items field options
	items_field = next((f for f in src.meta.fields if f.fieldtype == "Table" and f.fieldname == "items"), None)
	if not items_field:
		return 0
	src_child_dt = items_field.options
	src_child_fields = {f.fieldname for f in frappe.get_meta(src_child_dt).fields}
	dst_items_field = next((f for f in dst.meta.fields if f.fieldtype == "Table" and f.fieldname == "items"), None)
	if not dst_items_field:
		return 0
	dst_child_fields = {f.fieldname for f in frappe.get_meta(dst_items_field.options).fields}
	shared = (src_child_fields & dst_child_fields) - _SKIP_ITEM

	count = 0
	for row in src.get("items") or []:
		data = {k: getattr(row, k, None) for k in shared}
		data = {k: v for k, v in data.items() if v not in (None, "")}
		if not data.get("qty") or flt(data.get("rate")) < 0:
			continue
		dst.append("items", data)
		count += 1
	return count


def _create_invoice(flow_key: str, source_name: str, posting_date: str | None = None) -> dict:
	flow = _flow(flow_key)
	src = _load_source(flow, source_name)
	if flow.get("is_return") and src.get("is_return"):
		frappe.throw(_("Cannot create a return against another return."), title=_("Invoice Wizard"))
	dst = frappe.new_doc(flow["target"])
	dst.company = src.company
	if getattr(src, "branch", None) and dst.meta.has_field("branch"):
		dst.branch = src.branch
	_copy_header(src, dst, flow)
	if posting_date:
		dst.posting_date = posting_date
	count = _copy_items(src, dst)
	if not count:
		frappe.throw(_("Source document has no invoiceable items."), title=_("Invoice Wizard"))
	# link the source document for traceability
	if flow["source_field"] in {f.fieldname for f in dst.meta.fields} and flow["source"] != flow["target"]:
		try:
			setattr(dst, flow["source_field"], src.name)
		except Exception:
			pass
	if flow["source"] != flow["target"] and not getattr(dst, "reference", None):
		if dst.meta.has_field("reference"):
			dst.reference = f"{flow['source']}:{src.name}"
	_resolve_project_from_contract(src, dst)
	dst.insert()
	return {"doctype": flow["target"], "name": dst.name, "items": count, "is_return": bool(flow.get("is_return"))}


def _resolve_project_from_contract(src, dst) -> None:
	"""PO carries project_contract (Link) but not project — resolve the core
	Project via the contract so PINV gets the GL project dimension."""
	if getattr(dst, "project", None):
		return
	contract = getattr(src, "project_contract", None)
	if not contract or not frappe.db.exists("Project Contract", contract):
		return
	project = frappe.db.get_value("Project Contract", contract, "project")
	if project and dst.meta.has_field("project"):
		dst.project = project


# ---------------------------------------------------------------- three-way match

def three_way_match(purchase_invoice: str) -> dict:
	"""Compare PO / Purchase Receipt / PINV quantities per item."""
	pinv = frappe.get_doc("Purchase Invoice", purchase_invoice)
	if pinv.docstatus != 1:
		frappe.throw(_("Purchase Invoice must be submitted."), title=_("Invoice Wizard"))
	po_name = getattr(pinv, "po_reference", None)
	pr_name = getattr(pinv, "goods_receipt_reference", None)

	po_qty = {}
	if po_name and frappe.db.exists("Purchase Order", po_name):
		for r in frappe.get_all("Purchase Order Item", filters={"parent": po_name}, fields=["item_code", "qty"]):
			po_qty[r.item_code or r.name] = flt(r.qty)
	pr_qty = {}
	if pr_name and frappe.db.exists("Purchase Receipt", pr_name):
		for r in frappe.get_all("Purchase Receipt Item", filters={"parent": pr_name}, fields=["item_code", "qty"]):
			pr_qty[r.item_code or r.name] = flt(r.qty)
	pinv_qty = {}
	for r in pinv.items or []:
		pinv_qty[r.item_code or r.item] = flt(r.qty)

	mismatches = []
	for code, qty in pinv_qty.items():
		po = po_qty.get(code)
		pr = pr_qty.get(code)
		row = {"item": code, "invoice_qty": qty, "po_qty": po, "receipt_qty": pr}
		if po is not None and abs(qty - po) > 0.001:
			row["issue"] = f"invoice {qty} ≠ PO {po}"
		if pr is not None and abs(qty - pr) > 0.001:
			row["issue"] = (row.get("issue", "") + f"; invoice {qty} ≠ receipt {pr}").strip("; ")
		if row.get("issue"):
			mismatches.append(row)

	return {
		"purchase_invoice": pinv.name,
		"po_reference": po_name,
		"goods_receipt_reference": pr_name,
		"matched": not mismatches,
		"mismatches": mismatches,
	}


# ---------------------------------------------------------------- API

@frappe.whitelist()
def get_flows() -> list[dict]:
	return [
		{"key": k, "label": v["label"], "category": v["category"], "source": v["source"],
		 "is_return": bool(v.get("is_return")), "kind": "invoice"}
		for k, v in FLOWS.items()
	] + [
		{"key": "three_way_match", "label": "مطابقة ثلاثية (PO/استلام/فاتورة)",
		 "category": "purchase", "source": "Purchase Invoice", "kind": "check"}
	]


@frappe.whitelist()
def preview_flow(flow: str, source_name: str, company: str | None = None) -> dict:
	if flow == "three_way_match":
		return {"kind": "check", "result": three_way_match(source_name)}
	f = _flow(flow)
	src = _load_source(f, source_name)
	return {
		"kind": "invoice",
		"source": src.name,
		"source_doctype": f["source"],
		"target_doctype": f["target"],
		"party": getattr(src, "customer", None) or getattr(src, "supplier", None),
		"items": len(src.get("items") or []),
		"grand_total": flt(getattr(src, "grand_total", 0)),
		"is_return": bool(f.get("is_return")),
	}


@frappe.whitelist()
def execute_flow(flow: str, source_name: str, posting_date: str | None = None) -> dict:
	if flow == "three_way_match":
		return {"kind": "check", "result": three_way_match(source_name)}
	return _create_invoice(flow, source_name, posting_date)
