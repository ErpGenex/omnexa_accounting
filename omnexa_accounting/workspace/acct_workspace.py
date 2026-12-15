# Copyright (c) 2026, Omnexa and contributors
# License: MIT

"""Full Accounting workspace — global leader catalog."""

from __future__ import annotations

import json

import frappe

from omnexa_core.omnexa_core.vertical_workspace_sync import (
	build_link_rows_for_app,
	drop_missing_workspace_dashboard_links,
)

WorkspaceLink = tuple[str, str, str]

WORKSPACE_NAME = "Accounting"

_SHORTCUT_COLORS = ("Blue", "Green", "Orange", "Red", "Cyan", "Purple", "Teal", "Pink", "Yellow")

WORKSPACE_SECTIONS: list[tuple[str, list[WorkspaceLink]]] = [
	(
		"🏠 Home",
		[
			("Page", "accounting-workspace", "Accounting Workspace"),
			("Page", "acct-executive-dashboard", "Executive Dashboard"),
			("Page", "accounting-close-dashboard", "Close Dashboard"),
			("Page", "finance-control-center", "Finance Control Center"),
		],
	),
	(
		"⚡ Daily Operations",
		[
			("Page", "finance-transaction-wizard", "Finance Transaction Wizard"),
			("Page", "invoice-wizard", "Invoice Wizard"),
			("DocType", "Payment Entry", "Receipt / Payment Voucher"),
			("DocType", "Treasury Transfer", "Cash Transfers"),
			("DocType", "HR Expense Claim", "Expense Entry"),
			("DocType", "HR Salary Advance", "Advance Requests"),
		],
	),
	(
		"🧾 Sales",
		[
			("DocType", "Sales Invoice", "Sales Invoices"),
			("DocType", "Sales Quotation", "Sales Quotations"),
			("DocType", "Sales Order", "Sales Orders"),
			("DocType", "Delivery Note", "Delivery Notes"),
		],
	),
	(
		"🛒 Purchasing",
		[
			("DocType", "Purchase Invoice", "Purchase Invoices"),
			("DocType", "Purchase Quotation", "Purchase Quotations"),
			("DocType", "Purchase Order", "Purchase Orders"),
			("DocType", "Purchase Receipt", "Purchase Receipts"),
		],
	),
	(
		"🏦 Banking & Treasury",
		[
			("DocType", "Bank Account", "Bank Accounts"),
			("DocType", "Treasury Account", "Treasury Accounts"),
			("DocType", "Mode of Payment", "Modes of Payment"),
			("DocType", "Bank Reconciliation", "Bank Reconciliation"),
			("DocType", "Bank Statement Import", "Bank Statement Import"),
		],
	),
	(
		"📒 Accounts & Ledgers",
		[
			("DocType", "Journal Entry", "Journal Entries"),
			("Page", "chart-of-accounts", "Chart of Accounts"),
			("DocType", "Chart of Account", "GL Accounts"),
			("DocType", "Account Type", "Account Types"),
			("Report", "General Ledger", "General Ledger"),
			("Report", "Trial Balance", "Trial Balance"),
			("Report", "Customer Ledger", "Customer Ledger"),
			("Report", "Supplier Ledger", "Supplier Ledger"),
		],
	),
	(
		"💸 Expenses & Advances",
		[
			("DocType", "HR Expense Claim", "Expense Claims"),
			("DocType", "HR Salary Advance", "Employee Advances"),
			("DocType", "Budget", "Budgets"),
		],
	),
	(
		"🧾 Taxes & Financing",
		[
			("DocType", "Tax Category", "Tax Categories"),
			("DocType", "Tax Rule", "Tax Rules"),
			("DocType", "Fiscal Year", "Fiscal Years"),
			("DocType", "Purchase Budget", "Purchase Budgets"),
			("DocType", "Landed Cost Voucher", "Landed Costs"),
			("DocType", "Financing Repayment", "Financing Repayments"),
			("DocType", "E Invoice Submission", "E-Invoicing"),
		],
	),
	(
		"📦 Inventory",
		[
			("DocType", "Item", "Items"),
			("DocType", "Warehouse", "Warehouses"),
			("DocType", "Stock Entry", "Stock Entries"),
			("DocType", "Stock Ledger Entry", "Stock Movements"),
		],
	),
	(
		"👥 Employees & Payroll",
		[
			("DocType", "Employee", "Employees"),
			("DocType", "HR Payroll Entry", "Payroll Entry"),
			("DocType", "HR Salary Slip", "Salary Slips"),
		],
	),
	(
		"🤝 Customers, Suppliers & Contractors",
		[
			("DocType", "Customer", "Customers"),
			("DocType", "Supplier", "Suppliers"),
			("DocType", "Contractor Profile", "Contractor Profiles"),
			("DocType", "Subcontractor Profile", "Subcontractor Profiles"),
			("DocType", "IPC Certificate", "IPC Certificates"),
			("DocType", "Subcontract Payment Certificate", "Subcontract Payment Certificates"),
			("Report", "Receivables Aging", "Receivables"),
			("Report", "Payables Aging", "Payables"),
			("Report", "Overdue Receivables", "Overdue Receivables"),
			("Report", "Party Outstanding Summary", "Party Outstanding Summary"),
		],
	),
	(
		"🏗️ Activities & Projects",
		[
			("DocType", "Activity", "Activities"),
			("Page", "pm-project-wizard", "Project Wizard"),
			("Page", "project-dashboard", "Project Dashboard"),
			("DocType", "Project", "Projects"),
			("DocType", "Cost Center", "Cost Centers"),
			("DocType", "Budget", "Budgets"),
		],
	),
	(
		"🛡️ Controls & Audit",
		[
			("DocType", "Control Finding", "Control Findings"),
			("DocType", "Audit Rule", "Audit Rules"),
		],
	),
	(
		"📈 Reports",
		[
			("Report", "Trial Balance", "Trial Balance"),
			("Report", "General Ledger", "General Ledger"),
			("Report", "Receivables Aging", "Receivables Aging"),
			("Report", "Payables Aging", "Payables Aging"),
			("Report", "Overdue Receivables", "Overdue Receivables"),
			("Report", "Unbilled Sales Orders", "Unbilled Sales Orders"),
			("Report", "Unbilled Purchase Orders", "Unbilled Purchase Orders"),
			("Report", "Uninvoiced Goods Receipts", "Uninvoiced Receipts"),
			("Report", "Profit and Loss Statement", "Profit and Loss Statement"),
			("Report", "Balance Sheet", "Balance Sheet"),
			("Report", "Cash Flow Statement (Indirect)", "Cash Flow Statement"),
			("Report", "Statement of Changes in Equity", "Statement of Changes in Equity"),
			("Report", "Adjusted Trial Balance", "Adjusted Trial Balance"),
			("Report", "General Journal", "General Journal"),
			("Report", "Journal Entry Status", "Journal Entry Status"),
			("Report", "Period Comparison", "Period Comparison"),
			("Report", "Contractor Ledger", "Contractor Ledger"),
			("Report", "VAT Position", "VAT Position"),
			("Report", "Financial KPI Summary", "Financial KPI Summary"),
			("Report", "Budget vs Actual", "Budget vs Actual"),
			("Report", "Treasury Position", "Treasury Position"),
			("Report", "Cash Activity Summary", "Cash Activity Summary"),
			("Report", "Receivables and DSO", "Receivables and DSO"),
			("Report", "Customer Ledger", "Customer Ledger"),
			("Report", "Supplier Ledger", "Supplier Ledger"),
			("Report", "Intercompany Reconciliation", "Intercompany Reconciliation"),
			("Report", "Consolidated Financial Statements", "Consolidated Financial Statements"),
			("Report", "Notes to Financial Statements", "Notes to Financial Statements"),
			("Report", "Tax Configuration Summary", "Tax Configuration Summary"),
			("Report", "Project Financial Statement", "Project Financial Statement"),
		],
	),
	(
		"⚙️ Settings",
		[
			("Page", "activity-setup-wizard", "Activity Setup Wizard"),
			("Page", "activity-accounts", "Activity Accounts"),
			("DocType", "CoA Settings", "Numbering Settings"),
			("DocType", "COA Template", "CoA Templates"),
			("DocType", "Currency Exchange Rate", "Currency Rates"),
			("DocType", "Company", "Companies"),
			("DocType", "Branch", "Branches"),
			("DocType", "Approval Limit", "Approval Limits"),
			("DocType", "Finance Posting Rule", "Finance Posting Rules"),
			("DocType", "Account Mapping Profile", "Account Mapping Profiles"),
			("DocType", "Account Mapping Template", "Account Mapping Templates"),
			("DocType", "Intercompany Transaction", "Intercompany Transactions"),
			("DocType", "Custody Entry", "Custody Entries"),
		],
	),
	(
		"⚖️ Legal Partners",
		[
			("DocType", "Company Partner Legal Setup", "Legal Partner Setup"),
			("Page", "partner-legal-print-center", "Legal Documents Print Center"),
			("Report", "Partner Debt Statement", "Partner Debt Statement"),
			("Report", "Partner Contribution Report", "Partner Contribution"),
			("Report", "Partner Loss Allocation Report", "Partner Loss Allocation"),
			("Report", "Partner Recovery Report", "Partner Recovery"),
			("Report", "Legal Claim Statement", "Legal Claim Statement"),
			("Report", "Liquidation Historical Report", "Liquidation Historical"),
		],
	),
	(
		"🛠️ Tools",
		[
			("Page", "doc-studio", "Document Studio"),
			("Page", "production-readiness-console", "Production Readiness Console"),
			("Page", "sales-invoice-studio", "Sales Invoice Studio"),
		],
	),
]



