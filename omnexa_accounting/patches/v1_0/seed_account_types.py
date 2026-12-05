"""Seed ``Account Type`` records from the legacy GL Account Select options.

Creates one ``Account Type`` doc per legacy ``main_account_type`` /
``sub_account_type`` option value so the fields can migrate Select → Link
without breaking existing documents. Names match the legacy strings exactly,
keeping every stored value valid.
"""

from __future__ import annotations

import frappe

MAIN_TYPES = [
	"Assets", "Current Assets", "Non-Current Assets",
	"Liabilities", "Current Liabilities", "Non-Current Liabilities",
	"Equity", "Income", "Revenue", "Other Income",
	"Expenses", "Expense", "COGS", "Operating Expenses", "Other Expenses",
]

# sub option -> (parent main type, account_class)
_SUB_MAP = {
	# assets — current
	"Receivables": ("Current Assets", "Asset"), "Payables": ("Current Liabilities", "Liability"),
	"VAT": ("Current Liabilities", "Liability"), "Tax": ("Current Liabilities", "Liability"),
	"Cash": ("Current Assets", "Asset"), "Bank": ("Current Assets", "Asset"),
	"Trade Receivables": ("Current Assets", "Asset"), "Other Receivables": ("Current Assets", "Asset"),
	"Inventory": ("Current Assets", "Asset"), "Prepayments": ("Current Assets", "Asset"),
	"Input VAT Recoverable": ("Current Assets", "Asset"),
	# assets — non-current
	"Fixed Assets": ("Non-Current Assets", "Asset"), "PPE": ("Non-Current Assets", "Asset"),
	"Intangibles": ("Non-Current Assets", "Asset"), "Intangible": ("Non-Current Assets", "Asset"),
	"Intangible Assets": ("Non-Current Assets", "Asset"), "Investments": ("Non-Current Assets", "Asset"),
	"ROU Assets": ("Non-Current Assets", "Asset"),
	# liabilities
	"Trade Payables": ("Current Liabilities", "Liability"), "Accruals": ("Current Liabilities", "Liability"),
	"Output VAT Payable": ("Current Liabilities", "Liability"), "Payroll Liabilities": ("Current Liabilities", "Liability"),
	"Taxes & Zakat": ("Current Liabilities", "Liability"), "Customer Advances": ("Current Liabilities", "Liability"),
	"Deferred Revenue": ("Current Liabilities", "Liability"), "Deferred Income": ("Current Liabilities", "Liability"),
	"Unearned Revenue": ("Current Liabilities", "Liability"),
	"Leases": ("Non-Current Liabilities", "Liability"), "Borrowings": ("Non-Current Liabilities", "Liability"),
	"Lease Liabilities": ("Non-Current Liabilities", "Liability"), "Provisions": ("Non-Current Liabilities", "Liability"),
	# equity
	"Capital": ("Equity", "Equity"), "P&L Reserve": ("Equity", "Equity"), "P&L Reserves": ("Equity", "Equity"),
	"Retained Earnings": ("Equity", "Equity"), "Share Capital": ("Equity", "Equity"),
	# revenue / income
	"Sales Revenue": ("Revenue", "Revenue"), "Service Revenue": ("Revenue", "Revenue"),
	"Discounts & Returns": ("Revenue", "Revenue"), "Interest Income": ("Other Income", "Revenue"),
	"Other Non-Operating Income": ("Other Income", "Revenue"),
	# expenses
	"OPEX": ("Operating Expenses", "Expense"), "Payroll": ("Operating Expenses", "Expense"),
	"Direct Materials": ("COGS", "Expense"), "Direct Labor": ("COGS", "Expense"),
	"Manufacturing Overhead": ("COGS", "Expense"), "Selling Expenses": ("Operating Expenses", "Expense"),
	"General & Administrative": ("Operating Expenses", "Expense"), "Depreciation": ("Operating Expenses", "Expense"),
	"Amortization": ("Operating Expenses", "Expense"), "Finance Costs": ("Other Expenses", "Expense"),
	"Impairment & Provisions": ("Other Expenses", "Expense"), "Other Non-Operating Expenses": ("Other Expenses", "Expense"),
}

_CLASS_BY_MAIN = {
	"Assets": "Asset", "Current Assets": "Asset", "Non-Current Assets": "Asset",
	"Liabilities": "Liability", "Current Liabilities": "Liability", "Non-Current Liabilities": "Liability",
	"Equity": "Equity",
	"Income": "Revenue", "Revenue": "Revenue", "Other Income": "Revenue",
	"Expenses": "Expense", "Expense": "Expense", "COGS": "Expense",
	"Operating Expenses": "Expense", "Other Expenses": "Expense",
}

