from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt


def _company_default(company: str, fieldname: str) -> str | None:
	if not company or not frappe.db.exists("Company", company):
		return None
	if not frappe.get_meta("Company").has_field(fieldname):
		return None
	return frappe.db.get_value("Company", company, fieldname)


def _warehouse_account(warehouse: str | None, fieldname: str) -> str | None:
	if not warehouse or not frappe.db.exists("Warehouse", warehouse):
		return None
	if not frappe.get_meta("Warehouse").has_field(fieldname):
		return None
	return frappe.db.get_value("Warehouse", warehouse, fieldname)


def _item_inventory_account(item: str | None) -> str | None:
	if not item or not frappe.db.exists("Item", item):
		return None
	if not frappe.get_meta("Item").has_field("inventory_control_account"):
		return None
	return frappe.db.get_value("Item", item, "inventory_control_account")


def _resolve_inventory_account(company: str, warehouse: str | None, item: str | None) -> str | None:
	return (
		_warehouse_account(warehouse, "inventory_gl_account")
		or _item_inventory_account(item)
		or _company_default(company, "default_inventory_gl")
	)


def _resolve_adjustment_account(company: str, warehouse: str | None) -> str | None:
	return _warehouse_account(warehouse, "stock_adjustment_gl_account") or _company_default(company, "default_opex_gl")


def _resolve_cogs_account(company: str) -> str | None:
	return _company_default(company, "default_cogs_gl") or _company_default(company, "default_opex_gl")


def validate_stock_entry_accounting_ready(doc):
	"""IFRS-aligned minimum controls before posting stock movements."""
	if not doc or not doc.company:
		return
	cogs = _resolve_cogs_account(doc.company)
	if not cogs:
		frappe.throw(_("Default COGS/OPEX GL is required on Company for stock accounting."), title=_("Inventory GL"))

	for row in doc.get("items") or []:
		source_wh = row.s_warehouse or doc.from_warehouse
		target_wh = row.t_warehouse or doc.to_warehouse
		if doc.purpose in ("Material Issue", "Material Transfer"):
			inv_src = _resolve_inventory_account(doc.company, source_wh, row.item)
			if not inv_src:
				frappe.throw(
					_("Row {0}: missing inventory GL mapping for source warehouse/item.").format(row.idx),
					title=_("Inventory GL"),
				)
		if doc.purpose in ("Material Receipt", "Material Transfer"):
			inv_tgt = _resolve_inventory_account(doc.company, target_wh, row.item)
			if not inv_tgt:
				frappe.throw(
					_("Row {0}: missing inventory GL mapping for target warehouse/item.").format(row.idx),
					title=_("Inventory GL"),
				)
		if doc.purpose == "Material Receipt":
			adj = _resolve_adjustment_account(doc.company, target_wh)
			if not adj:
				frappe.throw(
					_("Row {0}: missing stock adjustment GL mapping for receipt warehouse/company.").format(row.idx),
					title=_("Inventory GL"),
				)


def _posting_reference(doc) -> str:
	return f"Stock Entry:{doc.name}"


def _gl_posted_by_source_doc(doc) -> bool:
	"""True when the Stock Entry's source document already posts the inventory
	GL itself, so posting here would double-count.

	- ``Purchase Invoice`` receipts: the invoice JE debits inventory directly.
	- ``Work Order Material Entry`` issues/returns: the WOM JE moves value
	  between inventory and WIP.
	- ``Production Log`` receipts: the Work Order variance JE capitalizes the
	  finished goods cost on completion.
	"""
	ref = (getattr(doc, "reference", None) or "").strip()
	if not ref:
		return False
	if ":" in ref:
		ref_doctype = ref.split(":", 1)[0]
	else:
		# bare document name (e.g. WOM-..., PLOG-...)
		for dt in ("Work Order Material Entry", "Production Log"):
			if frappe.db.exists(dt, ref):
				ref_doctype = dt
				break
		else:
			return False
	return ref_doctype in (
		"Purchase Invoice",
		"Work Order Material Entry",
		"Production Log",
	)


def _je_amount(doc, row) -> float:
	"""GL amount for a stock line.

	Default: transaction amount (qty × rate). When
	``post_gl_at_valuation_rate`` is enabled, use the value actually posted
	to the Stock Ledger (engine valuation rate) so GL inventory/COGS matches
	stock value. Falls back to the transaction amount when no valued SLE
	exists (e.g. Periodic mode writes qty-only rows).
	"""
	fallback = flt(row.amount) if flt(row.amount) else flt(row.qty) * flt(row.rate)
	try:
		from omnexa_accounting.inventory import settings as inv_settings
		if not inv_settings.get_inventory_settings().get("post_gl_at_valuation_rate"):
			return fallback
		val = frappe.db.sql(
			"SELECT COALESCE(SUM(ABS(stock_value)), 0) FROM `tabStock Ledger Entry` "
			"WHERE voucher_type = 'Stock Entry' AND voucher_no = %s "
			"AND voucher_detail_no = %s AND is_cancelled = 0",
			(doc.name, row.name),
		)[0][0]
		return flt(val) if flt(val) else fallback
	except Exception:
		return fallback


def _find_posting_je(doc) -> str | None:
	filters = {"company": doc.company, "reference": _posting_reference(doc)
	}
	if doc.meta.has_field("branch") and doc.branch and frappe.get_meta("Journal Entry").has_field("branch"):
		filters["branch"] = doc.branch
	return frappe.db.get_value("Journal Entry", filters, "name")