def _link_exists(link_type: str, link_to: str) -> bool:
	if link_type == "DocType":
		return bool(frappe.db.exists("DocType", link_to))
	if link_type == "Report":
		return bool(frappe.db.exists("Report", link_to))
	if link_type == "Page":
		return bool(frappe.db.exists("Page", link_to))
	return False


def _build_link_rows() -> list[dict]:
	return build_link_rows_for_app("omnexa_accounting", WORKSPACE_SECTIONS)


def _build_shortcuts(link_rows: list[dict]) -> list[dict]:
	shortcuts: list[dict] = []
	idx = 0
	priority_types = ("Page", "DocType", "Report", "Dashboard")
	links = [r for r in link_rows if r.get("type") == "Link"]
	for lt in priority_types:
		for row in links:
			if row.get("link_type") != lt:
				continue
			entry = {
				"label": row["label"],
				"link_to": row["link_to"],
				"type": row["link_type"],
				"color": _SHORTCUT_COLORS[idx % len(_SHORTCUT_COLORS)]
	}
			if lt == "DocType":
				entry["doc_view"] = "List"
			if lt == "Report" and row.get("report_ref_doctype"):
				entry["report_ref_doctype"] = row["report_ref_doctype"]
			shortcuts.append(entry)
			idx += 1
	return shortcuts