_AR_LABELS = {
	"Assets": "الأصول", "Current Assets": "الأصول المتداولة", "Non-Current Assets": "الأصول غير المتداولة",
	"Liabilities": "الخصوم", "Current Liabilities": "الخصوم المتداولة", "Non-Current Liabilities": "الخصوم غير المتداولة",
	"Equity": "حقوق الملكية", "Income": "الدخل", "Revenue": "الإيرادات", "Other Income": "إيرادات أخرى",
	"Expenses": "المصروفات", "Expense": "مصروف", "COGS": "تكلفة البضاعة المباعة",
	"Operating Expenses": "المصروفات التشغيلية", "Other Expenses": "مصروفات أخرى",
	"Cash": "النقدية", "Bank": "البنك", "Inventory": "المخزون", "Receivables": "الذمم المدينة",
	"Payables": "الذمم الدائنة", "VAT": "ضريبة القيمة المضافة", "Tax": "الضرائب",
	"Fixed Assets": "الأصول الثابتة", "PPE": "الممتلكات والآلات والمعدات",
	"Intangibles": "الأصول غير الملموسة", "Intangible": "غير ملموس", "Intangible Assets": "الأصول غير الملموسة",
	"Investments": "الاستثمارات", "ROU Assets": "أصول حق الاستخدام",
	"Trade Receivables": "ذمم تجارية مدينة", "Other Receivables": "ذمم مدينة أخرى",
	"Prepayments": "المدفوعات مقدماً", "Input VAT Recoverable": "ض.ق.م قابلة للاسترداد",
	"Trade Payables": "ذمم تجارية دائنة", "Accruals": "المستحقات", "Output VAT Payable": "ض.ق.م مستحقة الدفع",
	"Payroll Liabilities": "التزامات الرواتب", "Taxes & Zakat": "الضرائب والزكاة",
	"Customer Advances": "دفعات العملاء مقدماً", "Deferred Revenue": "الإيراد المؤجل",
	"Deferred Income": "الدخل المؤجل", "Unearned Revenue": "إيراد غير مكتسب",
	"Leases": "عقود الإيجار", "Borrowings": "الاقتراضات", "Lease Liabilities": "التزامات الإيجار",
	"Provisions": "المخصصات", "Capital": "رأس المال", "P&L Reserve": "احتياطي الأرباح والخسائر",
	"P&L Reserves": "احتياطيات الأرباح والخسائر", "Retained Earnings": "الأرباح المبقاة", "Share Capital": "رأس المال",
	"Sales Revenue": "إيرادات المبيعات", "Service Revenue": "إيرادات الخدمات",
	"Discounts & Returns": "الخصومات والمرتجعات", "Interest Income": "دخل الفوائد",
	"Other Non-Operating Income": "دخل غير تشغيلي آخر", "OPEX": "مصروفات تشغيلية",
	"Payroll": "الرواتب", "Direct Materials": "المواد المباشرة", "Direct Labor": "العمل المباشر",
	"Manufacturing Overhead": "التكاليف الصناعية غير المباشرة", "Selling Expenses": "مصروفات البيع",
	"General & Administrative": "المصروفات العمومية والإدارية", "Depreciation": "الإهلاك",
	"Amortization": "الإطفاء", "Finance Costs": "التكاليف التمويلية",
	"Impairment & Provisions": "الانخفاض في القيمة والمخصصات",
	"Other Non-Operating Expenses": "مصروفات غير تشغيلية أخرى", "Header": "ترويسة",
}


def _upsert(type_name: str, *, label_ar: str = "", account_class: str = "",
			parent_type: str = "", is_main: int = 0, seq: int = 0, is_active: int = 1,
			default_pl_bucket: str = "", default_cash_flow_section: str = "",
			default_working_capital_bucket: str = "") -> None:
	if frappe.db.exists("Account Type", type_name):
		return
	doc = frappe.get_doc(
		{
			"doctype": "Account Type",
			"type_name": type_name,
			"label_ar": label_ar or _AR_LABELS.get(type_name, ""),
			"account_class": account_class,
			"parent_type": parent_type or None,
			"is_main": is_main,
			"is_active": is_active,
			"seq": seq,
			"default_pl_bucket": default_pl_bucket or None,
			"default_cash_flow_section": default_cash_flow_section or None,
			"default_working_capital_bucket": default_working_capital_bucket or None,
		}
	)
	doc.insert(ignore_permissions=True)


def execute() -> dict:
	return seed_account_types()


def seed_account_types() -> dict:
	"""Create Account Type docs for every legacy Select option value."""
	if not frappe.db.exists("DocType", "Account Type"):
		return {"skipped": "Account Type doctype not migrated yet"}

	created = 0
	seq = 0
	for name in MAIN_TYPES:
		seq += 1
		before = frappe.db.count("Account Type")
		_upsert(
			name,
			account_class=_CLASS_BY_MAIN.get(name, ""),
			is_main=1,
			seq=seq,
		)
		created += frappe.db.count("Account Type") - before

	# Sub options that duplicate a main type name resolve to the main record.
	main_set = set(MAIN_TYPES)
	for sub in sorted(set(_SUB_MAP) | {"Header"}):
		if sub in main_set:
			continue
		seq += 1
		if sub == "Header":
			# Legacy marker for group/header accounts — keep resolvable but inactive.
			before = frappe.db.count("Account Type")
			_upsert(sub, label_ar="ترويسة", is_active=0, seq=seq)
		else:
			parent, klass = _SUB_MAP.get(sub, ("Expenses", "Expense"))
			before = frappe.db.count("Account Type")
			_upsert(sub, account_class=klass, parent_type=parent, seq=seq)
		created += frappe.db.count("Account Type") - before

	frappe.db.commit()
	return {"created": created, "total": frappe.db.count("Account Type")}
