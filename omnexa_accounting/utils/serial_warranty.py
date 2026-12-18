# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Serial Number & Warranty lifecycle for sales documents.

Single source of truth = the existing ``Serial Number`` DocType.

Lifecycle (driven by Stock Entry submit/cancel so every stock voucher —
Sales Invoice, Delivery Note, Purchase Invoice, Stock Transfer — is covered):

* Material Receipt  -> create missing Serial Number docs (status Active)
                       or reactivate returned/restocked units.
* Material Issue     -> status Delivered.
* Material Transfer  -> serial.warehouse follows the target warehouse.
* Cancel             -> exact reverse of the above.

Sales Invoice layer adds:

* strict submit-time validation (count == qty, uniqueness, item match,
  status Active, warehouse match, return rules),
* customer / invoice / warranty enrichment on submit,
* release on cancel,
* whitelisted APIs powering the form popup.

Warranty terms come from the Item (warranty_enabled / warranty_period /
warranty_period_unit / warranty_start_event / warranty_policy).
"""

import re

import frappe
from frappe import _
from frappe.utils import add_months, add_years, flt, getdate, nowdate

SERIAL_SEPARATORS = re.compile(r"[,\n;\t]+")
ACTIVE_STATUSES = ("Active",)


# ---------------------------------------------------------------------------
# parsing helpers
# ---------------------------------------------------------------------------

def parse_serials(value) -> list[str]:
    """Split a serial_no cell (comma / newline / semicolon / tab) into a
    clean, de-duplicated list preserving order."""
    if not value:
        return []
    seen, out = set(), []
    for part in SERIAL_SEPARATORS.split(str(value)):
        s = part.strip()
        if s and s not in seen:
            seen.add(s)
            out.append(s)
    return out


_FIELD_CACHE: dict = {}


def _has_field(doctype: str, field: str) -> bool:
    key = (doctype, field)
    if key not in _FIELD_CACHE:
        try:
            _FIELD_CACHE[key] = frappe.get_meta(doctype).has_field(field)
        except Exception:
            _FIELD_CACHE[key] = False
    return _FIELD_CACHE[key]


def _item_meta(item_code: str) -> dict:
    if not item_code:
        return {}
    wanted = [
        "item_code", "has_serial_no", "has_batch_no", "is_stock_item",
        "warranty_enabled", "warranty_period", "warranty_period_unit",
        "warranty_start_event", "warranty_policy",
    ]
    fields = [f for f in wanted if _has_field("Item", f)]
    if "item_code" not in fields:
        fields.insert(0, "item_code")
    meta = frappe.db.get_value("Item", item_code, fields, as_dict=True)
    return dict(meta) if meta else {}


def _serial_fields() -> list[str]:
    wanted = ["name", "status", "warehouse", "sales_invoice", "item", "serial_no",
              "return_invoice", "warranty_status", "warranty_start_date",
              "warranty_end_date", "sales_invoice_item", "customer", "sold_date"]
    return [f for f in wanted if _has_field("Serial Number", f)]


def _row_serials(row) -> list[str]:
    return parse_serials(getattr(row, "serial_no", None))


def _serial_qty(row) -> int:
    """Units requiring a serial = row qty (stock UOM assumed == sales UOM for
    serialized items; conversion edge documented in the discovery report)."""
    return int(flt(getattr(row, "qty", 0)))


# ---------------------------------------------------------------------------
# warranty calculation
# ---------------------------------------------------------------------------

def compute_warranty_window(item_meta: dict, start_date, doc=None):
    """Return (start, end, status) or (None, None, None) when warranty N/A."""
    if not item_meta.get("warranty_enabled"):
        return None, None, None
    period = int(flt(item_meta.get("warranty_period")))
    unit = item_meta.get("warranty_period_unit") or "Years"
    event = item_meta.get("warranty_start_event") or "Sales Invoice"

    if event == "Manual":
        return None, None, "Not Activated"

    if event == "Delivery Note" and doc is not None:
        dn_date = frappe.db.get_value("Delivery Note", getattr(doc, "delivery_note", ""), "posting_date") \
            if getattr(doc, "delivery_note", None) else None
        start = getdate(dn_date) if dn_date else getdate(start_date)
    else:
        start = getdate(start_date)

    if not start or period <= 0:
        return start, None, "Not Activated"

    end = add_years(start, period) if unit == "Years" else add_months(start, period)
    return start, end, "Active"


# ---------------------------------------------------------------------------
# validation
# ---------------------------------------------------------------------------

def _check_serial_record(serial: str, item: str, warehouse, invoice, row_name,
                         seen: dict, problems: list):
    key = (invoice or "", row_name or "", serial)
    if key in seen:
        problems.append(_("Serial {0} is duplicated inside this invoice.").format(serial))
        return
    seen[key] = True

    rec = frappe.db.get_value(
        "Serial Number",
        {"serial_no": serial, "item": item},
        _serial_fields(),
        as_dict=True,
    )
    if not rec:
        problems.append(
            _("Serial {0} is not registered for item {1}. Receive the stock first so the serial is created.").format(serial, item)
        )
        return
    if rec.status != "Active":
        problems.append(
            _("Serial {0} status is {1}; only Active serials can be sold.").format(serial, rec.status)
        )
    if warehouse and rec.warehouse and rec.warehouse != warehouse:
        problems.append(
            _("Serial {0} is held in warehouse {1}, not {2}.").format(serial, rec.warehouse, warehouse)
        )
    if rec.sales_invoice and rec.sales_invoice != invoice:
        problems.append(
            _("Serial {0} was already sold on {1}.").format(serial, rec.sales_invoice)
        )


def validate_sales_invoice_serials(doc) -> None:
    """Enforce serial rules. Strict on submit (docstatus==1); draft saves only
    surface non-blocking warnings."""
    strict = int(doc.docstatus or 0) == 1
    problems: list[str] = []
    if doc.get("is_return"):
        # Credit notes have their own rules — serials stay Delivered until
        # physically received back; the sale-side checks don't apply.
        _validate_return_serials(doc, problems)
        if strict and problems:
            frappe.throw("<br>".join(problems[:20]), title=_("Serial Validation"))
        elif problems:
            for w in problems[:5]:
                frappe.msgprint(w, indicator="orange", title=_("Serial / Warranty"))
        return

    seen: dict = {}
    warehouse = getattr(doc, "set_warehouse", None)

    all_serials: dict[str, str] = {}
    for row in doc.get("items") or []:
        item = getattr(row, "item", None)
        if not item:
            continue
        meta = _item_meta(item)
        serials = _row_serials(row)
        needs_serial = bool(meta.get("has_serial_no"))

        for s in serials:
            if s in all_serials:
                problems.append(_("Serial {0} used on both row {1} and row {2}.").format(s, all_serials[s], row.idx))
            all_serials[s] = str(row.idx)

        if needs_serial:
            required = _serial_qty(row)
            if len(serials) != required:
                problems.append(_("Row {0}: item requires {1} serial(s), {2} provided.").format(
                    row.idx, required, len(serials)
                ))
            for s in serials:
                _check_serial_record(s, item, warehouse, doc.name, row.name, seen, problems)
        elif serials:
            problems.append(_("Row {0}: serials provided but item does not require them.").format(row.idx))

    if strict and problems:
        frappe.throw("<br>".join(problems[:20]), title=_("Serial Validation"))
    elif problems:
        for w in problems[:5]:
            frappe.msgprint(w, indicator="orange", title=_("Serial / Warranty"))


def _validate_return_serials(doc, problems: list) -> None:
    """Credit-note rows may only return serials actually sold on the original
    invoice, and never twice."""
    original = getattr(doc, "return_against", None)
    if not original:
        return
    for row in doc.get("items") or []:
        for s in _row_serials(row):
            rec = frappe.db.get_value(
                "Serial Number",
                {"serial_no": s, "item": row.item},
                _serial_fields(),
                as_dict=True,
            )
            if not rec:
                problems.append(_("Serial {0} is not registered.").format(s))
                continue
            if rec.sales_invoice != original:
                problems.append(
                    _("Serial {0} was not sold on {1}.").format(s, original)
                )
            if rec.return_invoice:
                problems.append(
                    _("Serial {0} was already returned on {1}.").format(s, rec.return_invoice)
                )
            elif rec.status != "Delivered":
                problems.append(
                    _("Serial {0} status is {1}; expected Delivered.").format(s, rec.status)
                )


# ---------------------------------------------------------------------------
# lifecycle processing
# ---------------------------------------------------------------------------

def _enrich_serial(doc, serial: str, row, item_meta: dict) -> None:
    name = frappe.db.get_value("Serial Number", {"serial_no": serial, "item": row.item}, "name")
    if not name:
        return
    ser = frappe.get_doc("Serial Number", name)
    changed = False
    def _set(field, value):
        nonlocal changed
        if getattr(ser, field, None) != value:
            ser.set(field, value)
            changed = True
    _set("status", "Delivered")
    _set("sales_invoice", doc.name)
    _set("sales_invoice_item", row.name)
    _set("customer", getattr(doc, "customer", None))
    _set("sold_date", doc.posting_date or nowdate())
    if doc.get("is_return"):
        _set("status", "Returned")
        _set("return_invoice", doc.name)
    else:
        start, end, wstatus = compute_warranty_window(item_meta, doc.posting_date, doc)
        _set("warranty_start_date", start)
        _set("warranty_end_date", end)
        _set("warranty_duration", int(flt(item_meta.get("warranty_period"))))
        _set("warranty_period_unit", item_meta.get("warranty_period_unit"))
        _set("warranty_status", wstatus or "")
        if item_meta.get("warranty_policy") and not ser.warranty_policy:
            _set("warranty_policy", item_meta.get("warranty_policy"))
    if changed:
        ser.save(ignore_permissions=True)


def process_sales_invoice_serials(doc, cancel: bool = False) -> None:
    """Called from Sales Invoice on_submit / on_cancel (after stock posting)."""
    if cancel:
        _release_invoice_serials(doc)
        return
    for row in doc.get("items") or []:
        serials = _row_serials(row)
        if not serials:
            continue
        item_meta = _item_meta(row.item)
        for s in serials:
            try:
                _enrich_serial(doc, s, row, item_meta)
            except Exception:
                frappe.log_error(frappe.get_traceback(), "Serial Warranty: enrich failed")


def _release_invoice_serials(doc) -> None:
    """Cancel of a normal invoice -> serials back to sellable stock.
    Cancel of a return invoice -> units back to Delivered."""
    filters = {"sales_invoice": doc.name} if not doc.get("is_return") else {"return_invoice": doc.name}
    serials = frappe.get_all("Serial Number", filters=filters, pluck="name")
    for name in serials:
        ser = frappe.get_doc("Serial Number", name)
        if doc.get("is_return"):
            ser.status = "Delivered"
            ser.return_invoice = None
        else:
            ser.status = "Active"
            ser.sales_invoice = None
            ser.sales_invoice_item = None
            ser.customer = None
            ser.sold_date = None
            ser.warranty_start_date = None
            ser.warranty_end_date = None
            ser.warranty_duration = 0
            ser.warranty_period_unit = None
            ser.warranty_status = None
        ser.save(ignore_permissions=True)


# ---------------------------------------------------------------------------
# Stock Entry level lifecycle (covers SI / DN / PI / STR issues & receipts)
# ---------------------------------------------------------------------------

def _se_serial_rows(doc):
    for row in doc.get("items") or []:
        serials = parse_serials(getattr(row, "serial_no", None))
        if serials:
            yield row, serials


def process_stock_entry_serials(doc, cancel: bool = False) -> None:
    purpose = getattr(doc, "purpose", "")
    if cancel:
        _reverse_stock_entry_serials(doc, purpose)
        return
    if purpose == "Material Receipt":
        _receipt_serials(doc)
    elif purpose == "Material Issue":
        _issue_serials(doc)
    elif purpose == "Material Transfer":
        _transfer_serials(doc)


def _receipt_serials(doc) -> None:
    warehouse = doc.to_warehouse
    for row, serials in _se_serial_rows(doc):
        for s in serials:
            name = frappe.db.get_value("Serial Number", {"serial_no": s, "item": row.item}, "name")
            if name:
                ser = frappe.get_doc("Serial Number", name)
                ser.warehouse = warehouse or ser.warehouse
                # restock: returned/consumed units become sellable again only
                # through an explicit receipt voucher.
                if ser.status in ("Returned", "Consumed"):
                    ser.status = "Active"
                ser.save(ignore_permissions=True)
            else:
                ser = frappe.new_doc("Serial Number")
                ser.item = row.item
                ser.serial_no = s
                ser.warehouse = warehouse
                ser.company = doc.company
                ser.status = "Active"
                ser.remarks = _("Auto-registered from {0} {1}").format(doc.doctype, doc.name)
                ser.insert(ignore_permissions=True)


def _issue_serials(doc) -> None:
    for row, serials in _se_serial_rows(doc):
        for s in serials:
            name = frappe.db.get_value("Serial Number", {"serial_no": s, "item": row.item}, "name")
            if not name:
                continue
            ser = frappe.get_doc("Serial Number", name)
            if ser.status == "Active":
                ser.status = "Delivered"
                ser.save(ignore_permissions=True)


def _transfer_serials(doc) -> None:
    for row, serials in _se_serial_rows(doc):
        for s in serials:
            name = frappe.db.get_value("Serial Number", {"serial_no": s, "item": row.item}, "name")
            if not name:
                continue
            ser = frappe.get_doc("Serial Number", name)
            ser.warehouse = doc.to_warehouse
            ser.save(ignore_permissions=True)


def _reverse_stock_entry_serials(doc, purpose: str) -> None:
    if purpose == "Material Receipt":
        # Remove serials auto-created by this voucher that were never sold.
        for row, serials in _se_serial_rows(doc):
            for s in serials:
                name = frappe.db.get_value(
                    "Serial Number",
                    {"serial_no": s, "item": row.item},
                    "name",
                )
                if not name:
                    continue
                ser = frappe.get_doc("Serial Number", name)
                if not ser.sales_invoice and not ser.return_invoice:
                    frappe.delete_doc("Serial Number", name, ignore_permissions=True)
    elif purpose == "Material Issue":
        for row, serials in _se_serial_rows(doc):
            for s in serials:
                name = frappe.db.get_value("Serial Number", {"serial_no": s, "item": row.item}, "name")
                if not name:
                    continue
                ser = frappe.get_doc("Serial Number", name)
                # only restore units this voucher actually delivered
                if ser.status == "Delivered" and not ser.sales_invoice:
                    ser.status = "Active"
                    ser.save(ignore_permissions=True)
    elif purpose == "Material Transfer":
        for row, serials in _se_serial_rows(doc):
            for s in serials:
                name = frappe.db.get_value("Serial Number", {"serial_no": s, "item": row.item}, "name")
                if not name:
                    continue
                ser = frappe.get_doc("Serial Number", name)
                ser.warehouse = doc.from_warehouse
                ser.save(ignore_permissions=True)


# ---------------------------------------------------------------------------
# whitelisted APIs (popup)
# ---------------------------------------------------------------------------

@frappe.whitelist()
def get_serial_context(item: str, warehouse: str | None = None,
                       sales_invoice: str | None = None, row_name: str | None = None):
    """Everything the popup needs for one invoice row."""
    frappe.has_permission("Serial Number", "read", throw=True)
    meta = _item_meta(item)
    data = {
        "item": item,
        "has_serial_no": bool(meta.get("has_serial_no")),
        "warranty_enabled": bool(meta.get("warranty_enabled")),
        "warranty_period": meta.get("warranty_period"),
        "warranty_period_unit": meta.get("warranty_period_unit"),
        "warranty_start_event": meta.get("warranty_start_event"),
        "warranty_policy": meta.get("warranty_policy"),
        "warehouse": warehouse,
        "serials": [],
    }
    if not item:
        return data
    filters = {"item": item}
    if warehouse:
        filters["warehouse"] = warehouse
    for rec in frappe.get_all(
        "Serial Number", filters=filters,
        fields=_serial_fields(),
        order_by="serial_no", limit=500,
    ):
        data["serials"].append(rec)
    return data


@frappe.whitelist()
def validate_serials(item: str, serial_text: str, warehouse: str | None = None,
                     sales_invoice: str | None = None):
    """Per-serial validation for the popup (non-blocking report)."""
    frappe.has_permission("Serial Number", "read", throw=True)
    serials = parse_serials(serial_text)
    results = []
    seen = set()
    for s in serials:
        entry = {"serial_no": s, "ok": True, "reason": None, "status": None}
        if s in seen:
            entry.update(ok=False, reason=_("Duplicate inside this list"))
        seen.add(s)
        rec = frappe.db.get_value(
            "Serial Number", {"serial_no": s, "item": item},
            _serial_fields(), as_dict=True,
        )
        if not rec:
            entry.update(ok=False, reason=_("Not registered — receive stock first"), status="Missing")
        else:
            entry["status"] = rec.status
            if rec.status != "Active":
                entry.update(ok=False, reason=_("Status {0}").format(rec.status))
            if warehouse and rec.warehouse and rec.warehouse != warehouse:
                entry.update(ok=False, reason=_("In warehouse {0}").format(rec.warehouse))
            if rec.sales_invoice and rec.sales_invoice != sales_invoice:
                entry.update(ok=False, reason=_("Sold on {0}").format(rec.sales_invoice))
        results.append(entry)
    return {"serials": results, "count": len(serials)}


@frappe.whitelist()
def save_serial_warranty(serial_no: str, item: str, warranty_start_date=None,
                         warranty_end_date=None, warranty_status=None,
                         warranty_policy=None, warranty_notes=None):
    """Update warranty fields on a registered Serial Number (manual policy /
    per-unit override). Only Active stock serials are editable."""
    name = frappe.db.get_value("Serial Number", {"serial_no": serial_no, "item": item}, "name")
    if not name:
        frappe.throw(_("Serial {0} is not registered for item {1}.").format(serial_no, item))
    ser = frappe.get_doc("Serial Number", name)
    if ser.status != "Active":
        frappe.throw(_("Serial {0} is {1}; warranty editable only while Active.").format(serial_no, ser.status))
    for f in ("warranty_start_date", "warranty_end_date", "warranty_status",
              "warranty_policy", "warranty_notes"):
        if locals().get(f) is not None:
            ser.set(f, locals()[f])
    ser.save(ignore_permissions=True)
    return {"ok": True, "name": name}


@frappe.whitelist()
def get_item_warranty_config(item: str):
    return _item_meta(item)