def _onboarding_blocks(existing_content: str | None) -> list[dict]:
	if not existing_content:
		return []
	try:
		blocks = json.loads(existing_content)
	except json.JSONDecodeError:
		return []
	return [b for b in blocks if b.get("type") == "onboarding"]


def _build_content(link_rows: list[dict], ws) -> str:
	content: list[dict] = []
	content.extend(_onboarding_blocks(ws.content))
	content.append(
		{
			"id": "acct-title",
			"type": "header",
			"data": {"text": '<span class="h4"><b>Accounting</b></span>', "col": 12}
	}
	)
	section_idx = 0
	link_idx = 0
	for row in link_rows:
		if row.get("type") == "Card Break":
			if section_idx:
				content.append({"id": f"acct-sp-{section_idx
	}", "type": "spacer", "data": {"col": 12}
	})
			content.append(
				{
					"id": f"acct-sec-{section_idx
	}",
					"type": "header",
					"data": {"text": f'<span class="h5"><b>{row["label"]
	}</b></span>', "col": 12}
	}
			)
			section_idx += 1
			continue
		content.append(
			{
				"id": f"acct-lnk-{link_idx
	}",
				"type": "shortcut",
				"data": {"shortcut_name": row["label"], "col": 4}
	}
		)
		link_idx += 1

	if ws.number_cards:
		content.append({"id": "acct-kpi-sp", "type": "spacer", "data": {"col": 12}
	})
		content.append(
			{
				"id": "acct-kpi-h",
				"type": "header",
				"data": {"text": '<span class="h5"><b>📊 KPIs</b></span>', "col": 12}
	}
		)
		for idx, nc in enumerate(ws.number_cards):
			content.append(
				{
					"id": f"acct-nc-{idx
	}",
					"type": "number_card",
					"data": {"number_card_name": nc.number_card_name, "col": 4}
	}
			)

	if ws.charts:
		content.append({"id": "acct-ch-sp", "type": "spacer", "data": {"col": 12}
	})
		content.append(
			{
				"id": "acct-ch-h",
				"type": "header",
				"data": {"text": '<span class="h5"><b>📈 Charts</b></span>', "col": 12}
	}
		)
		for idx, ch in enumerate(ws.charts):
			content.append(
				{
					"id": f"acct-ch-{idx
	}",
					"type": "chart",
					"data": {"chart_name": ch.label or ch.chart_name, "col": 4}
	}
			)

	return json.dumps(content, separators=(",", ":"))


def sync_acct_workspace_menu(*, save: bool = True, rebuild: bool = True) -> dict:
	stats = {"sections": 0, "links": 0, "shortcuts": 0
	}
	if not frappe.db.exists("Workspace", WORKSPACE_NAME):
		return stats
	rows = _build_link_rows()
	link_rows = [r for r in rows if r.get("type") == "Link"]
	new_shortcuts = _build_shortcuts(rows)
	ws = frappe.get_doc("Workspace", WORKSPACE_NAME)
	if rebuild:
		ws.set("links", [])
		ws.set("shortcuts", [])
	for row in rows:
		if row["type"] == "Card Break":
			stats["sections"] += 1
		else:
			stats["links"] += 1
		ws.append("links", row)
	for sc in new_shortcuts:
		ws.append("shortcuts", sc)
	stats["shortcuts"] = len(new_shortcuts)
	drop_missing_workspace_dashboard_links(ws)
	ws.content = _build_content(rows, ws)
	stats["content_blocks"] = len(json.loads(ws.content))
	if save:
		ws.flags.ignore_permissions = True
		ws.flags.ignore_version = True
		latest = frappe.db.get_value("Workspace", WORKSPACE_NAME, "modified")
		if latest:
			ws._original_modified = latest
		ws.save()
		frappe.clear_cache(doctype="Workspace")
	stats["total_links"] = len(link_rows)
	return stats


@frappe.whitelist()
def get_workspace_coverage() -> dict:
	rows = _build_link_rows()
	link_rows = [r for r in rows if r.get("type") == "Link"]
	return {
		"sections": len([r for r in rows if r.get("type") == "Card Break"]),
		"links_catalogued": len(link_rows)
	}
