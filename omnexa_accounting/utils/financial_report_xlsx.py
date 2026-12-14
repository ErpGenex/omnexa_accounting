# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Branded Excel export for core financial Script Reports.

Produces a corporate-branded XLSX using the same identity engine as
print formats: company display name, brand colors, period/filters
block, styled header, bold totals and number formats.
"""

from __future__ import annotations

import datetime

import frappe
from frappe import _
from frappe.desk.query_report import generate_report_result, get_report_doc
from frappe.utils.xlsxutils import handle_html
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from omnexa_core.omnexa_core.corporate_identity import company_identity

SUPPORTED_FINANCIAL_REPORTS = frozenset(
	{
		"Trial Balance",
		"Adjusted Trial Balance",
		"Profit and Loss Statement",
		"Balance Sheet",
		"Statement of Changes in Equity",
		"Statement of Other Comprehensive Income",
		"Notes to Financial Statements",
		"Consolidated Financial Statements",
		"VAT Position",
		"General Ledger",
		"General Journal",
		"Income Statement",
		"Cash Flow Statement (Indirect)",
		"Cash Flow Statement Structured",
		"Related Party Transactions IAS 24",
		"Income Tax Reconciliation IAS 12",
		"Fair Value Measurements IFRS 13",
		"Lease Disclosures IFRS 16",
		"IFRS 18 Statement of Profit or Loss",
	}
)

_NUMBER_FORMATS = {
	"Currency": "#,##0.00",
	"Float": "#,##0.00",
	"Int": "#,##0",
	"Percent": "0.00",
	"Date": "yyyy-mm-dd",
	"Datetime": "yyyy-mm-dd hh:mm",
}


def _hex_to_rgb(hex_color: str, default: str = "1E5AA8") -> str:
	"""openpyxl fill expects 'FFRRGGBB' or 'RRGGBB' without '#'."""
	h = (hex_color or "").strip().lstrip("#")
	if len(h) == 6:
		return h.upper()
	if len(h) == 8:
		return h[2:].upper()
	return default


def _filters_summary(filters: dict) -> str:
	parts = []
	for key in ("company", "from_date", "to_date", "branch", "fiscal_year", "activity"):
		val = (filters or {}).get(key)
		if val:
			parts.append(f"{_(key.replace('_', ' ').title())}: {val}")
	return "  |  ".join(parts)


def build_financial_report_xlsx(report_name: str, filters: dict | None = None) -> bytes:
	if report_name not in SUPPORTED_FINANCIAL_REPORTS:
		frappe.throw(_("Report {0} is not enabled for unified Excel export.").format(report_name))
	report = get_report_doc(report_name)
	filters = filters or {}
	result = generate_report_result(report, filters=filters)
	columns = result.get("columns") or []
	rows = result.get("result") or []

	from io import BytesIO

	wb = Workbook()
	ws = wb.active
	ws.title = (report_name or "Report")[:31]

	company = filters.get("company") or ""
	ident = company_identity(company) if company else {}
	primary = _hex_to_rgb(ident.get("brand_primary"))
	secondary = _hex_to_rgb(ident.get("brand_secondary"), "F2F2F2")
	display_name = ident.get("display_name") or company or _("ERPGENEX")

	n_cols = max(len(columns), 1)
	thin = Side(style="thin", color="D0D0D0")
	border = Border(left=thin, right=thin, top=thin, bottom=thin)

	# --- Brand header block ---
	ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=n_cols)
	c = ws.cell(row=1, column=1, value=display_name)
	c.font = Font(name="Calibri", size=14, bold=True, color="FFFFFF")
	c.fill = PatternFill("solid", fgColor=primary)
	c.alignment = Alignment(horizontal="center", vertical="center")
	ws.row_dimensions[1].height = 26

	ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=n_cols)
	c = ws.cell(row=2, column=1, value=report_name)
	c.font = Font(name="Calibri", size=11, bold=True, color=primary)
	c.alignment = Alignment(horizontal="center")

	meta_bits = [_("Generated: {0}").format(datetime.datetime.now().strftime("%Y-%m-%d %H:%M"))]
	if _filters_summary(filters):
		meta_bits.append(_filters_summary(filters))
	meta_bits.append(_("Confidential"))
	ws.merge_cells(start_row=3, start_column=1, end_row=3, end_column=n_cols)
	c = ws.cell(row=3, column=1, value="   |   ".join(meta_bits))
	c.font = Font(name="Calibri", size=9, italic=True, color="808080")
	c.alignment = Alignment(horizontal="center")

	header_row = 5
	for i, col in enumerate(columns, start=1):
		label = col.get("label") or col.get("fieldname") or ""
		c = ws.cell(row=header_row, column=i, value=_(label))
		c.font = Font(name="Calibri", bold=True, color="FFFFFF", size=10)
		c.fill = PatternFill("solid", fgColor=primary)
		c.border = border
		c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
		width = (col.get("width") or 120) / 10
		ws.column_dimensions[get_column_letter(i)].width = max(10, min(width, 50))

	fieldnames = [col.get("fieldname") for col in columns]
	fieldtypes = {col.get("fieldname"): col.get("fieldtype") for col in columns}

	for r_idx, row in enumerate(rows or [], start=header_row + 1):
		is_total = bool((isinstance(row, dict) and (row.get("is_total_row") or row.get("bold"))))
		for c_idx, fn in enumerate(fieldnames, start=1):
			value = row.get(fn) if isinstance(row, dict) else (row[c_idx - 1] if isinstance(row, (list, tuple)) else None)
			if isinstance(value, str):
				value = handle_html(value)
			c = ws.cell(row=r_idx, column=c_idx, value=value)
			c.border = border
			fmt = _NUMBER_FORMATS.get(fieldtypes.get(fn) or "")
			if fmt and isinstance(value, int | float):
				c.number_format = fmt
			if is_total:
				c.font = Font(name="Calibri", bold=True)
				c.fill = PatternFill("solid", fgColor="FFF7E6")
			elif r_idx % 2 == 0:
				c.fill = PatternFill("solid", fgColor=secondary)

	ws.freeze_panes = ws.cell(row=header_row + 1, column=1)
	if frappe.local.lang == "ar":
		ws.sheet_view.rightToLeft = True

	bio = BytesIO()
	wb.save(bio)
	return bio.getvalue()


@frappe.whitelist()
def export_financial_report_xlsx(report_name: str, filters: str | dict | None = None) -> dict:
	"""Generate and attach a branded XLSX file for a supported financial report."""
	frappe.only_for(("System Manager", "Accounts Manager", "Accounts User"))
	if isinstance(filters, str):
		filters = frappe.parse_json(filters) if filters else {}
	filters = filters or {}
	xlsx_bytes = build_financial_report_xlsx(report_name, filters)
	company = filters.get("company") or "All"
	file_doc = frappe.get_doc(
		{
			"doctype": "File",
			"file_name": f"{report_name.replace(' ', '_')}_{company}.xlsx",
			"is_private": 1,
			"content": xlsx_bytes
		}
	)
	file_doc.save(ignore_permissions=True)
	return {
		"ok": True,
		"report": report_name,
		"file_url": file_doc.file_url,
		"file_name": file_doc.file_name
	}
