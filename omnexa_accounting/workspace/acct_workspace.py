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
		"🧭 مساحات العمل",
		[
			("Page", "accounting-workspace", "مساحة العمل المحاسبية"),
			("Page", "activity-accounts", "حسابات الأنشطة"),
			("Page", "activity-setup-wizard", "معالج إعداد النشاط"),
			("Page", "finance-control-center", "مركز الرقابة المالية"),
		],
	),
	(
		"📊 لوحات المعلومات",
		[
			("Page", "acct-executive-dashboard", "لوحة المؤشرات التنفيذية"),
			("Page", "accounting-close-dashboard", "لوحة إقفال الفترة"),
		],
	),
	(
		"⚖️ الشركاء القانونيون",
		[
			("DocType", "Company Partner Legal Setup", "إعداد الشركاء القانوني"),
			("Page", "partner-legal-print-center", "طباعة المستندات القانونية"),
			("Report", "Partner Debt Statement", "كشف مديونية الشريك"),
			("Report", "Partner Contribution Report", "تقرير مساهمات الشركاء"),
			("Report", "Partner Loss Allocation Report", "توزيع خسائر الشركاء"),
			("Report", "Partner Recovery Report", "تقرير تحصيل الشركاء"),
			("Report", "Legal Claim Statement", "كشف المطالبات القانونية"),
			("Report", "Liquidation Historical Report", "التصفية التاريخية"),
		],
	),
	(
		"📒 دليل الحسابات",
		[
			("Page", "chart-of-accounts", "دليل الحسابات"),
			("DocType", "GL Account", "الحسابات العامة"),
			("DocType", "Chart of Account", "شجرة الدليل"),
			("DocType", "Account Type", "أنواع الحسابات"),
			("DocType", "CoA Settings", "إعدادات الترقيم"),
			("DocType", "COA Template", "قوالب الدليل"),
			("DocType", "Cost Center", "مراكز التكلفة"),
			("DocType", "Fiscal Year", "السنة المالية"),
			("DocType", "Currency Exchange Rate", "أسعار الصرف"),
		],
	),
	(
		"📒 القيود والتسويات",
		[
			("DocType", "Journal Entry", "قيود اليومية"),
			("DocType", "Payment Entry", "سندات الدفع والتحصيل"),
			("DocType", "Bank Reconciliation", "تسوية البنك"),
			("DocType", "Bank Statement Import", "استيراد كشوف البنك"),
			("DocType", "Intercompany Transaction", "معاملات بين الشركات"),
			("DocType", "Landed Cost Voucher", "سندات التكلفة المضافة"),
		],
	),
	(
		"💼 المبيعات والمشتريات",
		[
			("DocType", "Sales Invoice", "فواتير المبيعات"),
			("DocType", "Purchase Invoice", "فواتير المشتريات"),
			("DocType", "Sales Order", "أوامر البيع"),
			("DocType", "Sales Quotation", "عروض أسعار البيع"),
			("DocType", "Purchase Order", "أوامر الشراء"),
			("DocType", "Purchase Quotation", "عروض أسعار الشراء"),
			("DocType", "Purchase Request", "طلبات الشراء"),
			("DocType", "Purchase Receipt", "إشعارات استلام المشتريات"),
			("DocType", "Purchase Budget", "موازنات الشراء"),
			("DocType", "Purchase Approval Rule", "قواعد اعتماد المشتريات"),
			("DocType", "Customer", "العملاء"),
			("DocType", "Supplier", "الموردون"),
		],
	),
	(
		"🏦 البنوك والخزينة",
		[
			("DocType", "Bank Account", "الحسابات البنكية"),
			("DocType", "Treasury Account", "حسابات الخزينة"),
			("DocType", "Treasury Transfer", "تحويلات الخزينة"),
			("DocType", "Mode of Payment", "طرق الدفع"),
		],
	),
	(
		"📦 المخزون والتقييم",
		[
			("DocType", "Item", "الأصناف"),
			("DocType", "Warehouse", "المستودعات"),
		],
	),
	(
		"⚙️ الإعدادات والرقابة",
		[
			("DocType", "Budget", "الموازنات"),
			("DocType", "Approval Limit", "حدود الاعتماد"),
			("DocType", "Finance Posting Rule", "قواعد الترحيل المالي"),
			("DocType", "Account Mapping Profile", "ملفات ربط الحسابات"),
			("DocType", "Account Mapping Template", "قوالب ربط الحسابات"),
			("DocType", "Tax Rule", "القواعد الضريبية"),
			("DocType", "Tax Category", "الفئات الضريبية"),
			("DocType", "Company", "الشركات"),
			("DocType", "Branch", "الفروع"),
		],
	),
	(
		"📈 التقارير المالية",
		[
			("Report", "General Ledger", "دفتر الأستاذ العام"),
			("Report", "Trial Balance", "ميزان المراجعة"),
			("Report", "Adjusted Trial Balance", "ميزان المراجعة المعدّل"),
			("Report", "Profit and Loss Statement", "قائمة الدخل"),
			("Report", "Balance Sheet", "الميزانية العمومية"),
			("Report", "Statement of Changes in Equity", "التغيرات في حقوق الملكية"),
			("Report", "Consolidated Financial Statements", "القوائم المالية الموحدة"),
			("Report", "Notes to Financial Statements", "إيضاحات القوائم المالية"),
			("Report", "VAT Position", "المركز الضريبي"),
			("Report", "General Journal", "اليومية العامة"),
			("Report", "Intercompany Reconciliation", "تسوية بين الشركات"),
			("Report", "Financial KPI Summary", "الملخص المالي KPI"),
			("Report", "Budget vs Actual", "الميزانية مقابل الفعلي"),
			("Report", "Treasury Position", "المركز الخزيني"),
			("Report", "Cash Activity Summary", "ملخص حركة النقدية"),
			("Report", "Cash Flow Statement (Indirect)", "قائمة التدفقات النقدية"),
			("Report", "Receivables Aging", "أعمار الذمم المدينة"),
			("Report", "Payables Aging", "أعمار الذمم الدائنة"),
			("Report", "Receivables and DSO", "الذمم المدينة وDSO"),
			("Report", "Overdue Receivables", "الذمم المتأخرة"),
			("Report", "Customer Ledger", "كشف حساب العميل"),
			("Report", "Supplier Ledger", "كشف حساب المورد"),
			("Report", "Tax Configuration Summary", "ملخص الإعدادات الضريبية"),
			("Report", "Project Financial Statement", "القائمة المالية للمشروع"),
		],
	),
	(
		"🧾 تقارير المبيعات والمشتريات",
		[
			("Report", "Sales Register", "سجل المبيعات"),
			("Report", "Purchase Register", "سجل المشتريات"),
			("Report", "Sales by Customer", "المبيعات حسب العميل"),
			("Report", "Sales by Item", "المبيعات حسب الصنف"),
			("Report", "Sales by Country", "المبيعات حسب الدولة"),
			("Report", "Revenue Analysis", "تحليل الإيرادات"),
			("Report", "Sales Performance", "أداء المبيعات"),
			("Report", "ABC Analysis Report", "تحليل ABC"),
			("Report", "Purchase Cost Analysis", "تحليل تكلفة المشتريات"),
			("Report", "Purchase Delivery Performance", "أداء تسليم المشتريات"),
			("Report", "Purchase Quotation Comparison", "مقارنة عروض الشراء"),
			("Report", "Point of Sale Invoices", "فواتير نقاط البيع"),
			("Report", "Unbilled Sales Orders", "أوامر بيع غير مفوترة"),
			("Report", "Unbilled Purchase Orders", "أوامر شراء غير مفوترة"),
			("Report", "Open Purchase Order Lines", "بنود أوامر الشراء المفتوحة"),
		],
	),
	(
		"📦 تقارير المخزون",
		[
			("Report", "Inventory Valuation (GL)", "تقييم المخزون GL"),
			("Report", "Inventory Valuation Summary", "ملخص تقييم المخزون"),
			("Report", "Item Stock Balance", "أرصدة أصناف المخزون"),
			("Report", "Stock Ledger", "دفتر المخزون"),
			("Report", "Stock Balance", "أرصدة المخزون"),
			("Report", "Stock Summary", "ملخص المخزون"),
			("Report", "Stock Movement", "حركة المخزون"),
			("Report", "Stock Aging Report", "تقادم المخزون"),
			("Report", "Stock Voucher Register", "سجل سندات المخزون"),
			("Report", "Low Stock", "المخزون المنخفض"),
			("Report", "Dead Stock Report", "المخزون الراكد"),
			("Report", "Expiry Report", "تقرير انتهاء الصلاحية"),
			("Report", "Uninvoiced Goods Receipts", "استلامات غير مفوترة"),
			("Report", "Warehouse Transfer Report", "تقرير التحويلات المخزنية"),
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