_ACTIVITY_IS_SYSTEM_CACHE: dict[str, bool] = {}


def _posting_activity_for(account: str | None, fallback: str | None) -> str | None:
	"""Activity to stamp on a JE row for ``account``.

	GL accounts are tagged to the activity whose books they belong to; when a
	warehouse/item maps to an account owned by a different activity than the
	document, stamping the document activity would fail Journal Entry
	account-activity validation. Use the account's own activity instead.
	System/static activities are never stamped (rejected on transactional
	rows) — fall back to the document activity in that case.
	"""
	if not account:
		return fallback
	act = frappe.db.get_value("Chart of Account", account, "activity")
	if not act:
		return fallback
	if act not in _ACTIVITY_IS_SYSTEM_CACHE:
		_ACTIVITY_IS_SYSTEM_CACHE[act] = bool(
			frappe.db.get_value("Activity", act, "is_system")
		)
	if _ACTIVITY_IS_SYSTEM_CACHE[act]:
		return fallback
	return act


def _append_line(
	lines: list[dict],
	account: str,
	debit: float = 0,
	credit: float = 0,
	cost_center: str | None = None,
	activity: str | None = None,
	project: str | None = None,
):
	if not account:
		return
	debit = flt(debit)
	credit = flt(credit)
	if debit == 0 and credit == 0:
		return
	row = {"account": account, "debit": debit, "credit": credit
	}
	if cost_center:
		row["cost_center"] = cost_center
	if activity:
		row["activity"] = activity
	if project:
		row["project"] = project
	lines.append(row)


def post_stock_entry_gl(doc) -> str | None:
	"""Create accounting JE for stock receipt/issue (transfer is stock-to-stock, no P&L)."""
	if not doc or int(doc.docstatus or 0) != 1:
		return None
	if doc.purpose not in ("Material Receipt", "Material Issue"):
		return None
	if _gl_posted_by_source_doc(doc):
		return None
	existing = _find_posting_je(doc)
	if existing:
		return existing

	header_cc = doc.cost_center if doc.meta.has_field("cost_center") else None
	header_activity = getattr(doc, "activity", None)
	header_project = getattr(doc, "project", None)

	lines: list[dict] = []
	cogs = _resolve_cogs_account(doc.company)

	for row in doc.get("items") or []:
		amount = _je_amount(doc, row)
		if amount <= 0:
			continue
		source_wh = row.s_warehouse or doc.from_warehouse
		target_wh = row.t_warehouse or doc.to_warehouse
		if doc.purpose == "Material Receipt":
			inv = _resolve_inventory_account(doc.company, target_wh, row.item)
			adj = _resolve_adjustment_account(doc.company, target_wh)
			actual = flt(row.amount) if flt(row.amount) else flt(row.qty) * flt(row.rate)
			_append_line(lines, inv, debit=amount, credit=0, cost_center=header_cc,
						 activity=_posting_activity_for(inv, header_activity), project=header_project)
			_append_line(lines, adj, debit=0, credit=actual, cost_center=header_cc,
						 activity=_posting_activity_for(adj, header_activity), project=header_project)
			# Standard-cost purchase price variance: inventory was debited at
			# standard (SLE value); the clearing credit is at actual price —
			# book the difference to PPV so the JE balances.
			variance = flt(actual - amount)
			if abs(variance) > 0.005:
				from omnexa_accounting.utils.account_mapping import resolve_gl_account
				ppv = resolve_gl_account(doc.company, "Purchase Price Variance") \
					or _company_default(doc.company, "default_opex_gl")
				if ppv:
					_append_line(
						lines, ppv,
						debit=max(variance, 0.0), credit=max(-variance, 0.0),
						cost_center=header_cc,
						activity=_posting_activity_for(ppv, header_activity),
						project=header_project,
					)
		elif doc.purpose == "Material Issue":
			inv = _resolve_inventory_account(doc.company, source_wh, row.item)
			_append_line(lines, cogs, debit=amount, credit=0, cost_center=header_cc,
						 activity=_posting_activity_for(cogs, header_activity), project=header_project)
			_append_line(lines, inv, debit=0, credit=amount, cost_center=header_cc,
						 activity=_posting_activity_for(inv, header_activity), project=header_project)

	if not lines:
		return None

	je = frappe.new_doc("Journal Entry")
	je.company = doc.company
	if doc.meta.has_field("branch") and doc.branch and je.meta.has_field("branch"):
		je.branch = doc.branch
	je.posting_date = doc.posting_date
	je.reference = _posting_reference(doc)
	je.remarks = f"Auto-post Stock Entry {doc.name}"
	# Auto-posted JEs are system postings — bypass the submitting user's desk
	# branch/activity scope (e.g. intercompany receipt into another company).
	je.flags.ignore_branch_access = True
	je.flags.ignore_org_scope = True
	for l in lines:
		je.append("accounts", l)
	je.insert(ignore_permissions=True)
	frappe.flags.in_auto_posting = True
	try:
		je.submit()
	finally:
		frappe.flags.in_auto_posting = False
	return je.name


def cancel_stock_entry_posting(doc):
	je_name = _find_posting_je(doc)
	if not je_name:
		return None
	je = frappe.get_doc("Journal Entry", je_name)
	if int(je.docstatus or 0) == 1:
		je.cancel()
	return je_name

