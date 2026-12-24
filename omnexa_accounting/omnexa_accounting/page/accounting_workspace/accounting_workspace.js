frappe.pages["accounting-workspace"].on_page_load = function (wrapper) {
	var page = frappe.ui.make_app_page({
		parent: wrapper,
		title: LANG === "en" ? "Accounting Workspace" : "مساحة العمل المحاسبية",
		single_column: true,
	});

	var state = { section: "dashboard", company: null, ctx: null, branch: null, activity: null, period: "month", opsFilter: "" };

	var SECTIONS = {
		dashboard: { title: "لوحة التحكم", kind: "dashboard" },

		sinv: {
			title: "فواتير المبيعات",
			kind: "doctype",
			doctype: "Sales Invoice",
			fields: ["customer", "posting_date", "grand_total", "outstanding_amount", "workflow_state"],
		},
		sq: {
			title: "عروض أسعار المبيعات",
			kind: "doctype",
			doctype: "Sales Quotation",
			fields: ["customer", "transaction_date", "grand_total", "workflow_state"],
		},
		so: {
			title: "أوامر بيع المبيعات",
			kind: "doctype",
			doctype: "Sales Order",
			fields: ["customer", "transaction_date", "grand_total", "workflow_state"],
		},
		dn: {
			title: "أذونات التسليم",
			kind: "doctype",
			doctype: "Delivery Note",
			fields: ["customer", "transaction_date", "grand_total", "workflow_state"],
		},

		pinv: {
			title: "فواتير المشتريات",
			kind: "doctype",
			doctype: "Purchase Invoice",
			fields: ["supplier", "posting_date", "grand_total", "outstanding_amount", "workflow_state"],
		},
		pq: {
			title: "عروض أسعار المشتريات",
			kind: "doctype",
			doctype: "Purchase Quotation",
			fields: ["supplier", "quotation_date", "grand_total", "workflow_state"],
		},
		po: {
			title: "أوامر شراء",
			kind: "doctype",
			doctype: "Purchase Order",
			fields: ["supplier", "posting_date", "expected_delivery_date", "grand_total", "workflow_state"],
		},
		pr: {
			title: "إشعارات الاستلام",
			kind: "doctype",
			doctype: "Purchase Receipt",
			fields: ["supplier", "posting_date", "grand_total", "workflow_state"],
		},

		je: {
			title: "القيود اليومية",
			kind: "doctype",
			doctype: "Journal Entry",
			fields: ["entry_type", "posting_date", "reference", "is_opening", "workflow_state"],
		},
		pe: {
			title: "سندات الدفع والقبض",
			kind: "doctype",
			doctype: "Payment Entry",
			fields: ["party_type", "party", "posting_date", "paid_amount", "mode_of_payment", "workflow_state"],
		},

		item: {
			title: "الأصناف",
			kind: "doctype",
			doctype: "Item",
			fields: ["item_code", "item_name", "product_type", "stock_uom", "is_stock_item"],
		},
		warehouse: {
			title: "المستودعات",
			kind: "doctype",
			doctype: "Warehouse",
			fields: ["warehouse_name", "warehouse_type", "company", "branch", "disabled"],
		},
		stock: {
			title: "حركات المخزون",
			kind: "doctype",
			doctype: "Stock Entry",
			fields: ["purpose", "entry_type", "posting_date", "from_warehouse", "to_warehouse", "workflow_state"],
		},

		payroll: {
			title: "مسير الرواتب",
			kind: "doctype",
			doctype: "HR Payroll Entry",
			fields: ["employee", "payroll_month", "basic_salary", "net_pay", "status"],
		},
		salary: {
			title: "قسائم الرواتب",
			kind: "doctype",
			doctype: "HR Salary Slip",
			fields: ["employee_name", "period_start", "gross_pay", "net_pay", "posting_date"],
		},
		employee: {
			title: "الموظفون",
			kind: "doctype",
			doctype: "Employee",
			fields: ["employee_name", "department", "designation", "status", "date_of_joining"],
		},

		customer: {
			title: "العملاء",
			kind: "doctype",
			doctype: "Customer",
			fields: ["customer_name", "customer_type", "status", "company"],
		},
		supplier: {
			title: "الموردون",
			kind: "doctype",
			doctype: "Supplier",
			fields: ["supplier_name", "supplier_type", "status", "company"],
		},

		activity: {
			title: "الأنشطة",
			kind: "doctype",
			doctype: "Activity",
			fields: ["activity_name_en", "activity_code", "status"],
		},
		project: {
			title: "المشروعات",
			kind: "page",
			route: "project-control-center",
		},
		costcenter: {
			title: "مراكز التكلفة",
			kind: "doctype",
			doctype: "Cost Center",
			fields: ["cost_center_name", "company", "activity", "branch"],
		},
		budget: {
			title: "الميزانيات",
			kind: "doctype",
			doctype: "Budget",
			fields: ["title", "company", "activity", "from_date", "to_date"],
		},
		gl: {
			title: "دليل الحسابات",
			kind: "doctype",
			doctype: "Chart of Account",
			fields: ["account_name", "account_type", "company", "is_group"],
		},
		accttype: {
			title: "أنواع الحسابات",
			kind: "doctype",
			doctype: "Account Type",
			fields: ["type_name", "label_ar", "account_class", "is_main", "is_active"],
		},
		bank: {
			title: "الحسابات البنكية",
			kind: "doctype",
			doctype: "Bank Account",
			fields: ["account_title", "bank_name", "account_number", "gl_account", "currency"],
		},
		treasury: {
			title: "حسابات الخزينة",
			kind: "doctype",
			doctype: "Treasury Account",
			fields: ["treasury_name", "type", "status", "company", "currency"],
		},
		mop: {
			title: "طرق الدفع",
			kind: "doctype",
			doctype: "Mode of Payment",
			fields: ["mode_name", "company", "type"],
		},
		bankrec: {
			title: "التسويات البنكية",
			kind: "doctype",
			doctype: "Bank Reconciliation",
			fields: ["bank_account", "statement_date", "closing_balance_statement", "difference_amount", "status"],
		},
		bankimp: {
			title: "استيراد كشوف بنكية",
			kind: "doctype",
			doctype: "Bank Statement Import",
			fields: ["bank_account", "statement_date", "import_source", "status"],
		},
		taxcat: {
			title: "فئات الضرائب",
			kind: "doctype",
			doctype: "Tax Category",
			fields: ["title", "default_tax_treatment"],
		},
		taxrule: {
			title: "قواعد الضرائب",
			kind: "doctype",
			doctype: "Tax Rule",
			fields: ["title", "company", "tax_type", "rate", "valid_from", "valid_to"],
		},
		fiscal: {
			title: "السنوات المالية",
			kind: "doctype",
			doctype: "Fiscal Year",
			fields: ["title", "company", "year_start_date", "year_end_date"],
		},
		purchbudget: {
			title: "ميزانيات المشتريات",
			kind: "doctype",
			doctype: "Purchase Budget",
			fields: ["company", "branch", "fiscal_year", "is_active"],
		},
		landed: {
			title: "تكاليف الوصول",
			kind: "doctype",
			doctype: "Landed Cost Voucher",
			fields: ["company", "purchase_invoice", "posting_date", "total_charges"],
		},
		financing: {
			title: "أقساط التمويل",
			kind: "doctype",
			doctype: "Financing Repayment",
			fields: ["repayment_number", "settlement_type", "status", "total_amount", "posting_date"],
		},
		stockledger: {
			title: "حركة المخزون",
			kind: "doctype",
			doctype: "Stock Ledger Entry",
			fields: ["item", "warehouse", "qty_in", "qty_out", "posting_date", "voucher_type", "is_cancelled"],
		},
		einvoice: {
			title: "الفوترة الإلكترونية",
			kind: "doctype",
			doctype: "E Invoice Submission",
			fields: ["reference_doctype", "document_type", "operation", "status", "eta_uuid"],
		},

		auditfindings: {
			title: "حالات الرقابة",
			kind: "doctype",
			doctype: "Control Finding",
			fields: ["rule_key", "severity", "status", "document_name", "company", "amount"],
		},
		auditrules: {
			title: "قواعد الرقابة",
			kind: "doctype",
			doctype: "Audit Rule",
			fields: ["rule_name", "severity", "is_active", "last_run"],
		},

		rp_tb: { title: "ميزان المراجعة", kind: "report", report: "Trial Balance" },
		rp_gl: { title: "دفتر الأستاذ العام", kind: "report", report: "General Ledger" },
		rp_pl: { title: "قائمة الدخل", kind: "report", report: "Profit and Loss Statement" },
		rp_bs: { title: "الميزانية العمومية", kind: "report", report: "Balance Sheet" },
		rp_cf: { title: "قائمة التدفقات النقدية", kind: "report", report: "Cash Flow Statement (Indirect)" },
		rp_bva: { title: "الميزانية مقابل الفعلي", kind: "report", report: "Budget vs Actual" },
		rp_custled: { title: "أستاذ العملاء", kind: "report", report: "Customer Ledger" },
		rp_suppled: { title: "أستاذ الموردين", kind: "report", report: "Supplier Ledger" },
		rp_conled: { title: "أستاذ المقاولين", kind: "report", report: "Contractor Ledger" },
		rp_projfin: { title: "القوائم المالية للمشروع", kind: "report", report: "Project Financial Statement" },
		rp_vat: { title: "المركز الضريبي", kind: "report", report: "VAT Position" },
		rp_invval: { title: "تقييم المخزون", kind: "report", report: "Inventory Valuation (GL)" },
		rp_ar: { title: "أعمار ذمم العملاء", kind: "report", report: "Receivables Aging" },
		rp_ap: { title: "أعمار ذمم الموردين", kind: "report", report: "Payables Aging" },
		rp_overdue: { title: "ذمم متأخرة التحصيل", kind: "report", report: "Overdue Receivables" },
		rp_unbilled_so: { title: "أوامر بيع غير مفوترة", kind: "report", report: "Unbilled Sales Orders" },
		rp_unbilled_po: { title: "أوامر شراء غير مفوترة", kind: "report", report: "Unbilled Purchase Orders" },
		rp_uninvoiced_pr: { title: "استلامات غير مفوترة", kind: "report", report: "Uninvoiced Goods Receipts" },

		projwizard: { title: "معالج مشروع", kind: "page", route: "project-wizard" },
		projdash: { title: "لوحة المشروع", kind: "page", route: "project-dashboard" },
		finwizard: { title: "معالج المعاملات المالية", kind: "page", route: "finance-transaction-wizard" },
		invwizard: { title: "معالج الفواتير", kind: "page", route: "invoice-wizard" },
		setup: { title: "إعداد النشاط", kind: "setup" },
		periods: { title: "الفترات المحاسبية", kind: "periods" },
	};

	var NAV = [
		{ label: "الرئيسية", key: "dashboard" },
		{ header: "المبيعات" },
		{ label: "فواتير المبيعات", key: "sinv" },
		{ label: "عروض الأسعار", key: "sq" },
		{ label: "أوامر البيع", key: "so" },
		{ label: "أذونات التسليم", key: "dn" },
		{ header: "المشتريات" },
		{ label: "فواتير المشتريات", key: "pinv" },
		{ label: "عروض الأسعار", key: "pq" },
		{ label: "أوامر الشراء", key: "po" },
		{ label: "إشعارات الاستلام", key: "pr" },
		{ header: "الخزينة والقيود" },
		{ label: "القيود اليومية", key: "je" },
		{ label: "سندات الدفع والقبض", key: "pe" },
		{ label: "معالج المعاملات المالية", key: "finwizard" },
		{ label: "معالج الفواتير", key: "invwizard" },
		{ header: "البنوك والخزينة" },
		{ label: "الحسابات البنكية", key: "bank" },
		{ label: "حسابات الخزينة", key: "treasury" },
		{ label: "طرق الدفع", key: "mop" },
		{ label: "التسويات البنكية", key: "bankrec" },
		{ label: "استيراد كشوف بنكية", key: "bankimp" },
		{ header: "الضرائب والماليات" },
		{ label: "فئات الضرائب", key: "taxcat" },
		{ label: "قواعد الضرائب", key: "taxrule" },
		{ label: "السنوات المالية", key: "fiscal" },
		{ label: "ميزانيات المشتريات", key: "purchbudget" },
		{ label: "تكاليف الوصول", key: "landed" },
		{ label: "أقساط التمويل", key: "financing" },
		{ label: "حركة المخزون", key: "stockledger" },
		{ label: "الفوترة الإلكترونية", key: "einvoice" },
		{ label: "المركز الضريبي", key: "rp_vat" },
		{ header: "المخزون والأجور" },
		{ label: "الأصناف", key: "item" },
		{ label: "المستودعات", key: "warehouse" },
		{ label: "حركات المخزون", key: "stock" },
		{ label: "تقييم المخزون", key: "rp_invval" },
		{ label: "مسير الرواتب", key: "payroll" },
		{ label: "قسائم الرواتب", key: "salary" },
		{ label: "الموظفون", key: "employee" },
		{ header: "الأطراف" },
		{ label: "العملاء", key: "customer" },
		{ label: "الموردون", key: "supplier" },
		{ header: "الأبعاد والحسابات" },
		{ label: "الأنشطة", key: "activity" },
		{ label: "المشروعات", key: "project" },
		{ label: "معالج مشروع", key: "projwizard" },
		{ label: "لوحة المشروع", key: "projdash" },
		{ label: "مراكز التكلفة", key: "costcenter" },
		{ label: "الميزانيات", key: "budget" },
		{ label: "دليل الحسابات", key: "gl" },
		{ label: "أنواع الحسابات", key: "accttype" },
		{ header: "الرقابة والتدقيق" },
		{ label: "حالات الرقابة", key: "auditfindings" },
		{ label: "قواعد الرقابة", key: "auditrules" },
		{ label: "الفترات المحاسبية", key: "periods" },
		{ header: "القوائم المالية" },
		{ label: "قائمة الدخل", key: "rp_pl" },
		{ label: "الميزانية العمومية", key: "rp_bs" },
		{ label: "التدفقات النقدية", key: "rp_cf" },
		{ label: "الميزانية مقابل الفعلي", key: "rp_bva" },
		{ header: "دفاتر الأستاذ" },
		{ label: "أستاذ العملاء", key: "rp_custled" },
		{ label: "أستاذ الموردين", key: "rp_suppled" },
		{ label: "أستاذ المقاولين", key: "rp_conled" },
		{ label: "القوائم المالية للمشروع", key: "rp_projfin" },
		{ header: "التقارير" },
		{ label: "ميزان المراجعة", key: "rp_tb" },
		{ label: "دفتر الأستاذ العام", key: "rp_gl" },
		{ label: "ذمم العملاء", key: "rp_ar" },
		{ label: "ذمم الموردين", key: "rp_ap" },
		{ label: "ذمم متأخرة التحصيل", key: "rp_overdue" },
		{ label: "أوامر بيع غير مفوترة", key: "rp_unbilled_so" },
		{ label: "أوامر شراء غير مفوترة", key: "rp_unbilled_po" },
		{ label: "استلامات غير مفوترة", key: "rp_uninvoiced_pr" },
		{ header: "الإعداد" },
		{ label: "معالج إعداد النشاط", key: "setup" },
	];

	// Payroll/salary sections are HR-confidential — visible only to HR roles,
	// system managers and administrators. Accountants keep full GL access
	// without seeing compensation data.
	var HR_ONLY_KEYS = { payroll: 1, salary: 1 };
	var canSeePayroll = (frappe.user_roles || []).some(function (r) {
		return ["System Manager", "HR Manager", "HR User", "Administrator"].indexOf(r) !== -1;
	});
	function navVisible(item) {
		return item.header || !HR_ONLY_KEYS[item.key] || canSeePayroll;
	}
	NAV = NAV.filter(navVisible);

	// key → {label, group} for the breadcrumb bar
	var NAV_META = {};
	(function () {
		var grp = "";
		NAV.forEach(function (it) {
			if (it.header) { grp = it.header; return; }
			NAV_META[it.key] = { label: it.label, group: grp };
		});
	})();
	function updateCrumb(key) {
		if (key === "dashboard") {
			crumbBar.text(tx("الرئيسية"));
			return;
		}
		var m = NAV_META[key];
		var parts = [tx("الرئيسية")];
		if (m && m.group) parts.push(tx(m.group));
		if (m) parts.push(tx(m.label));
		var sep = '<span style="margin:0 8px;color:#cbd5e1">/</span>';
		crumbBar.html(parts.map(function (p) { return "<span>" + esc(p) + "</span>"; }).join(sep));
	}

	// ---------- i18n (system language: frappe.boot.lang) ----------

	var LANG = (frappe.boot && frappe.boot.lang) === "en" ? "en" : "ar";
	function L(ar, en) { return LANG === "en" ? en : ar; }

	// Arabic-source → English dictionary for plain UI strings (nav, sections, tables).
	var EN = {
		"مساحة العمل المحاسبية": "Accounting Workspace",
		"الرئيسية": "Home",
		"المبيعات": "Sales", "المشتريات": "Purchases",
		"الخزينة والقيود": "Treasury & Entries", "البنوك والخزينة": "Banks & Treasury",
		"الضرائب والماليات": "Taxes & Finance", "المخزون والأجور": "Stock & Payroll",
		"الأطراف": "Parties", "الأبعاد والحسابات": "Dimensions & Accounts",
		"الرقابة والتدقيق": "Controls & Audit", "التقارير": "Reports", "الإعداد": "Setup",
		"لوحة التحكم": "Dashboard",
		"فواتير المبيعات": "Sales Invoices", "عروض أسعار المبيعات": "Sales Quotations",
		"أوامر بيع المبيعات": "Sales Orders", "أوامر البيع": "Sales Orders",
		"أذونات التسليم": "Delivery Notes",
		"فواتير المشتريات": "Purchase Invoices", "عروض أسعار المشتريات": "Purchase Quotations",
		"عروض الأسعار": "Quotations", "أوامر شراء": "Purchase Orders", "أوامر الشراء": "Purchase Orders",
		"إشعارات الاستلام": "Purchase Receipts",
		"القيود اليومية": "Journal Entries", "سندات الدفع والقبض": "Payment Entries",
		"معالج المعاملات المالية": "Finance Transaction Wizard", "معالج الفواتير": "Invoice Wizard",
		"الأصناف": "Items", "المستودعات": "Warehouses",
		"حركة المخزون": "Stock Movements", "حركات المخزون": "Stock Entries",
		"مسير الرواتب": "Payroll Entry", "قسائم الرواتب": "Salary Slips", "الموظفون": "Employees",
		"العملاء": "Customers", "الموردون": "Suppliers", "ذمم العملاء": "Receivables", "ذمم الموردين": "Payables",
		"الأنشطة": "Activities", "المشروعات": "Projects", "مراكز التكلفة": "Cost Centers",
		"الميزانيات": "Budgets", "دليل الحسابات": "Chart of Accounts", "أنواع الحسابات": "Account Types",
		"الحسابات البنكية": "Bank Accounts", "حسابات الخزينة": "Treasury Accounts",
		"طرق الدفع": "Modes of Payment", "التسويات البنكية": "Bank Reconciliation",
		"استيراد كشوف بنكية": "Bank Statement Import", "فئات الضرائب": "Tax Categories",
		"قواعد الضرائب": "Tax Rules", "السنوات المالية": "Fiscal Years",
		"ميزانيات المشتريات": "Purchase Budgets", "تكاليف الوصول": "Landed Costs",
		"أقساط التمويل": "Financing Repayments", "الفوترة الإلكترونية": "E-Invoicing",
		"حالات الرقابة": "Control Findings", "قواعد الرقابة": "Audit Rules",
		"ميزان المراجعة": "Trial Balance", "دفتر الأستاذ العام": "General Ledger",
		"أعمار ذمم العملاء": "Receivables Aging", "أعمار ذمم الموردين": "Payables Aging",
		"ذمم متأخرة التحصيل": "Overdue Receivables",
		"أوامر بيع غير مفوترة": "Unbilled Sales Orders", "أوامر شراء غير مفوترة": "Unbilled Purchase Orders",
		"استلامات غير مفوترة": "Uninvoiced Receipts",
		"معالج مشروع": "Project Wizard", "لوحة المشروع": "Project Dashboard",
		"مركز تحكم المشروع": "Project Control Center",
		"إعداد النشاط": "Activity Setup", "معالج إعداد النشاط": "Activity Setup Wizard",
		// command center
		"مركز القيادة المحاسبي": "Accounting Command Center",
		"هذا الشهر": "This Month", "هذا الربع": "This Quarter", "هذه السنة": "This Year",
		"كل الفترات": "All Periods", "الفترة": "Period",
		"التنبيهات والإجراءات المطلوبة": "Alerts & Required Actions",
		"التحليل المالي للمشروعات": "Project Financial Analysis",
		"الإيرادات مقابل المصروفات (6 أشهر)": "Revenue vs Expenses (6 months)",
		"حركة النقدية — مقبوضات ومدفوعات (6 أشهر)": "Cash Movement — Receipts vs Payments (6 months)",
		"حركة القيود — عدد القيود وقيمتها (6 أشهر)": "Journal Activity — Entry Count & Value (6 months)",
		"مقبوضات": "Receipts", "مدفوعات": "Payments",
		"عدد القيود": "Entry Count", "قيمة القيود": "Entry Value",
		"أعلى المصروفات": "Top Expenses", "إدارة المخزون": "Inventory Management",
		"أحدث العمليات": "Recent Operations", "الإجراءات السريعة": "Quick Actions",
		"التقارير والتحليلات": "Reports & Analytics",
		"لا توجد بيانات مشروعات": "No project data",
		"لا توجد مصروفات في الفترة": "No expenses in this period",
		"لا توجد عمليات مطابقة": "No matching operations",
		"جارٍ تحميل مركز القيادة المحاسبي…": "Loading the accounting command center…",
		"جارٍ التحميل…": "Loading…", "لا توجد سجلات": "No records",
		"تعذر تحميل السجلات: ": "Could not load records: ",
		"خطأ في تعريف النوع: ": "DocType definition error: ", "خطأ: ": "Error: ",
		"+ جديد": "+ New", "عرض الكل": "View All", "الاسم": "Name", "آخر تعديل": "Last Modified",
		"يفتح التقرير الكامل في وحدة التقارير.": "Opens the full report in the reporting module.",
		"فتح التقرير": "Open Report", "رجوع": "Back",
		"يفتح في صفحة مستقلة داخل النظام.": "Opens in a standalone page inside the system.",
		"فتح": "Open", "فتح المعالج": "Open Wizard",
		"يحدد نشاط الشركة (صحة/تعليم/إنشاءات/خدمات...) ويفعّل الحقول والاقتراحات المناسبة.":
			"Sets the company activity (health/education/construction/services...) and enables the appropriate fields and suggestions.",
		"انتهت مهلة الطلب: ": "Request timed out: ", "فشل الطلب: ": "Request failed: ",
		"تعذر الحذف": "Delete failed",
		// ops table
		"التاريخ": "Date", "النوع": "Type", "المرجع": "Reference", "المشروع": "Project",
		"الطرف": "Party", "المبلغ": "Amount", "الحالة": "Status", "المستخدم": "User",
		"بحث في العمليات (رقم، طرف، مشروع، مستخدم)…": "Search operations (number, party, project, user)…",
		"قيد يومية": "Journal Entry", "فاتورة مبيعات": "Sales Invoice",
		"فاتورة مشتريات": "Purchase Invoice", "سند دفع/قبض": "Payment Entry",
		"حركة مخزون": "Stock Entry", "إذن تسليم": "Delivery Note", "إشعار استلام": "Purchase Receipt",
		// projects table
		"الحالة": "Status", "التقدم": "Progress", "قيمة العقد": "Contract Value",
		"الميزانية": "Budget", "الإيرادات": "Revenue", "المصروفات": "Expenses",
		"صافي الربح": "Net Profit", "استهلاك الميزانية": "Budget Used",
		// inventory panel
		"قيمة المخزون": "Inventory Value", "أصناف برصيد": "Items in Stock",
		"وارد الفترة": "Qty In", "منصرف الفترة": "Qty Out", "تحويلات مخزنية": "Stock Transfers",
		"المستودع": "Warehouse", "القيمة": "Value", "الأصناف": "Items",
		"أصناف تحت حد الطلب": "Items Below Reorder Level",
		"أصناف راكدة (90+ يوم)": "Dead Stock (90+ days)", "أحدث حركات المخزون": "Latest Stock Movements",
		"الصنف": "Item", "الوارد": "In", "المنصرف": "Out", "المستند": "Document",
		// quick actions
		"العمليات المالية": "Financial Operations", "سند قبض": "Receipt Voucher",
		"سند صرف": "Payment Voucher", "التسويات البنكية": "Bank Reconciliation",
		"استيراد كشف بنكي": "Bank Statement Import", "عمليات المخازن": "Warehouse Operations",
		"إذن استلام": "Goods Receipt", "إذن صرف": "Delivery Note", "تحويل مخزني": "Stock Transfer",
		"طلب شراء": "Purchase Order", "جرد مخزني": "Stock Reconciliation",
		"عمليات المشروعات": "Project Operations", "فتح مشروع": "New Project",
		"المشروعات": "Projects", "تكلفة المشروع": "Project Cost", "ربحية المشروع": "Project Profitability",
		// report categories
		"القوائم والتقارير المالية": "Financial Statements & Reports",
		"الذمم والحسابات": "Receivables & Accounts", "المبيعات والمشتريات": "Sales & Purchasing",
		"المخزون": "Inventory", "خطأ:": "Error:",
		// misc
		"السابق: ": "Prev: ", "رصيد حالي": "Current balance",
		"الإيرادات": "Revenue", "المصروفات": "Expenses",
		"معتمد": "Submitted", "مسودة": "Draft", "ملغي": "Cancelled",
		"مكتمل": "Completed", "قيد الانتظار": "Pending", "معلق": "On Hold",
		"كل الفروع": "All Branches",
		"ابحث في الأقسام…": "Search sections…", "لا توجد سجلات بعد.": "No records yet.",
		"+ إنشاء أول سجل": "+ Create first record", "إرشاد:": "Tip:",
		"إجمالي السجلات: ": "Total records: ", "جارٍ تحميل المعاينة…": "Loading preview…",
		"لا توجد بيانات للمعاينة.": "No data for preview.", "فتح التقرير الكامل": "Open Full Report",
		"يفتح التقرير الكامل في وحدة التقارير — بعض التقارير تتطلب تحديد فلاتر أولاً.":
			"Opens the full report in the reporting module — some reports require filters first.",
		"بحث في السجلات…": "Search records…", "لا توجد نتائج مطابقة.": "No matching results.",
		"إجراءات": "Actions", "اعتماد": "Submit", "إلغاء": "Cancel",
		"طباعة": "Print",
		"تعذر تنفيذ الإجراء": "Action failed",
	};
	function tx(s) { return LANG === "en" ? (EN[s] || s) : s; }

	// ---------- beginner guidance ----------

	var SALES_FLOW = L(
		"سلسلة المبيعات: عرض سعر ← أمر بيع ← إذن تسليم ← فاتورة مبيعات ← سند قبض",
		"Sales chain: Quotation → Sales Order → Delivery Note → Invoice → Receipt"
	);
	var PURCH_FLOW = L(
		"سلسلة المشتريات: عرض سعر ← أمر شراء ← إشعار استلام ← فاتورة مشتريات ← سند دفع",
		"Purchasing chain: Quotation → Purchase Order → Receipt → Invoice → Payment"
	);
	var HELP = {
		sinv: { desc: L("فاتورة مبيعات للعميل — المعتمد منها يُرحّل الإيراد وينشئ ذمة مدينة على العميل.", "Customer sales invoice — submitted ones post revenue and create a receivable."), flow: SALES_FLOW },
		sq: { desc: L("عرض سعر أولي للعميل — لا يُرحّل أي حسابات. حوّله لأمر بيع عند موافقة العميل.", "Initial customer quote — posts no accounting. Convert to a Sales Order on customer approval."), flow: SALES_FLOW },
		so: { desc: L("أمر بيع مؤكد من العميل — تلتزم به الكميات والأسعار قبل التسليم والفوترة.", "Confirmed customer order — commits quantities and prices before delivery and billing."), flow: SALES_FLOW },
		dn: { desc: L("إذن تسليم — يخصم الكميات من المخزون عند اعتماد المستودع للتسليم.", "Delivery note — deducts quantities from stock once the warehouse submits it."), flow: SALES_FLOW },
		pinv: { desc: L("فاتورة مشتريات من المورد — المعتمد منها يُرحّل المصروف/الأصل وينشئ ذمة دائنة.", "Supplier purchase invoice — submitted ones post expense/asset and create a payable."), flow: PURCH_FLOW },
		pq: { desc: L("طلب عرض سعر من الموردين — لا يُرحّل حسابات.", "Request for supplier quotations — posts no accounting."), flow: PURCH_FLOW },
		po: { desc: L("أمر شراء مؤكد للمورد — المرجع الذي تُقاس عليه الاستلامات والفواتير.", "Confirmed purchase order — the reference receipts and invoices are measured against."), flow: PURCH_FLOW },
		pr: { desc: L("إشعار استلام بضاعة — يزيد رصيد المخزون وقد يُستخدم لاحقاً في فاتورة المشتريات.", "Goods receipt — increases stock and can later feed the purchase invoice."), flow: PURCH_FLOW },
		je: { desc: L("قيد يومية يدوي — للتصحيحات والقيود غير المرتبطة بمستند. مسودة ← Submit للاعتماد.", "Manual journal entry — for corrections and entries not tied to a document. Draft → Submit to post."), flow: L("بعد الاعتماد يدخل القيد في ميزان المراجعة والقوائم المالية فوراً.", "Once submitted, the entry flows into the Trial Balance and financial statements immediately.") },
		pe: { desc: L("سند قبض أو دفع — يسوّي ذمم عميل/مورد ويرحّل حركة نقدية أو بنكية.", "Receipt or payment voucher — settles a party balance and posts a cash/bank movement."), flow: L("أنواعه: Receive (قبض من عميل) أو Pay (دفع لمورد/مصروف).", "Types: Receive (from a customer) or Pay (to a supplier/expense).") },
		finwizard: { desc: L("معالج ينشئ مستند القبض/الدفع الصحيح حسب الحالة — فاتورة، سلفة، مصروف، أو دفعة مقدمة.", "Wizard that creates the right receipt/payment document for the case — invoice, advance, expense, or prepayment."), flow: L("اختر نوع العملية ← حدد الطرف والمبلغ ← راجع القيد الناتج ← اعتماد.", "Pick the operation → set party & amount → review the resulting entry → submit.") },
		invwizard: { desc: L("معالج فاتورة خطوة بخطوة — مناسب للمبتدئين لإنشاء فاتورة مبيعات أو مشتريات سليمة.", "Step-by-step invoice wizard — beginner-friendly way to create a clean sales or purchase invoice.") },
		bank: { desc: L("الحسابات البنكية المرتبطة بدليل الحسابات — تُستخدم في سندات الدفع والقبض والتسويات.", "Bank accounts linked to the chart of accounts — used by payment entries and reconciliation."), flow: L("قبل الاستخدام: أنشئ الحساب البنكي ← اربطه بحساب GL ← عرّف طريقة الدفع.", "Before use: create the bank account → link its GL account → define the mode of payment.") },
		treasury: { desc: L("حسابات الخزينة للنقدية الداخلية — بديل عن البنوك للمبالغ الصغيرة.", "Internal cash accounts — alternative to banks for small amounts."), flow: L("الفرق عن البنك: لا توجد كشوف حسابات بنكية — الرصيد يُدار يدوياً.", "Unlike banks: no statements — the balance is managed manually.") },
		mop: { desc: L("طرق الدفع المتاحة (نقدي، تحويل، شيك...) — تُختار في سندات القبض والصرف.", "Available payment methods (cash, transfer, cheque...) — chosen on receipt/payment entries."), flow: L("أنشئ طريقة دفع لكل وسيلة فعلية تستخدمها الشركة.", "Create one mode of payment per method your company actually uses.") },
		bankrec: { desc: L("تسوية أرصدة كشف البنك مع دفاتر النظام — تُظهر الفروق غير المطابقة.", "Reconcile bank statement balances against the books — surfaces unmatched differences."), flow: L("استورد الكشف ← طابق الحركات ← اعتمد التسوية ← الفرق يجب أن يصبح صفراً.", "Import the statement → match movements → submit → the difference must reach zero.") },
		bankimp: { desc: L("استيراد كشوف حساب بنكي من ملف — خطوة أولى قبل التسوية البنكية.", "Import a bank statement file — the first step before bank reconciliation."), flow: L("الملف ← تحقق من الحركات المستوردة ← انتقل للتسوية البنكية.", "File → verify imported rows → move to Bank Reconciliation.") },
		taxcat: { desc: L("فئات ضريبية جاهزة (معفى/خاضع/صفرية) تُستخدم في قواعد الضرائب.", "Ready tax treatments (exempt/taxable/zero-rated) used by tax rules."), flow: L("عادة لا تحتاج إنشاء — عدّل القواعد فقط عند تغيّر النظام الضريبي.", "Usually nothing to create — only adjust rules when the tax regime changes.") },
		taxrule: { desc: L("قواعد حساب الضريبة على الفواتير — النسبة، السريان، ونوع الضريبة.", "Invoice tax calculation rules — rate, validity window, tax type."), flow: L("لكل شركة قاعدة — مثال: ض.ق.م 14% سارية من تاريخ التفعيل.", "One rule per company — e.g. 14% VAT effective from activation date.") },
		fiscal: { desc: L("السنوات المالية وفتراتها — القفل يمنع الترحيل على فترة مغلقة.", "Fiscal years and their periods — closing a period blocks new postings to it."), flow: L("أنشئ سنة مالية ← عرّف 12 فترة ← أغلق الفترة بعد المراجعة.", "Create a fiscal year → define 12 periods → close each after review.") },
		purchbudget: { desc: L("ميزانيات المشتريات لكل فرع/نشاط — مرجع رقابي للمشتريات.", "Purchase budgets per branch/activity — a control reference for buying."), flow: L("تُقارن بالمشتريات الفعلية في تقارير الرقابة.", "Compared against actual purchases in control reports.") },
		landed: { desc: L("تكاليف الوصول (شحن/جمارك/تأمين) تُوزع على بنود الفاتورة لتكلفة المخزون الحقيقية.", "Landed costs (freight/customs/insurance) allocated onto invoice lines for true stock cost."), flow: L("فاتورة مشتريات ← قسّط التكاليف على البنود ← يؤثر على تقييم المخزون.", "Purchase invoice → allocate charges to lines → affects inventory valuation.") },
		financing: { desc: L("أقساط تمويل الأصول — جدول سداد مرتبط بأصل أو التزام تمويلي.", "Asset financing installments — a repayment schedule tied to an asset or financing liability."), flow: L("يُنشأ من مستند التمويل ← تُرحّل الأقساط كقيود دفع.", "Created from the financing document → installments post as payment entries.") },
		stockledger: { desc: L("حركة المخزون اليومية — وارد/منصرف لكل صنف ومستودع مع المرجع.", "Daily stock movements — in/out per item & warehouse with the source document."), flow: L("للقراءة فقط — التصحيح يكون بمستند عكسي وليس تعديلاً مباشراً.", "Read-only — correct via a reversal document, never by editing.") },
		einvoice: { desc: L("حالات إرسال الفواتير للمنظومة الإلكترونية (مصلحة الضرائب) — UUID والحالة.", "E-invoice submission status to the tax authority — UUID and state."), flow: L("الفاتورة المعتمدة تُرسل تلقائياً أو يدوياً ← تابع الحالة هنا.", "Submitted invoices send automatically or manually — track status here.") },
		item: { desc: L("بطاقة الصنف — السعر، وحدة القياس، المخزون، والحد الأدنى لإعادة الطلب.", "Item master — price, UOM, stock settings, reorder level."), flow: L("أنشئ الصنف ← اربطه بحساب إيراد/مصروف ← حدد المستودع الافتراضي.", "Create the item → link revenue/expense account → set default warehouse.") },
		warehouse: { desc: L("المستودعات ومواقع التخزين — كل حركة مخزون تتم داخل مستودع.", "Warehouses and storage locations — every stock movement happens inside one."), flow: L("أنشئ مستودعاً لكل موقع فعلي ← الفرع الرئيسي عادةً SM-HO.", "Create one per physical location — usually the head-office branch.") },
		stock: { desc: L("حركات المخزون (استلام/صرف/تحويل/جرد) — تُنشئ قيوداً محاسبية تلقائياً.", "Stock entries (receipt/issue/transfer/reconciliation) — auto-create accounting entries."), flow: L("نوع الحركة يحدد الأثر: تحويل بين مستودعات لا يؤثر على الحسابات.", "Entry type decides impact: warehouse-to-warehouse transfer has no GL effect.") },
		payroll: { desc: L("مسير رواتب دورة كاملة — حضور وخصومات وأقساط ← قسائم ← قيد محاسبي.", "Full payroll cycle — attendance & deductions → salary slips → accounting entry."), flow: L("جهّز الموظفين ← أنشئ مسير ← راجع القسائم ← اعتمده للترحيل.", "Prepare employees → create entry → review slips → submit to post.") },
		salary: { desc: L("قسائم الرواتب الناتجة عن مسير الرواتب — كل قسيمة مرتبطة بموظف.", "Salary slips produced by a payroll entry — each linked to an employee."), flow: L("تُنشأ تلقائياً — لا تنشئها يدوياً إلا للحالات الخاصة.", "Auto-created — create manually only for special cases.") },
		employee: { desc: L("بطاقة الموظف — البيانات الوظيفية والرواتب والإجازات.", "Employee master — job, payroll and leave data."), flow: L("أنشئ الموظف ← حدد الفرع/القسم/المدير ← فعّل حسابه الوظيفي.", "Create the employee → set branch/department/manager → activate payroll account.") },
		customer: { desc: L("بطاقة العميل — بيانات التواصل، حدود الائتمان، وربط حساب ذمم العملاء.", "Customer master — contact data, credit limit, receivable account link."), flow: L("أنشئ العميل ← حد ائتمان ← الفواتير تُنشأ باسمه مباشرة.", "Create the customer → set credit limit → invoices are raised against it.") },
		supplier: { desc: L("بطاقة المورد — بيانات التواصل، شروط الدفع، وربط حساب ذمم الموردين.", "Supplier master — contact data, payment terms, payable account link."), flow: L("أنشئ المورد ← شروط الدفع ← أوامر الشراء تُنشأ باسمه.", "Create the supplier → set payment terms → POs are raised against it.") },
		activity: { desc: L("الأنشطة التجارية (صحة/تعليم/إنشاءات...) — بُعد تحليلي يوسم كل المستندات.", "Business activities (health/education/construction...) — an analytical dimension tagging every document."), flow: L("يُختار من الشريط العلوي ← يفلتر كل شاشات مساحة العمل.", "Pick it from the top bar — it filters every workspace screen.") },
		project: { desc: L("مركز تحكم المشروع — العقد، BOQ، المستخلصات، الموارد، والتقارير المالية.", "Project control center — contract, BOQ, IPCs, resources, financial reports."), flow: L("يفتح في صفحة مستقلة — ابدأ من معالج المشروع لمشروع جديد.", "Opens a standalone page — use the Project Wizard for a new project.") },
		costcenter: { desc: L("مراكز التكلفة — بُعد تحليلي لتجميع المصروفات (إدارات/مشاريع/فروع).", "Cost centers — analytical dimension grouping expenses (departments/projects/branches)."), flow: L("أنشئ مركز تكلفة لكل إدارة أو موقع إنفاق مستقل.", "Create one per department or independent spending location.") },
		budget: { desc: L("الميزانيات السنوية — مقارنة الفعلي بالمخطط في تقرير Budget vs Actual.", "Annual budgets — actual vs plan compared in the Budget vs Actual report."), flow: L("أنشئ ميزانية للفترة ← حدد الحسابات/مراكز التكلفة ← قارن دورياً.", "Create a budget for the period → pick accounts/cost centers → compare periodically.") },
		gl: { desc: L("دليل الحسابات — كل قيد يرحّل على حسابات هنا. المجموعات لا تستقبل قيوداً.", "Chart of accounts — every entry posts to accounts here. Groups never take entries."), flow: L("الحسابات الطرفية فقط تُستخدم في القيود — لا تغيّر الحسابات التي لها حركات.", "Only leaf accounts are used in entries — don't rename accounts that have movements.") },
		accttype: { desc: L("تصنيفات الحسابات (أصول/خصوم/إيرادات/مصروفات) — تحدد التقارير التي يظهر فيها الحساب.", "Account classifications (asset/liability/revenue/expense) — decide which reports show the account."), flow: L("إعداد نادراً ما يتغير — راجعته مع المحاسب الأول.", "Rarely changes — review with the chief accountant.") },
		auditfindings: { desc: L("نتائج قواعد الرقابة الآلية — كل حالة تشير لمستند يحتاج مراجعة.", "Automated control-rule findings — each points to a document needing review."), flow: L("افتح الحالة ← راجع المستند ← علّمها محلولة أو أنشئ إجراء تصحيحي.", "Open the finding → review the document → mark resolved or create a corrective action.") },
		auditrules: { desc: L("قواعد الرقابة الدورية — تفحص القيود والفواتير وتنتج حالات تلقائياً.", "Periodic control rules — scan entries & invoices and auto-produce findings."), flow: L("فعّل القاعدة ← جدولة تشغيلها ← راجع النتائج في حالات الرقابة.", "Activate the rule → schedule its run → review output in Control Findings.") },
		periods: { desc: L("الفترات المحاسبية وسنة إقفالها — الفترة المقفلة تمنع أي ترحيل جديد.", "Accounting periods and their closing — a closed period blocks all new postings."), flow: L("أقفل فترة فقط بعد إقفال ميزان المراجعة والمراجعة الشهرية.", "Close a period only after the trial balance ties out and monthly review is done.") },
		projwizard: { desc: L("معالج إنشاء مشروع — يجهّز العقد والـBOQ والميزانية والموارد خطوة بخطوة.", "Project creation wizard — sets up contract, BOQ, budget and resources step by step."), flow: L("اسم المشروع ← العقد ← بنود BOQ ← الفريق ← اعتماد.", "Project name → contract → BOQ lines → team → submit.") },
		projdash: { desc: L("لوحة متابعة المشروع — مؤشرات سريعة للتقدم والتكلفة والربحية.", "Project monitoring dashboard — quick KPIs for progress, cost and profitability."), flow: L("تُحدَّث من المستندات — لا تُدخل بيانات يدوياً.", "Updated from documents — never entered manually.") },
	};

	function sectionHelpHtml(key) {
		var h = HELP[key];
		if (!h) return "";
		var html = '<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:10px 14px;margin:0 0 14px;font-size:12px;line-height:1.7">' +
			'<div style="color:#92400e"><span class="fa fa-lightbulb-o"></span> <b>' + esc(tx("إرشاد:")) + "</b> " + esc(h.desc) + "</div>";
		if (h.flow) {
			html += '<div style="color:#78350f;margin-top:4px"><span class="fa fa-arrow-right"></span> ' + esc(h.flow) + "</div>";
		}
		return html + "</div>";
	}

	function loadChecklist() {
		if (localStorage.getItem("aws_beginner_hide") === "1") return;
		callAPI("omnexa_accounting.accounting_workspace_api.get_beginner_checklist", {}).then(function (cl) {
			cl = cl || {};
			var steps = [
				{ label: L("سنة مالية معتمدة", "Fiscal year set"), done: (cl.fiscal_years || 0) > 0, key: "fiscal" },
				{ label: L("دليل حسابات جاهز", "Chart of accounts ready"), done: (cl.accounts || 0) > 0, key: "gl" },
				{ label: L("العملاء والموردون", "Customers & suppliers"), done: (cl.customers || 0) > 0 && (cl.suppliers || 0) > 0, key: "customer" },
				{ label: L("الأصناف والمستودعات", "Items & warehouses"), done: (cl.items || 0) > 0 && (cl.warehouses || 0) > 0, key: "item" },
				{ label: L("أول فاتورة مبيعات معتمدة", "First submitted sales invoice"), done: (cl.si_submitted || 0) > 0, key: "sinv" },
				{ label: L("أول سند قبض/دفع", "First payment entry"), done: (cl.pe_submitted || 0) > 0, key: "pe" },
				{ label: L("قيد يومية معتمد", "First journal entry"), done: (cl.je_submitted || 0) > 0, key: "je" },
			];
			var done = steps.filter(function (s) { return s.done; }).length;
			var pct = Math.round((done / steps.length) * 100);
			var html = '<div class="aws-cc-card aws-beginner" style="margin-bottom:16px;border-right:4px solid #2563eb">' +
				'<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">' +
				'<div><b style="font-size:14px">' + esc(L("دليل البداية — محاسب جديد", "Getting Started — New Accountant")) + "</b>" +
				'<span style="font-size:12px;color:#64748b;margin-inline-start:10px">' + done + " / " + steps.length + "</span></div>" +
				'<button class="btn btn-default btn-xs aws-beginner-hide" style="font-size:11px">' + esc(L("إخفاء", "Hide")) + "</button></div>" +
				'<div class="aws-prog" style="margin:10px 0"><i style="width:' + pct + '%;background:#16a34a"></i></div>' +
				'<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px">';
			steps.forEach(function (s) {
				html += '<div class="aws-beginner-step" data-key="' + s.key + '" style="display:flex;gap:8px;align-items:center;padding:8px 10px;border:1px solid #e6eaf0;border-radius:8px;cursor:pointer;font-size:12px;' + (s.done ? "background:#f0fdf4;border-color:#bbf7d0" : "background:#fff") + '">' +
					'<span class="fa ' + (s.done ? "fa-check-circle" : "fa-circle-o") + '" style="color:' + (s.done ? "#16a34a" : "#94a3b8") + '"></span>' +
					'<span style="color:#334155">' + esc(s.label) + "</span></div>";
			});
			html += "</div><div style='font-size:11px;color:#94a3b8;margin-top:8px'>" +
				esc(L("اضغط على أي خطوة للانتقال إلى الشاشة المناسبة — تتحدث الحالة تلقائياً عند إنشاء السجلات.", "Click any step to jump to its screen — status updates automatically as records are created.")) + "</div></div>";
			var card = $(html);
			content.find(".aws-cc").prepend(card);
			card.find(".aws-beginner-step").on("click", function () { showSection($(this).attr("data-key")); });
			card.find(".aws-beginner-hide").on("click", function () {
				localStorage.setItem("aws_beginner_hide", "1");
				card.remove();
			});
		}).catch(function () { /* checklist is best-effort */ });
	}

	var PERIOD_TXT = {
		month: { ar: "هذا الشهر", en: "This Month" },
		quarter: { ar: "هذا الربع", en: "This Quarter" },
		year: { ar: "هذه السنة", en: "This Year" },
		all: { ar: "كل الفترات", en: "All Periods" },
	};
	var MONTHS = {
		ar: ["ينا", "فبر", "مار", "أبر", "ماي", "يون", "يول", "أغس", "سبت", "أكت", "نوف", "ديس"],
		en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
	};

	var KPI_META = {
		revenue: {
			ar: { label: "إجمالي الإيرادات", icon: "line-chart", tone: "ok", tooltip: "صافي الدائن على حسابات الإيرادات في القيود المعتمدة خلال الفترة" },
			en: { label: "Total Revenue", icon: "line-chart", tone: "ok", tooltip: "Net credit on Revenue accounts in submitted journal entries for the period" },
		},
		expenses: {
			ar: { label: "إجمالي المصروفات", icon: "bar-chart", tone: "warn", tooltip: "صافي المدين على حسابات المصروفات في القيود المعتمدة خلال الفترة" },
			en: { label: "Total Expenses", icon: "bar-chart", tone: "warn", tooltip: "Net debit on Expense accounts in submitted journal entries for the period" },
		},
		net_profit: {
			ar: { label: "صافي الأرباح", icon: "money", tone: "ok", tooltip: "الإيرادات ناقص المصروفات خلال الفترة" },
			en: { label: "Net Profit", icon: "money", tone: "ok", tooltip: "Revenue minus expenses for the period" },
		},
		cash: {
			ar: { label: "الأرصدة النقدية", icon: "money", tone: "info", tooltip: "رصيد حسابات النقدية حتى تاريخه — من القيود المعتمدة" },
			en: { label: "Cash Balances", icon: "money", tone: "info", tooltip: "Cash account balances as of date — from submitted entries" },
		},
		bank: {
			ar: { label: "أرصدة البنوك", icon: "university", tone: "info", tooltip: "رصيد الحسابات البنكية حتى تاريخه — من القيود المعتمدة" },
			en: { label: "Bank Balances", icon: "university", tone: "info", tooltip: "Bank account balances as of date — from submitted entries" },
		},
		debtors: {
			ar: { label: "العملاء المدينون", icon: "address-book", tone: "info", tooltip: "إجمالي المستحق على فواتير المبيعات المعتمدة غير المسددة" },
			en: { label: "Trade Receivables", icon: "address-book", tone: "info", tooltip: "Total outstanding on submitted, unpaid sales invoices" },
		},
		creditors: {
			ar: { label: "الموردون الدائنون", icon: "truck", tone: "info", tooltip: "إجمالي المستحق للموردين على فواتير المشتريات المعتمدة غير المسددة" },
			en: { label: "Trade Payables", icon: "truck", tone: "info", tooltip: "Total owed to suppliers on submitted, unpaid purchase invoices" },
		},
		inventory: {
			ar: { label: "قيمة المخزون", icon: "cube", tone: "info", tooltip: "مجموع قيمة المخزون لكل صنف+مستودع حتى تاريخه" },
			en: { label: "Inventory Value", icon: "cube", tone: "info", tooltip: "Total stock value per item+warehouse as of date" },
		},
		project_costs: {
			ar: { label: "تكلفة المشروعات الجارية", icon: "briefcase", tone: "warn", tooltip: "صافي المصروفات الموسومة بمشروعات في القيود المعتمدة حتى تاريخه" },
			en: { label: "Ongoing Project Costs", icon: "briefcase", tone: "warn", tooltip: "Net project-tagged expenses in submitted entries as of date" },
		},
		overdue_pay: {
			ar: { label: "المستحقات المتأخرة", icon: "exclamation-triangle", tone: "bad", tooltip: "فواتير مشتريات متأخرة السداد وذمم عملاء متأخرة التحصيل" },
			en: { label: "Overdue Payables", icon: "exclamation-triangle", tone: "bad", tooltip: "Overdue purchase invoices and overdue customer receivables" },
		},
		total_assets: {
			ar: { label: "إجمالي الأصول", icon: "balance-scale", tone: "info", tooltip: "صافي رصيد حسابات الأصول من القيود المعتمدة حتى نهاية الفترة" },
			en: { label: "Total Assets", icon: "balance-scale", tone: "info", tooltip: "Net balance of Asset accounts from submitted entries up to period end" },
		},
		total_liabilities: {
			ar: { label: "إجمالي الالتزامات", icon: "balance-scale", tone: "warn", tooltip: "صافي رصيد حسابات الخصوم من القيود المعتمدة حتى نهاية الفترة" },
			en: { label: "Total Liabilities", icon: "balance-scale", tone: "warn", tooltip: "Net balance of Liability accounts from submitted entries up to period end" },
		},
		total_equity: {
			ar: { label: "حقوق الملكية", icon: "star", tone: "ok", tooltip: "صافي رصيد حسابات حقوق الملكية من القيود المعتمدة" },
			en: { label: "Total Equity", icon: "star", tone: "ok", tooltip: "Net balance of Equity accounts from submitted entries" },
		},
		open_advances: {
			ar: { label: "السلف المفتوحة", icon: "money", tone: "info", tooltip: "إجمالي المستحق غير المسدد على سلف الموظفين المعتمدة" },
			en: { label: "Open Advances", icon: "money", tone: "info", tooltip: "Total outstanding on submitted employee advances" },
		},
		contractor_dues: {
			ar: { label: "مستحقات المقاولين", icon: "hard-hat", tone: "warn", tooltip: "المبالغ المعتمدة غير المسددة في شهادات الدفع للمقاولين" },
			en: { label: "Contractor Dues", icon: "hard-hat", tone: "warn", tooltip: "Certified unpaid amounts on subcontractor payment certificates" },
		},
		cash_flow: {
			ar: { label: "صافي التدفق النقدي", icon: "exchange", tone: "info", tooltip: "صافي المقبوضات ناقص المدفوعات خلال الفترة المحددة" },
			en: { label: "Net Cash Flow", icon: "exchange", tone: "info", tooltip: "Receipts minus payments inside the selected period" },
		},
	};

	var OPS_LABELS = {
		"Journal Entry": { ar: "قيد يومية", en: "Journal Entry" },
		"Sales Invoice": { ar: "فاتورة مبيعات", en: "Sales Invoice" },
		"Purchase Invoice": { ar: "فاتورة مشتريات", en: "Purchase Invoice" },
		"Payment Entry": { ar: "سند دفع/قبض", en: "Payment Entry" },
		"Stock Entry": { ar: "حركة مخزون", en: "Stock Entry" },
		"Delivery Note": { ar: "إذن تسليم", en: "Delivery Note" },
		"Purchase Receipt": { ar: "إشعار استلام", en: "Purchase Receipt" },
	};

	var PROJ_STATUS = {
		Active: { ar: "نشط", en: "Active" }, Completed: { ar: "مكتمل", en: "Completed" },
		"On Hold": { ar: "معلق", en: "On Hold" }, Cancelled: { ar: "ملغي", en: "Cancelled" },
	};

	function projStatus(s) {
		var m = PROJ_STATUS[s];
		return m ? L(m.ar, m.en) : (s || "—");
	}

	function docStatusText(o) {
		if (o.docstatus === 2) return { t: tx("ملغي"), tone: "bad" };
		if (o.docstatus === 0) return { t: tx("مسودة"), tone: "warn" };
		var w = (o.wstate || "").toLowerCase();
		if (w) {
			if (/cancel|reject/.test(w)) return { t: tx("ملغي"), tone: "bad" };
			if (/complet/.test(w)) return { t: tx("مكتمل"), tone: "ok" };
			if (/draft/.test(w)) return { t: tx("مسودة"), tone: "warn" };
			if (/hold|pause/.test(w)) return { t: tx("معلق"), tone: "warn" };
			if (/submit|approv|post/.test(w)) return { t: tx("معتمد"), tone: "ok" };
			return { t: o.wstate, tone: o.tone || "info" };
		}
		return { t: tx("معتمد"), tone: "ok" };
	}

	function alertText(a) {
		var p = a.params || {};
		switch (a.key) {
			case "draft_je":
				return {
					title: L(p.count + " قيد يومية مسودة", p.count + " draft journal entr" + (p.count == 1 ? "y" : "ies")),
					detail: L("قيود لم تُعتمد بعد — راجعها واعتمدها أو احذفها", "Entries awaiting approval — review, approve or delete them"),
				};
			case "draft_invoices":
				return {
					title: L("فواتير غير معتمدة", "Unsubmitted invoices"),
					detail: L("مبيعات: " + p.si + " — مشتريات: " + p.pi, "Sales: " + p.si + " — Purchases: " + p.pi),
				};
			case "overdue_receivables":
				return {
					title: L("ذمم متأخرة التحصيل", "Overdue receivables"),
					detail: L(p.count + " فاتورة متأخرة — " + fmtMoney(p.amount), p.count + " overdue invoice" + (p.count == 1 ? "" : "s") + " — " + fmtMoney(p.amount)),
				};
			case "overdue_payables":
				return {
					title: L("مستحقات متأخرة السداد", "Overdue payables"),
					detail: L(p.count + " فاتورة مشتريات متأخرة — " + fmtMoney(p.amount), p.count + " overdue purchase invoice" + (p.count == 1 ? "" : "s") + " — " + fmtMoney(p.amount)),
				};
			case "low_stock":
				return {
					title: L(p.count + " صنف تحت حد الطلب", p.count + " item" + (p.count == 1 ? "" : "s") + " below reorder level"),
					detail: L("أصناف وصلت للحد الأدنى للمخزون — راجع أوامر الشراء", "Items hit their minimum stock level — review purchase orders"),
				};
			case "dead_stock":
				return {
					title: L(p.count + " صنف راكد", p.count + " dead stock item" + (p.count == 1 ? "" : "s")),
					detail: L("أصناف لها رصيد دون حركة منذ أكثر من 90 يوم", "Items with stock but no movement for over 90 days"),
				};
			case "budget_overrun":
				return {
					title: L("مشروعات تجاوزت ميزانيتها", "Projects over budget"),
					detail: L(p.names || "", p.names || ""),
				};
			case "unbilled_po":
				return {
					title: L(p.count + " أمر شراء غير مفوتر بالكامل", p.count + " purchase order" + (p.count == 1 ? "" : "s") + " not fully billed"),
					detail: L("أوامر شراء لها مبالغ لم تُفوتر بعد", "Purchase orders with amounts not yet billed"),
				};
		}
		return { title: a.title || "", detail: a.detail || "" };
	}

	var ACT_LABELS = {
		review_je: { ar: "مراجعة القيود", en: "Review Entries" },
		view_invoices: { ar: "عرض الفواتير", en: "View Invoices" },
		overdue_report: { ar: "تقرير المتأخرات", en: "Overdue Report" },
		payables_aging: { ar: "أعمار ذمم الموردين", en: "Payables Aging" },
		stock_balance: { ar: "رصيد المخزون", en: "Stock Balance" },
		dead_stock_report: { ar: "تقرير الركود", en: "Dead Stock Report" },
		projects_analysis: { ar: "تحليل المشروعات", en: "Project Analysis" },
		unbilled_po_report: { ar: "الأوامر غير المفوترة", en: "Unbilled Orders" },
	};

	// ---------- helpers ----------

	function callAPI(method, args) {
		return new Promise(function (resolve, reject) {
			var settled = false;
			var timer = setTimeout(function () {
				if (!settled) {
					settled = true;
					reject(new Error(tx("انتهت مهلة الطلب: ") + method));
				}
			}, 25000);
			frappe.call({
				method: method,
				args: args || {},
				callback: function (r) {
					if (settled) return;
					settled = true;
					clearTimeout(timer);
					resolve(r.message);
				},
				error: function () {
					if (settled) return;
					settled = true;
					clearTimeout(timer);
					reject(new Error(tx("فشل الطلب: ") + method));
				},
			});
		});
	}

	function esc(s) {
		return String(s == null ? "" : s)
			.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;");
	}

	function fmt(v) {
		if (v === null || v === undefined || v === "") return "—";
		var n = parseFloat(v);
		if (!isNaN(n) && String(v).match(/^-?\d+(\.\d+)?$/)) {
			return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
		}
		return esc(v);
	}

	// Field-type aware cell formatting — raw values are meaningless to a
	// beginner (Check=0/1, ISO dates, English select keys).
	function fmtField(v, ftype) {
		if (v === null || v === undefined || v === "") return "—";
		if (ftype === "Check") {
			return v ? '<span style="color:#16a34a;font-weight:700">✓</span>'
				: '<span style="color:#cbd5e1">—</span>';
		}
		if (ftype === "Date" || ftype === "Datetime") {
			try { return esc(frappe.datetime.str_to_user(String(v))); }
			catch (e) { return esc(String(v).slice(0, 10)); }
		}
		if (ftype === "Percent") {
			var p = parseFloat(v);
			return isNaN(p) ? esc(v) : p + "%";
		}
		if (["Float", "Currency", "Int", "Long Int"].indexOf(ftype) !== -1) {
			var n = parseFloat(v);
			return isNaN(n) ? esc(v)
				: n.toLocaleString("en-US", { maximumFractionDigits: 2 });
		}
		return fmt(v);
	}

	// Lifecycle badge for list rows — draft/submitted/cancelled plus the
	// workflow state when the DocType has one.
	function statusBadge(r, hasWorkflow) {
		if (r.docstatus === 2) return '<span class="aws-chip bad">' + esc(tx("ملغي")) + "</span>";
		if (r.docstatus === 1) return '<span class="aws-chip ok">' + esc(tx("معتمد")) + "</span>";
		var w = r.workflow_state;
		if (w) return '<span class="aws-chip info">' + esc(w) + "</span>";
		if (hasWorkflow) return '<span class="aws-chip warn">' + esc(tx("مسودة")) + "</span>";
		return '<span class="aws-chip muted">—</span>';
	}

	function canCreate(doctype) {
		try {
			return !!frappe.perm.has_perm(doctype, 0, "create");
		} catch (e) {
			return true;
		}
	}

	function canWrite(doctype) {
		try {
			return !!frappe.perm.has_perm(doctype, 0, "write");
		} catch (e) {
			return true;
		}
	}

	// Delete is manager-only: DocType delete permission AND an accounting
	// manager role. Accountants add/monitor everything; destructive actions
	// stay with Accounts Manager / Company Admin / System Manager.
	var MANAGER_ROLES = ["Accounts Manager", "Company Admin", "System Manager"];
	function isManager() {
		var roles = frappe.user_roles || (frappe.boot && frappe.boot.user && frappe.boot.user.roles) || [];
		return MANAGER_ROLES.some(function (r) { return roles.indexOf(r) !== -1; });
	}
	function canDelete(doctype) {
		if (!isManager()) return false;
		try {
			return !!frappe.perm.has_perm(doctype, 0, "delete");
		} catch (e) {
			return false;
		}
	}

	function deleteDoc(doctype, name, done) {
		frappe.confirm(
			L("هل أنت متأكد من حذف ", "Are you sure you want to delete ") + name + L("؟ لا يمكن التراجع عن هذا الإجراء.", "? This action cannot be undone."),
			function () {
				frappe.call({
					method: "frappe.client.delete",
					args: { doctype: doctype, name: name },
					callback: function () { if (done) done(); },
					error: function (r) {
						frappe.msgprint({ message: (r._server_messages || tx("تعذر الحذف")), indicator: "red" });
					},
				});
			}
		);
	}

	function openDoc(doctype, name) {
		frappe.set_route("Form", doctype, name);
	}

	function newDoc(doctype) {
		var slug = doctype.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
		frappe.set_route("Form", doctype, "new-" + slug + "-" + frappe.utils.get_random(10));
	}

	function listAll(doctype) {
		frappe.set_route("List", doctype, "List");
	}

	// ---------- layout ----------

	page.main.css({ display: "flex", height: "calc(100vh - 90px)", overflow: "hidden" });

	var sidebar = $('<div class="aws-sidebar"></div>').css({
		width: "260px", "min-width": "260px", "background-color": "#ffffff",
		color: "#334155", "overflow-y": "auto", "padding": "12px 0",
		"border-right": "1px solid #e2e8f0",
	});
	var contentWrap = $('<div></div>').css({
		flex: 1, display: "flex", "flex-direction": "column", overflow: "hidden",
	});
	var crumbBar = $('<div class="aws-crumb"></div>').css({
		padding: "10px 20px", "background-color": "#ffffff",
		"border-bottom": "1px solid #e2e8f0", "font-size": "12px", color: "#64748b",
	});
	var content = $('<div class="aws-content"></div>').css({
		flex: 1, "overflow-y": "auto", "padding": "20px", "background-color": "#f8fafc",
	});
	contentWrap.append(crumbBar).append(content);
	page.main.append(sidebar).append(contentWrap);

	NAV.forEach(function (item) {
		if (item.header) {
			sidebar.append(
				$('<div class="aws-nav-header"></div>').text(tx(item.header)).css({
					padding: "14px 20px 4px", "font-size": "11px", "font-weight": 700,
					color: "#94a3b8", "letter-spacing": "0.05em",
				})
			);
			return;
		}
		var el = $('<div class="aws-nav-item"></div>').text(tx(item.label)).css({
			padding: "8px 20px", cursor: "pointer", "font-size": "13px",
			"border-right": "3px solid transparent", "transition": "all .15s",
		});
		el.attr("data-key", item.key);
		el.on("click", function () { showSection(item.key); });
		el.on("mouseenter", function () { if (state.section !== item.key) el.css("background-color", "#f1f5f9"); });
		el.on("mouseleave", function () { if (state.section !== item.key) el.css("background-color", "transparent"); });
		sidebar.append(el);
	});

	var navSearch = $('<input type="text" class="aws-nav-search" placeholder="' + esc(tx("ابحث في الأقسام…")) + '">').css({
		width: "calc(100% - 24px)", margin: "4px 12px 10px", padding: "7px 10px",
		"font-size": "12px", border: "1px solid #e2e8f0", "border-radius": "8px",
		outline: "none", "box-sizing": "border-box",
	});
	navSearch.on("input", function () {
		var q = ($(this).val() || "").trim();
		sidebar.find(".aws-nav-item").each(function () {
			var hit = !q || ($(this).text() || "").indexOf(q) !== -1;
			$(this).toggle(hit);
		});
			sidebar.find(".aws-nav-header").toggle(!q);
		});
	sidebar.prepend(navSearch);

	// Keyboard: "/" focuses the section search, Esc clears it.
	$(document).off("keydown.awsshortcut").on("keydown.awsshortcut", function (e) {
		var inp = content.find(".aws-sec-search");
		if (!inp.length) return;
		if (e.key === "/" && e.target !== inp[0]) {
			e.preventDefault();
			inp.trigger("focus");
		} else if (e.key === "Escape" && inp.val()) {
			inp.val("");
			inp.trigger("input");
			inp.trigger("blur");
		}
	});

	function highlight(key) {
		sidebar.find(".aws-nav-item").each(function () {
			var k = $(this).attr("data-key");
			if (k === key) {
				$(this).css({ "background-color": "#eff6ff", color: "#1d4ed8", "border-right-color": "#3b82f6", "font-weight": 600 });
			} else {
				$(this).css({ "background-color": "transparent", color: "#334155", "border-right-color": "transparent", "font-weight": 400 });
			}
		});
	}

	function showSection(key) {
		if (HR_ONLY_KEYS[key] && !canSeePayroll) key = "dashboard";
		state.section = key;
		updateCrumb(key);
		highlight(key);
		var cfg = SECTIONS[key];
		if (!cfg) return;
		cfg._key = key;
		content.empty();
		try {
			if (cfg.kind === "doctype") renderDoctype(cfg);
			else if (cfg.kind === "report") renderReport(cfg);
			else if (cfg.kind === "page") renderPage(cfg);
			else if (cfg.kind === "setup") renderSetup(cfg);
			else if (cfg.kind === "periods") renderPeriods(cfg);
			else renderDashboard(cfg);
		} catch (e) {
			showError(e);
		}
	}

	function showError(e) {
		content.html(
			'<div style="background:#fef2f2;border:1px solid #fecaca;color:#991b1b;padding:16px;border-radius:8px">' +
			"<b>" + tx("خطأ:") + "</b> " + esc(e && e.message ? e.message : e) + "</div>"
		);
	}

	// ---------- section renderers ----------

	// ---------- dashboard : Accounting Command Center ----------

	var CC_CSS = `
	.aws-cc{font-family:inherit;color:#1e293b}
	.aws-cc *{box-sizing:border-box}
	.aws-cc-head{display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:14px;margin-bottom:16px}
	.aws-cc-title{font-size:20px;font-weight:800;color:#0f172a;margin:0}
	.aws-cc-sub{font-size:12px;color:#64748b;margin-top:4px}
	.aws-cc-filters{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
	.aws-cc-filters select{min-width:130px}
	.aws-cc-card{background:#fff;border:1px solid #e6eaf0;border-radius:12px;box-shadow:0 1px 3px rgba(15,23,42,.05);padding:16px}
	.aws-cc-label{font-size:11px;font-weight:700;color:#64748b;letter-spacing:.02em;display:flex;align-items:center;gap:5px}
	.aws-cc-label .fa-info-circle{color:#94a3b8;cursor:help;font-size:11px}
	.aws-cc-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(215px,1fr));gap:12px;margin-bottom:16px}
	.aws-kpi{display:flex;gap:12px;align-items:flex-start;cursor:pointer;transition:transform .12s,box-shadow .12s}
	.aws-kpi:hover{transform:translateY(-2px);box-shadow:0 6px 16px rgba(15,23,42,.08)}
	.aws-kpi-ic{width:44px;height:44px;min-width:44px;border-radius:11px;display:flex;align-items:center;justify-content:center;font-size:17px;color:#fff;background:var(--kc,#1d4ed8)}
	.aws-kpi-val{font-size:19px;font-weight:800;color:#0f172a;line-height:1.25;font-variant-numeric:tabular-nums}
	.aws-kpi-val small{font-size:11px;font-weight:600;color:#94a3b8;margin-inline-start:4px}
	.aws-kpi-delta{display:inline-block;font-size:11px;font-weight:700;padding:1px 7px;border-radius:20px;margin-inline-start:6px;vertical-align:middle}
	.aws-kpi-delta.up{background:#ecfdf5;color:#047857}
	.aws-kpi-delta.down{background:#fef2f2;color:#b91c1c}
	.aws-kpi-delta.flat{background:#f1f5f9;color:#64748b}
	.aws-kpi-sub{font-size:11px;color:#94a3b8;margin-top:3px}
	.aws-cc-section{margin-top:20px}
	.aws-cc-secttl{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:800;color:#0f172a;margin:0 0 12px}
	.aws-cc-secttl .fa{color:#2563eb}
	.aws-cc-grid2{display:grid;grid-template-columns:2fr 1fr;gap:14px}
	@media(max-width:1100px){.aws-cc-grid2{grid-template-columns:1fr}}
	.aws-alerts{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}
	.aws-alert{display:flex;gap:10px;align-items:flex-start;border-radius:10px;padding:12px;border:1px solid #e6eaf0;background:#fff}
	.aws-alert .fa{font-size:16px;margin-top:2px}
	.aws-alert.danger{border-color:#fecaca}.aws-alert.danger .fa{color:#dc2626}
	.aws-alert.warn{border-color:#fde68a}.aws-alert.warn .fa{color:#d97706}
	.aws-alert.info{border-color:#bfdbfe}.aws-alert.info .fa{color:#2563eb}
	.aws-alert b{font-size:12.5px;display:block;color:#0f172a}
	.aws-alert span{font-size:11px;color:#64748b;display:block;margin-top:2px;line-height:1.5}
	.aws-alert button{margin-top:8px}
	.aws-tbl{width:100%;border-collapse:collapse;font-size:12.5px}
	.aws-tbl th{background:#f8fafc;color:#475569;font-size:11px;font-weight:700;padding:9px 10px;border-bottom:1px solid #e6eaf0;text-align:start;white-space:nowrap}
	.aws-tbl td{padding:8px 10px;border-bottom:1px solid #f1f5f9;color:#334155;vertical-align:middle}
	.aws-tbl tbody tr{cursor:pointer;transition:background .1s}
	.aws-tbl tbody tr:hover{background:#f8fafc}
	.aws-tbl-wrap{overflow-x:auto}
	.aws-chip{display:inline-block;padding:3px 10px;border-radius:20px;font-size:11px;font-weight:700}
	.aws-chip.ok{background:#ecfdf5;color:#047857}.aws-chip.warn{background:#fffbeb;color:#b45309}
	.aws-chip.bad{background:#fef2f2;color:#b91c1c}.aws-chip.info{background:#eff6ff;color:#1d4ed8}.aws-chip.muted{background:#f1f5f9;color:#64748b}
	.aws-stat{display:flex;flex-direction:column;gap:2px;background:#f8fafc;border:1px solid #eef1f5;border-radius:10px;padding:10px 14px;min-width:120px}
	.aws-stat b{font-size:17px;color:#0f172a;font-variant-numeric:tabular-nums}
	.aws-stat span{font-size:11px;color:#64748b}
	.aws-qa-group{margin-bottom:14px}
	.aws-qa-group h5{font-size:12px;color:#64748b;font-weight:700;margin:0 0 8px;display:flex;align-items:center;gap:6px}
	.aws-qa-group h5 .fa{color:#2563eb}
	.aws-qa-row{display:flex;gap:8px;flex-wrap:wrap}
	.aws-rep-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px}
	.aws-rep{display:flex;align-items:center;gap:8px;padding:9px 12px;background:#fff;border:1px solid #e6eaf0;border-radius:9px;cursor:pointer;font-size:12px;color:#334155;transition:all .12s}
	.aws-rep:hover{border-color:#93c5fd;background:#eff6ff;color:#1d4ed8}
	.aws-rep .fa{color:#2563eb;font-size:13px}
	.aws-cat{font-size:11px;font-weight:800;color:#94a3b8;letter-spacing:.04em;margin:14px 0 8px}
	.aws-cat:first-child{margin-top:0}
	.aws-prog{height:6px;border-radius:4px;background:#eef1f5;overflow:hidden;min-width:70px}
	.aws-prog i{display:block;height:100%;background:#2563eb;border-radius:4px}
	.aws-prog.over i{background:#dc2626}
	.aws-empty{padding:26px;text-align:center;color:#94a3b8;font-size:12.5px;background:#fff;border:1px dashed #e2e8f0;border-radius:10px}
	.aws-ops-search{margin-bottom:10px;max-width:340px}
	.aws-cc-chart{min-height:260px}
	`;

	function injectCCStyles() {
		if (!$("#aws-cc-css").length) {
			page.main.append("<style id='aws-cc-css'>" + CC_CSS + "</style>");
		}
	}

	function fmtMoney(v) {
		if (v === null || v === undefined || isNaN(v)) return "—";
		return Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });
	}

	function periodLabel(win) {
		var p = PERIOD_TXT[(win && win.key) || "month"] || PERIOD_TXT.month;
		var base = L(p.ar, p.en);
		if (!win || !win.from_date) return base;
		var f = String(win.from_date).slice(0, 10), t = String(win.to_date).slice(0, 10);
		return base + " (" + f + " " + (LANG === "ar" ? "←" : "→") + " " + t + ")";
	}

	function monthLabel(ym) {
		var p = ym.split("-");
		return MONTHS[LANG][parseInt(p[1], 10) - 1] + " " + p[0].slice(2);
	}

	function kpiTarget(t) {
		var map = {
			rp_pl: function () { frappe.set_route("query-report", "Profit and Loss Statement"); },
			rp_ar: function () { frappe.set_route("query-report", "Receivables Aging"); },
			rp_ap: function () { frappe.set_route("query-report", "Payables Aging"); },
			bank: function () { showSection("bank"); },
			inv: function () { frappe.set_route("query-report", "Inventory Valuation Summary"); },
			project: function () { frappe.set_route("project-control-center"); },
			bs: function () { frappe.set_route("query-report", "Balance Sheet"); },
			soce: function () { frappe.set_route("query-report", "Statement of Changes in Equity"); },
			adv: function () { frappe.set_route("List", "HR Salary Advance"); },
			ctr: function () { frappe.set_route("List", "Subcontract Payment Certificate"); },
			cf: function () { frappe.set_route("query-report", "Cash Flow Statement (Indirect)"); },
		};
		return map[t] || function () {};
	}

	function kpiToneColor(tone) {
		return { ok: "#059669", warn: "#d97706", bad: "#dc2626", info: "#2563eb" }[tone] || "#2563eb";
	}

	function renderKpiCard(k) {
		var meta = KPI_META[k.key] || {};
		var m = meta[LANG] || meta.ar || { label: k.key, icon: "money", tone: "info", tooltip: "" };
		var delta = "";
		if (k.delta !== null && k.delta !== undefined) {
			var up = k.delta > 0, flat = k.delta === 0;
			// invert metrics: rising expenses/overdues are bad
			var good = k.invert ? !up : up;
			var cls = flat ? "flat" : (good ? "up" : "down");
			var arrow = flat ? "" : (up ? "▲ " : "▼ ");
			delta = '<span class="aws-kpi-delta ' + cls + '">' + arrow + Math.abs(k.delta).toFixed(1) + "%</span>";
		}
		var tone = k.key === "net_profit" ? (k.value >= 0 ? "ok" : "bad") : m.tone;
		var val = fmtMoney(k.value);
		return (
			'<div class="aws-cc-card aws-kpi" data-key="' + esc(k.key || "") + '" data-target="' + esc(k.target || "") + '" title="' + esc(m.tooltip || "") + '">' +
			'<div class="aws-kpi-ic" style="--kc:' + kpiToneColor(tone) + '"><i class="fa fa-' + m.icon + '"></i></div>' +
			'<div style="min-width:0">' +
			'<div class="aws-cc-label">' + esc(m.label) + ' <i class="fa fa-info-circle"></i></div>' +
			'<div class="aws-kpi-val">' + val + (state.cc && state.cc.meta.currency ? "<small>" + esc(state.cc.meta.currency) + "</small>" : "") + delta + "</div>" +
			'<div class="aws-kpi-sub">' + (k.prev !== null && k.prev !== undefined ? tx("السابق: ") + fmtMoney(k.prev) : tx("رصيد حالي")) + "</div>" +
			"</div></div>"
		);
	}

	function renderAlert(a) {
		var act = a.action || {};
		var btnType = act.type === "report" ? "report" : act.type === "list" ? "list" : act.type === "section" ? "section" : "route";
		var txt = alertText(a);
		var al = act.label_key ? ACT_LABELS[act.label_key] : null;
		var actLabel = al ? L(al.ar, al.en) : (act.label || "");
		return (
			'<div class="aws-alert ' + esc(a.severity || "info") + '">' +
			'<i class="fa fa-' + esc(a.icon || "info-circle") + '"></i>' +
			'<div style="flex:1;min-width:0"><b>' + esc(txt.title) + "</b><span>" + esc(txt.detail || "") + "</span>" +
			(actLabel ? '<button class="btn btn-xs btn-default aws-alert-act" data-type="' + btnType + '" data-target="' + esc(act.target || "") + '">' + esc(actLabel) + "</button>" : "") +
			"</div></div>"
		);
	}

	function renderProjectsTable(projects) {
		if (!projects || !projects.length) return '<div class="aws-empty">' + esc(tx("لا توجد بيانات مشروعات")) + "</div>";
		var html = '<div class="aws-tbl-wrap"><table class="aws-tbl"><thead><tr>' +
			"<th>" + esc(tx("المشروع")) + "</th><th>" + esc(tx("الحالة")) + "</th><th>" + esc(tx("التقدم")) + "</th><th>" + esc(tx("قيمة العقد")) + "</th><th>" + esc(tx("الميزانية")) + "</th>" +
			"<th>" + esc(tx("الإيرادات")) + "</th><th>" + esc(tx("المصروفات")) + "</th><th>" + esc(tx("صافي الربح")) + "</th><th>" + esc(tx("استهلاك الميزانية")) + "</th></tr></thead><tbody>";
		projects.forEach(function (p) {
			var pct = p.budget_used_pct;
			var bar = pct === null || pct === undefined ? '<span style="color:#94a3b8">—</span>'
				: '<div style="display:flex;align-items:center;gap:6px"><div class="aws-prog' + (pct > 100 ? " over" : "") + '"><i style="width:' + Math.min(pct, 100) + '%"></i></div><span style="font-size:11px;font-weight:700">' + pct.toFixed(0) + "%</span></div>";
			var profitCls = p.profit >= 0 ? "color:#047857" : "color:#b91c1c";
			var st = projStatus(p.status);
			html += '<tr class="aws-proj-row" data-name="' + esc(p.name) + '">' +
				"<td><b>" + esc(p.project_name) + '</b><div style="font-size:10px;color:#94a3b8">' + esc(p.name) + "</div></td>" +
				'<td><span class="aws-chip ' + (p.status === "Active" ? "ok" : "muted") + '">' + esc(st) + "</span></td>" +
				"<td>" + (p.progress === null ? "—" : p.progress + "%") + "</td>" +
				"<td>" + fmtMoney(p.contract_value) + "</td><td>" + fmtMoney(p.approved_budget) + "</td>" +
				"<td>" + fmtMoney(p.revenue) + "</td><td>" + fmtMoney(p.expense) + "</td>" +
				'<td style="font-weight:700;' + profitCls + '">' + fmtMoney(p.profit) + "</td><td>" + bar + "</td></tr>";
		});
		return html + "</tbody></table></div>";
	}

	function renderExpenseMix(mix) {
		if (!mix || !mix.length) return '<div class="aws-empty">' + esc(tx("لا توجد مصروفات في الفترة")) + "</div>";
		var total = mix.reduce(function (s, r) { return s + Math.max(r.amount, 0); }, 0) || 1;
		var html = "";
		mix.forEach(function (r) {
			var pct = Math.max(r.amount, 0) / total * 100;
			html += '<div style="margin-bottom:9px"><div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:3px">' +
				'<span style="color:#334155;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + esc(r.account) + '">' + esc(r.account) + '</span>' +
				'<b>' + fmtMoney(r.amount) + "</b></div>" +
				'<div style="height:6px;background:#eef1f5;border-radius:4px;overflow:hidden"><div style="height:100%;width:' + pct.toFixed(1) + '%;background:#2563eb;border-radius:4px"></div></div></div>';
		});
		return html;
	}

	function renderInventoryPanel(inv) {
		var html = '<div class="aws-cc-card">';
		html += '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">';
		[[tx("قيمة المخزون"), fmtMoney(inv.value)], [tx("أصناف برصيد"), inv.items_with_stock],
		 [tx("وارد الفترة"), inv.qty_in], [tx("منصرف الفترة"), inv.qty_out],
		 [tx("تحويلات مخزنية"), inv.transfers]].forEach(function (s) {
			html += '<div class="aws-stat"><b>' + esc(s[1]) + '</b><span>' + esc(s[0]) + "</span></div>";
		});
		html += "</div>";

		if (inv.by_warehouse && inv.by_warehouse.length) {
			html += '<div class="aws-tbl-wrap" style="margin-bottom:14px"><table class="aws-tbl"><thead><tr><th>' + esc(tx("المستودع")) + "</th><th>" + esc(tx("القيمة")) + "</th><th>" + esc(tx("الأصناف")) + "</th></tr></thead><tbody>";
			inv.by_warehouse.forEach(function (w) {
				html += "<tr><td><b>" + esc(w.warehouse) + "</b></td><td>" + fmtMoney(w.value) + "</td><td>" + w.items + "</td></tr>";
			});
			html += "</tbody></table></div>";
		}

		var side = "";
		if (inv.low_stock && inv.low_stock.length) {
			side += '<div style="margin-bottom:12px"><b style="font-size:12px;color:#b45309"><i class="fa fa-exclamation-triangle"></i> ' + esc(tx("أصناف تحت حد الطلب")) + '</b><ul style="margin:6px 0 0;padding-inline-start:18px;font-size:12px;color:#475569">';
			inv.low_stock.forEach(function (r) {
				side += "<li>" + esc(r.item_name || r.item_code) + " — " + L("متاح", "Available") + " " + fmtMoney(r.qty) + " / " + L("حد", "Limit") + " " + fmtMoney(r.reorder_level) + "</li>";
			});
			side += "</ul></div>";
		}
		if (inv.dead_stock && inv.dead_stock.length) {
			side += '<div><b style="font-size:12px;color:#64748b"><i class="fa fa-archive"></i> ' + esc(tx("أصناف راكدة (90+ يوم)")) + '</b><ul style="margin:6px 0 0;padding-inline-start:18px;font-size:12px;color:#475569">';
			inv.dead_stock.forEach(function (r) {
				side += "<li>" + esc(r.item_name || r.item_code) + " — " + fmtMoney(r.qty) + " (" + L("آخر حركة", "Last move") + " " + esc(r.last_move) + ")</li>";
			});
			side += "</ul></div>";
		}
		if (side) html += '<div style="border-top:1px solid #f1f5f9;padding-top:12px">' + side + "</div>";

		if (inv.recent && inv.recent.length) {
			html += '<div style="margin-top:14px"><b style="font-size:12px;color:#334155">' + esc(tx("أحدث حركات المخزون")) + "</b>";
			html += '<div class="aws-tbl-wrap" style="margin-top:6px"><table class="aws-tbl"><thead><tr><th>' + esc(tx("التاريخ")) + "</th><th>" + esc(tx("الصنف")) + "</th><th>" + esc(tx("المستودع")) + "</th><th>" + esc(tx("الوارد")) + "</th><th>" + esc(tx("المنصرف")) + "</th><th>" + esc(tx("المستند")) + "</th></tr></thead><tbody>";
			inv.recent.forEach(function (r) {
				html += "<tr><td>" + esc(r.date) + "</td><td>" + esc(r.item_name || r.item) + "</td><td>" + esc(r.warehouse) +
					"</td><td>" + fmtMoney(r.qty_in) + "</td><td>" + fmtMoney(r.qty_out) + "</td><td style='font-size:11px;color:#64748b'>" + esc(r.voucher) + (r.project ? " · " + esc(r.project) : "") + "</td></tr>";
			});
			html += "</tbody></table></div></div>";
		}
		return html + "</div>";
	}

	function renderOpsTable(ops) {
		var filtered = ops;
		if (state.opsFilter) {
			var q = state.opsFilter.toLowerCase();
			filtered = ops.filter(function (o) {
				return (o.name + " " + o.party + " " + o.project + " " + (OPS_LABELS[o.doctype] ? OPS_LABELS[o.doctype].en : o.doctype) + " " + o.owner).toLowerCase().indexOf(q) !== -1;
			});
		}
		var html = '<input class="form-control aws-ops-search" id="aws-ops-q" placeholder="' + esc(tx("بحث في العمليات (رقم، طرف، مشروع، مستخدم)…")) + '" value="' + esc(state.opsFilter) + '">';
		if (!filtered.length) {
			return html + '<div class="aws-empty">' + esc(tx("لا توجد عمليات مطابقة")) + "</div>";
		}
		html += '<div class="aws-tbl-wrap"><table class="aws-tbl"><thead><tr>' +
			"<th>" + esc(tx("التاريخ")) + "</th><th>" + esc(tx("النوع")) + "</th><th>" + esc(tx("المرجع")) + "</th><th>" + esc(tx("المشروع")) + "</th><th>" + esc(tx("الطرف")) + "</th><th>" + esc(tx("المبلغ")) + "</th><th>" + esc(tx("الحالة")) + "</th><th>" + esc(tx("المستخدم")) + "</th></tr></thead><tbody>";
		filtered.forEach(function (o) {
			var ol = OPS_LABELS[o.doctype];
			var typeLabel = ol ? L(ol.ar, ol.en) : o.doctype;
			var st = docStatusText(o);
			html += '<tr class="aws-op-row" data-dt="' + esc(o.doctype) + '" data-name="' + esc(o.name) + '">' +
				"<td>" + esc(o.date) + "</td>" +
				'<td><span class="aws-chip info">' + esc(typeLabel) + "</span></td>" +
				'<td><b>' + esc(o.name) + "</b>" + (o.sub ? '<div style="font-size:10px;color:#94a3b8">' + esc(o.sub) + "</div>" : "") + "</td>" +
				"<td>" + esc(o.project || "—") + "</td>" +
				"<td>" + esc(o.party || "—") + "</td>" +
				"<td>" + (o.amount ? fmtMoney(o.amount) : "—") + "</td>" +
				'<td><span class="aws-chip ' + esc(st.tone) + '">' + esc(st.t) + "</span></td>" +
				"<td style='font-size:11px;color:#94a3b8'>" + esc(o.owner) + "</td></tr>";
		});
		return html + "</tbody></table></div>";
	}

	var QUICK_GROUPS = [
		{ title: "العمليات المالية", icon: "money", items: [
			["fa-plus", "قيد يومية", "Journal Entry", "new"],
			["fa-sign-in", "سند قبض", "Payment Entry", "new"],
			["fa-sign-out", "سند صرف", "Payment Entry", "new"],
			["fa-file-text-o", "فاتورة مبيعات", "Sales Invoice", "new"],
			["fa-shopping-cart", "فاتورة مشتريات", "Purchase Invoice", "new"],
			["fa-bank", "التسويات البنكية", "Bank Reconciliation", "list"],
			["fa-upload", "استيراد كشف بنكي", "Bank Statement Import", "list"],
		]},
		{ title: "عمليات المخازن", icon: "cube", items: [
			["fa-download", "إذن استلام", "Purchase Receipt", "new"],
			["fa-sign-out", "إذن صرف", "Delivery Note", "new"],
			["fa-exchange", "تحويل مخزني", "Stock Entry", "new"],
			["fa-shopping-cart", "طلب شراء", "Purchase Order", "new"],
			["fa-clipboard", "جرد مخزني", "Stock Reconciliation", "new"],
			["fa-cubes", "حركة مخزون", "Stock Entry", "list"],
		]},
		{ title: "عمليات المشروعات", icon: "briefcase", items: [
			["fa-rocket", "فتح مشروع", "Project", "new"],
			["fa-folder-open", "مركز تحكم المشروع", "page:project-control-center", "route"],
			["fa-magic", "معالج مشروع", "page:pm-project-wizard", "route"],
			["fa-line-chart", "تكلفة المشروع", "report:Project Cost Ledger", "route"],
			["fa-money", "ربحية المشروع", "report:Project Profitability Report", "route"],
		]},
	];

	function renderQuickActions() {
		var perms = (state.cc && state.cc.permissions) || {};
		var html = "";
		QUICK_GROUPS.forEach(function (g) {
			html += '<div class="aws-qa-group"><h5><i class="fa fa-' + g.icon + '"></i> ' + esc(tx(g.title)) + "</h5><div class=\"aws-qa-row\">";
			g.items.forEach(function (it) {
				var target = it[2], mode = it[3];
				var allowed = true;
				if (mode === "new") {
					// prefer server-computed perms; fall back to client check
					allowed = perms[target] ? !!perms[target].create : canCreate(target);
				}
				if (!allowed) return;
				html += '<button class="btn btn-default btn-sm aws-qa" data-t="' + esc(target) + '" data-m="' + mode + '">' +
					'<i class="fa ' + it[0] + '"></i> ' + esc(tx(it[1])) + "</button>";
			});
			html += "</div></div>";
		});
		return html;
	}

	var REPORT_GROUPS = [
		{ cat: "القوائم والتقارير المالية", items: [
			["Income Statement", "قائمة الدخل"], ["Profit and Loss Statement", "الأرباح والخسائر"],
			["Balance Sheet", "الميزانية العمومية"], ["Cash Flow Statement (Indirect)", "التدفقات النقدية"],
			["Trial Balance", "ميزان المراجعة"], ["General Ledger", "دفتر الأستاذ العام"],
			["Consolidated Trial Balance", "ميزان مراجعة موحد"], ["VAT Position", "المركز الضريبي"],
		]},
		{ cat: "الذمم والحسابات", items: [
			["Receivables Aging", "أعمار ذمم العملاء"], ["Payables Aging", "أعمار ذمم الموردين"],
			["Overdue Receivables", "ذمم متأخرة التحصيل"], ["Customer Ledger", "كشف حساب عميل"],
			["Supplier Ledger", "كشف حساب مورد"], ["Receivables and DSO", "الذمم ومعدل التحصيل"],
		]},
		{ cat: "المخزون", items: [
			["Inventory Valuation (GL)", "تقييم المخزون"], ["Inventory Valuation Summary", "ملخص تقييم المخزون"],
			["Stock Balance", "أرصدة الأصناف"], ["Stock Ledger", "حركة المخزون"],
			["Stock Summary", "ملخص المخزون"], ["Stock Aging Report", "أعمار المخزون"],
			["Dead Stock Report", "الأصناف الراكدة"], ["Warehouse Transfer Report", "تحويلات المخازن"],
		]},
		{ cat: "المشروعات", items: [
			["Project Cost Ledger", "دفتر تكلفة المشروع"], ["Project Financial Statement", "القوائم المالية للمشروع"],
			["Project Profitability Report", "ربحية المشروعات"], ["Budget vs Actual", "الميزانية مقابل الفعلي"],
			["Project GL Reconciliation", "مطابقة مشروع مع دفتر الأستاذ"],
		]},
		{ cat: "المبيعات والمشتريات", items: [
			["Sales Register", "سجل المبيعات"], ["Purchase Register", "سجل المشتريات"],
			["Revenue Analysis", "تحليل الإيرادات"], ["Purchase Cost Analysis", "تحليل تكاليف الشراء"],
			["Sales by Customer", "المبيعات حسب العميل"], ["Unbilled Purchase Orders", "أوامر شراء غير مفوترة"],
		]},
	];

	function renderReports() {
		var html = "";
		REPORT_GROUPS.forEach(function (g) {
			html += '<div class="aws-cat">' + esc(tx(g.cat)) + '</div><div class="aws-rep-grid">';
			g.items.forEach(function (it) {
				html += '<div class="aws-rep" data-report="' + esc(it[0]) + '"><i class="fa fa-file-text-o"></i> ' + esc(LANG === "en" ? it[0] : it[1]) + "</div>";
			});
			html += "</div>";
		});
		return html;
	}

	function renderCC(data) {
		state.cc = data;
		injectCCStyles();
		var meta = data.meta || {};
		var win = meta.period || {};

		var html = '<div class="aws-cc">';

		// header: scope comes from the desk top-bar switcher; only period is local
		var scopeLabel = ccScopeLabel(meta, data) || meta.company || "—";
		html += '<div class="aws-cc-head"><div>' +
			'<h3 class="aws-cc-title"><i class="fa fa-balance-scale" style="color:#2563eb;margin-inline-end:8px"></i>' + esc(tx("مركز القيادة المحاسبي")) + '</h3>' +
			'<div class="aws-cc-sub"><i class="fa fa-sitemap" style="color:#94a3b8"></i> ' + esc(scopeLabel) +
			" · " + esc(periodLabel(win)) +
			(meta.currency ? " · " + esc(meta.currency) : "") + "</div></div>" +
			'<div class="aws-cc-filters">' +
			filterSelect("aws-f-period", tx("الفترة"), [
				{ value: "month", label: tx("هذا الشهر") }, { value: "quarter", label: tx("هذا الربع") },
				{ value: "year", label: tx("هذه السنة") }, { value: "all", label: tx("كل الفترات") },
			], state.period, function (v) { state.period = v; renderDashboard(); }) +
			"</div></div>";

		if (data.restricted) {
			html += '<div class="aws-cc-card" style="color:#64748b">' + esc(L("لا تملك صلاحية المحاسبة لعرض المؤشرات المالية. تواصل مع مدير الحسابات.", "You do not have accounting permission to view financial indicators. Contact the accounts manager.")) + '</div></div>';
			content.html(html);
			return;
		}

		// KPI strip
		html += '<div class="aws-cc-kpis">';
		(data.kpis || []).forEach(function (k) { html += renderKpiCard(k); });
		html += "</div>";

		// alerts
		if (data.alerts && data.alerts.length) {
			html += '<div class="aws-cc-section"><h4 class="aws-cc-secttl"><i class="fa fa-bell"></i> ' + esc(tx("التنبيهات والإجراءات المطلوبة")) + '</h4><div class="aws-alerts">';
			data.alerts.forEach(function (a) { html += renderAlert(a); });
			html += "</div></div>";
		}

		// projects + analytics
		html += '<div class="aws-cc-section"><h4 class="aws-cc-secttl"><i class="fa fa-briefcase"></i> ' + esc(tx("التحليل المالي للمشروعات")) + '</h4>' +
			'<div class="aws-cc-card"><div class="aws-tbl-wrap">' + renderProjectsTable(data.projects) + "</div></div></div>";

		html += '<div class="aws-cc-section"><div class="aws-cc-grid2">' +
			'<div class="aws-cc-card"><h5 style="margin:0 0 10px;font-size:13px;color:#0f172a"><i class="fa fa-line-chart" style="color:#2563eb"></i> ' + esc(tx("الإيرادات مقابل المصروفات (6 أشهر)")) + '</h5>' +
			'<div class="aws-cc-chart" id="aws-chart-trend"></div></div>' +
			'<div class="aws-cc-card"><h5 style="margin:0 0 10px;font-size:13px;color:#0f172a"><i class="fa fa-pie-chart" style="color:#2563eb"></i> ' + esc(tx("أعلى المصروفات")) + '</h5>' +
			renderExpenseMix(data.expense_mix) + "</div></div></div>";

		html += '<div class="aws-cc-section"><div class="aws-cc-grid2">' +
			'<div class="aws-cc-card"><h5 style="margin:0 0 10px;font-size:13px;color:#0f172a"><i class="fa fa-money" style="color:#16a34a"></i> ' + esc(tx("حركة النقدية — مقبوضات ومدفوعات (6 أشهر)")) + '</h5>' +
			'<div class="aws-cc-chart" id="aws-chart-cashflow"></div></div>' +
			'<div class="aws-cc-card"><h5 style="margin:0 0 10px;font-size:13px;color:#0f172a"><i class="fa fa-book" style="color:#7c3aed"></i> ' + esc(tx("حركة القيود — عدد القيود وقيمتها (6 أشهر)")) + '</h5>' +
			'<div class="aws-cc-chart" id="aws-chart-je"></div></div></div></div>';

		// inventory
		html += '<div class="aws-cc-section"><h4 class="aws-cc-secttl"><i class="fa fa-cube"></i> ' + esc(tx("إدارة المخزون")) + '</h4>' + renderInventoryPanel(data.inventory || {}) + "</div>";

		// recent ops
		html += '<div class="aws-cc-section"><h4 class="aws-cc-secttl"><i class="fa fa-history"></i> ' + esc(tx("أحدث العمليات")) + '</h4><div class="aws-cc-card">' +
			renderOpsTable(data.recent_ops || []) + "</div></div>";

		// quick actions
		html += '<div class="aws-cc-section"><h4 class="aws-cc-secttl"><i class="fa fa-bolt"></i> ' + esc(tx("الإجراءات السريعة")) + '</h4><div class="aws-cc-card">' + renderQuickActions() + "</div></div>";

		// reports
		html += '<div class="aws-cc-section"><h4 class="aws-cc-secttl"><i class="fa fa-file-text-o"></i> ' + esc(tx("التقارير والتحليلات")) + '</h4><div class="aws-cc-card">' + renderReports() + "</div></div>";

		html += "</div>";
		content.html(html);
		bindCC(data);
	}

	function ccScopeLabel(meta, data) {
		var sc = (meta && meta.scope) || {};
		var parts = [];
		if (sc.company) parts.push(sc.company);
		if (sc.branch) parts.push(sc.branch_label || sc.branch);
		else if (sc.all_branches) parts.push(tx("كل الفروع"));
		if (sc.activity) {
			var al = null;
			((data && data.activities) || []).forEach(function (a) {
				if (a.value === sc.activity) al = a;
			});
			parts.push(al ? (LANG === "en" ? (al.label_en || al.label) : (al.label_ar || al.label)) : sc.activity);
		}
		return parts.join(" · ");
	}

	function filterSelect(id, label, options, current, onChange) {
		var opts = options.map(function (o) {
			return '<option value="' + esc(o.value) + '"' + (String(o.value) === String(current || "") ? " selected" : "") + ">" + esc(o.label) + "</option>";
		}).join("");
		return '<select id="' + id + '" class="form-control input-sm" title="' + esc(label) + '">' + opts + "</select>";
	}

	function bindCC(data) {
		// period filter (org scope is owned by the desk top-bar switcher)
		content.find("#aws-f-period").on("change", function () { state.period = $(this).val(); renderDashboard(); });

		// KPI click → target
		content.find(".aws-kpi").on("click", function () {
			var target = $(this).attr("data-target");
			if (target) kpiTarget(target)();
		});

		// alerts
		content.find(".aws-alert-act").on("click", function () {
			var t = $(this).attr("data-type"), target = $(this).attr("data-target");
			if (t === "report") frappe.set_route("query-report", target);
			else if (t === "list") frappe.set_route("List", target, "List");
			else if (t === "section") {
				// section targets map to existing sidebar sections
				var secMap = { projects: "project", inv: "stockledger", bank: "bank" };
				showSection(secMap[target] || target);
			} else if (t === "route") frappe.set_route(target);
		});

		// project rows
		content.find(".aws-proj-row").on("click", function () {
			openDoc("Project", $(this).attr("data-name"));
		});

		// ops rows + live search (re-renders only the ops card)
		function bindOps(dd) {
			content.find("#aws-ops-q").on("input", function () {
				state.opsFilter = $(this).val();
				var card = content.find(".aws-cc-card").has("#aws-ops-q").first();
				card.html(renderOpsTable(dd.recent_ops || []));
				bindOps(dd);
			});
			content.find(".aws-op-row").on("click", function () {
				var dt = $(this).attr("data-dt");
				if (dt) openDoc(dt, $(this).attr("data-name"));
			});
		}
		bindOps(data);

		// quick actions
		content.find(".aws-qa").on("click", function () {
			var t = $(this).attr("data-t"), m = $(this).attr("data-m");
			if (t.indexOf("page:") === 0) { frappe.set_route(t.slice(5)); return; }
			if (t.indexOf("report:") === 0) { frappe.set_route("query-report", t.slice(7)); return; }
			if (m === "new") newDoc(t); else listAll(t);
		});

		// reports
		content.find(".aws-rep").on("click", function () {
			frappe.set_route("query-report", $(this).attr("data-report"));
		});

		// trend chart
		renderTrendChart(data.trend);
		renderCashflowChart(data.cashflow);
		renderJeChart(data.journal_activity);
	}

	function renderCashflowChart(cf) {
		var el = content.find("#aws-chart-cashflow")[0];
		if (!el || !cf || !cf.labels || !cf.labels.length) return;
		try {
			if (!window.frappe || !frappe.Chart) return;
			new frappe.Chart(el, {
				data: {
					labels: cf.labels.map(monthLabel),
					datasets: [
						{ name: tx("مقبوضات"), values: cf.received || [] },
						{ name: tx("مدفوعات"), values: cf.paid || [] },
					],
				},
				type: "bar",
				height: 240,
				colors: ["#16a34a", "#dc2626"],
				truncateLegends: 0,
				axisOptions: {
					shortenYAxisNumbers: 1,
					xAxisMode: "tick",
					numberFormatter: function (v) { return fmtMoney(v); },
				},
				tooltipOptions: { formatTooltipY: function (v) { return fmtMoney(v); } },
			});
		} catch (e) { /* chart is progressive enhancement */ }
	}

	function renderJeChart(je) {
		var el = content.find("#aws-chart-je")[0];
		if (!el || !je || !je.labels || !je.labels.length) return;
		try {
			if (!window.frappe || !frappe.Chart) return;
			new frappe.Chart(el, {
				data: {
					labels: je.labels.map(monthLabel),
					datasets: [
						{ name: tx("عدد القيود"), values: je.count || [] },
						{ name: tx("قيمة القيود"), values: je.amount || [] },
					],
				},
				type: "line",
				height: 240,
				colors: ["#7c3aed", "#0ea5e9"],
				truncateLegends: 0,
				axisOptions: { shortenYAxisNumbers: 1, xAxisMode: "tick" },
			});
		} catch (e) { /* chart is progressive enhancement */ }
	}

	function renderTrendChart(trend) {
		var el = content.find("#aws-chart-trend")[0];
		if (!el || !trend || !trend.labels || !trend.labels.length) return;
		try {
			if (!window.frappe || !frappe.Chart) return;
			new frappe.Chart(el, {
				data: {
					labels: trend.labels.map(monthLabel),
					datasets: [
						{ name: tx("الإيرادات"), values: trend.revenue || [] },
						{ name: tx("المصروفات"), values: trend.expense || [] },
					],
				},
				type: "bar",
				height: 260,
				colors: ["#2563eb", "#dc2626"],
				truncateLegends: 0,
				axisOptions: {
					shortenYAxisNumbers: 1,
					xAxisMode: "tick",
					numberFormatter: function (v) { return fmtMoney(v); },
				},
				tooltipOptions: { formatTooltipY: function (v) { return fmtMoney(v); } },
			});
		} catch (e) { /* chart is progressive enhancement */ }
	}

	function renderDashboard() {
		injectCCStyles();
		content.html('<div class="aws-cc"><div class="aws-cc-card" style="color:#64748b">' + esc(tx("جارٍ تحميل مركز القيادة المحاسبي…")) + '</div></div>');

		callAPI("omnexa_accounting.accounting_workspace_api.get_command_center", {
			period: state.period || "month",
		}).then(function (data) {
			data = data || {};
			renderCC(data);
			loadChecklist();
		}).catch(function (e) { showError(e); });
	}

	function renderDoctype(cfg) {
		content.html('<div class="aws-table-wrap"><div style="color:#64748b;padding:20px">' + esc(tx("جارٍ التحميل…")) + "</div></div>");

		frappe.model.with_doctype(cfg.doctype).then(function () {
			// Permissions must be evaluated after the DocType meta is synced —
			// a stale cache entry would hide the create/delete affordances.
			delete frappe.perm.doctype_perm[cfg.doctype];
			var canNew = canCreate(cfg.doctype);

			var header =
				'<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">' +
				'<h4 style="margin:0">' + esc(tx(cfg.title)) + '</h4><span id="aws-count" style="font-size:12px;color:#94a3b8;margin-inline-start:10px"></span>' +
				'<input class="aws-sec-search form-control input-sm" placeholder="' + esc(tx("بحث في السجلات…")) + '" style="height:30px;font-size:12px;max-width:240px;margin:0 12px">' +
				'<div>' +
				(canNew ? '<button class="btn btn-primary btn-sm aws-new" style="margin-left:8px">' + esc(tx("+ جديد")) + "</button>" : "") +
				'<button class="btn btn-default btn-sm aws-all">' + esc(tx("عرض الكل")) + "</button>" +
				"</div></div>";
			content.html(header + sectionHelpHtml(cfg._key) + '<div class="aws-table-wrap"><div style="color:#64748b;padding:20px">' + esc(tx("جارٍ التحميل…")) + "</div></div>");

			content.find(".aws-new").on("click", function () { newDoc(cfg.doctype); });
			content.find(".aws-all").on("click", function () { listAll(cfg.doctype); });

			var meta = frappe.get_meta(cfg.doctype) || {};
			var fmap = {};
			(meta.fields || []).forEach(function (d) { fmap[d.fieldname] = d; });
			var cols = cfg.fields.filter(function (f) { return fmap[f]; });
			var fields = ["name", "modified", "docstatus"].concat(cols);
			if (fmap.workflow_state) fields.push("workflow_state");
			var showStatus = !!(meta.is_submittable || fmap.workflow_state);
			var canW = canWrite(cfg.doctype);
			var showActions = true;
			var searchFields = ["name"].concat(cols);
			var lastQ = "";

			function loadRows(q) {
				lastQ = q || "";
				var listArgs = {
					doctype: cfg.doctype,
					fields: JSON.stringify(fields),
					order_by: "modified desc",
					limit_page_length: 15,
				};
				if (lastQ) {
					listArgs.or_filters = JSON.stringify(
						searchFields.map(function (f) { return [f, "like", "%" + lastQ + "%"]; })
					);
				}
				Promise.all([
					callAPI("frappe.client.get_list", listArgs),
					callAPI("frappe.client.get_count", {
						doctype: cfg.doctype,
						filters: "{}",
					}).catch(function () { return null; }),
				]).then(function (res) {
				var rows = res[0];
				var total = res[1];
				if (total !== null && total !== undefined) {
					content.find("#aws-count").text(
						esc(tx("إجمالي السجلات: ")) + Number(total).toLocaleString("en-US")
					);
				}
				var wrap = content.find(".aws-table-wrap");
				if (!rows || !rows.length) {
					var empty = '<div style="padding:34px;text-align:center;color:#94a3b8">' +
						'<i class="fa fa-inbox" style="font-size:26px;display:block;margin-bottom:8px"></i>' +
						esc(tx(lastQ ? "لا توجد نتائج مطابقة." : "لا توجد سجلات بعد.")) +
						(canNew && !lastQ ? '<div style="margin-top:12px"><button class="btn btn-primary btn-sm aws-new-empty">' + esc(tx("+ إنشاء أول سجل")) + "</button></div>" : "") +
						"</div>";
					wrap.html(empty);
					wrap.find(".aws-new-empty").on("click", function () { newDoc(cfg.doctype); });
					return;
				}
				var html = '<table class="table table-bordered table-hover" style="background:#fff">';
				html += "<thead><tr><th>" + esc(tx("الاسم")) + "</th>";
				if (showStatus) html += "<th>" + esc(tx("الحالة")) + "</th>";
				cols.forEach(function (f) {
					var label = fmap[f] && fmap[f].label ? fmap[f].label : f;
					html += "<th>" + esc(typeof __ === "function" ? __(label) : label) + "</th>";
				});
				html += "<th>" + esc(tx("آخر تعديل")) + "</th>";
				if (showActions) html += "<th>" + esc(tx("إجراءات")) + "</th>";
				html += "</tr></thead><tbody>";
				rows.forEach(function (r) {
					html += '<tr class="aws-row" data-name="' + esc(r.name) + '" style="cursor:pointer">';
					html += "<td><b>" + esc(r.name) + "</b></td>";
					if (showStatus) html += "<td>" + statusBadge(r, !!fmap.workflow_state) + "</td>";
					cols.forEach(function (f) { html += "<td>" + fmtField(r[f], fmap[f].fieldtype) + "</td>"; });
					html += "<td style='color:#94a3b8;font-size:12px'>" + fmtField(r.modified, "Datetime") + "</td>";
					if (showActions) {
						html += "<td style='white-space:nowrap'>";
						if (r.docstatus === 0 && meta.is_submittable && canW) {
							html += '<button class="btn btn-xs btn-primary aws-act" data-act="submit" data-name="' + esc(r.name) + '">' + esc(tx("اعتماد")) + "</button> ";
						}
						if (r.docstatus === 1 && canW) {
							html += '<button class="btn btn-xs btn-default aws-act" data-act="cancel" data-name="' + esc(r.name) + '">' + esc(tx("إلغاء")) + "</button> ";
						}
						html += '<button class="btn btn-xs btn-default aws-print" data-name="' + esc(r.name) + '" title="' + esc(tx("طباعة")) + '"><span class="fa fa-print"></span></button>';
						html += "</td>";
					}
					html += "</tr>";
				});
				html += "</tbody></table>";
				wrap.html(html);
				wrap.find(".aws-row").on("click", function () {
					openDoc(cfg.doctype, $(this).attr("data-name"));
				});
				wrap.find(".aws-print").on("click", function (e) {
					e.stopPropagation();
					var name = $(this).attr("data-name");
					window.open(
						"/printview?doctype=" + encodeURIComponent(cfg.doctype) +
						"&name=" + encodeURIComponent(name) +
						"&_lang=" + encodeURIComponent(frappe.boot.lang || "ar"),
						"_blank"
					);
				});
				wrap.find(".aws-act").on("click", function (e) {
					e.stopPropagation();
					var name = $(this).attr("data-name");
					var isSubmit = $(this).attr("data-act") === "submit";
					frappe.confirm(
						(isSubmit ? L("هل أنت متأكد من اعتماد ", "Submit ") : L("هل أنت متأكد من إلغاء ", "Cancel ")) + name + "؟",
						function () {
							var args = isSubmit
								? { doc: JSON.stringify({ doctype: cfg.doctype, name: name }) }
								: { doctype: cfg.doctype, name: name };
							frappe.call({
								method: isSubmit ? "frappe.client.submit" : "frappe.client.cancel",
								args: args,
								callback: function () { loadRows(lastQ); },
								error: function (r) {
									frappe.msgprint({ message: (r._server_messages || tx("تعذر تنفيذ الإجراء")), indicator: "red" });
								},
							});
						}
					);
				});
			}).catch(function (e) {
				content.find(".aws-table-wrap").html(
					'<div style="color:#991b1b;padding:20px">' + esc(tx("تعذر تحميل السجلات: ")) + esc(e.message || e) + "</div>"
				);
			});
			}

			var searchTimer = null;
			content.find(".aws-sec-search").on("input", function () {
				var q = $(this).val();
				clearTimeout(searchTimer);
				searchTimer = setTimeout(function () { loadRows(q); }, 350);
			});

			loadRows("");
		}).catch(function (e) {
			content.find(".aws-table-wrap").html(
				'<div style="color:#991b1b;padding:20px">' + esc(tx("خطأ في تعريف النوع: ")) + esc(e.message || e) + "</div>"
			);
		});
	}

	function renderReport(cfg) {
		content.html('<div class="aws-table-wrap"><div style="color:#64748b;padding:20px">' + esc(tx("جارٍ تحميل المعاينة…")) + "</div></div>");

		var defCompany = "";
		try {
			defCompany = frappe.defaults.get_user_default("Company") || frappe.defaults.get_user_default("company") || "";
		} catch (e) { /* no default company */ }
		var previewFilters = {};
		if (defCompany) previewFilters.company = defCompany;

		callAPI("frappe.desk.query_report.run", {
			report_name: cfg.report,
			filters: JSON.stringify(previewFilters),
		}).then(function (res) {
			res = res || {};
			var cols = res.columns || [];
			var rows = res.result || [];
			var html = '<div style="max-width:100%">';
			html += "<h4>" + esc(tx(cfg.title)) + "</h4>";
			html += '<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:10px 14px;margin:0 0 14px;font-size:12px;line-height:1.7">' +
				'<div style="color:#92400e"><span class="fa fa-lightbulb-o"></span> <b>' + esc(tx("إرشاد:")) + "</b> " +
				esc(L("معاينة أول النتائج بدون فلاتر — التقرير الكامل يتيح تحديد الفترة والفرع والعملة.", "Preview of unfiltered results — the full report lets you set period, branch and currency.")) + "</div></div>";
			if (res.message) {
				html += '<div style="color:#b45309;font-size:12px;margin-bottom:10px">' + esc(res.message) + "</div>";
			}
			if (!cols.length || !rows.length) {
				html += '<div style="padding:30px;text-align:center;color:#94a3b8;background:#fff;border:1px solid #e6eaf0;border-radius:10px">' + esc(tx("لا توجد بيانات للمعاينة.")) + "</div>";
			} else {
				var isObj = rows.length && !Array.isArray(rows[0]);
				html += '<div class="aws-tbl-wrap" style="background:#fff;border:1px solid #e6eaf0;border-radius:10px;overflow:hidden"><table class="aws-tbl" style="width:100%"><thead><tr>';
				cols.forEach(function (c) { html += "<th>" + esc(c.label || c.fieldname || "") + "</th>"; });
				html += "</tr></thead><tbody>";
				rows.slice(0, 8).forEach(function (r) {
					html += "<tr>";
					cols.forEach(function (c, i) {
						var v = isObj ? r[c.fieldname] : r[i];
						html += "<td>" + fmtField(v, c.fieldtype) + "</td>";
					});
					html += "</tr>";
				});
				html += "</tbody></table></div>";
				if (rows.length > 8) {
					html += '<div style="font-size:11px;color:#94a3b8;margin-top:6px">' +
						esc(L("يتم عرض أول 8 صفوف من أصل ", "Showing first 8 of ")) + rows.length +
						esc(L(" — التقرير الكامل يعرض كل النتائج.", " rows — the full report shows everything.")) + "</div>";
				}
			}
			html += '<div style="margin-top:14px">' +
				'<button class="btn btn-primary btn-sm aws-open-report">' + esc(tx("فتح التقرير الكامل")) + "</button>" +
				'<button class="btn btn-default btn-sm aws-back" style="margin-inline-start:8px">' + esc(tx("رجوع")) + "</button></div></div>";
			content.html(html);
			content.find(".aws-open-report").on("click", function () {
				frappe.set_route("query-report", cfg.report);
			});
			content.find(".aws-back").on("click", function () { renderDashboard(); });
		}).catch(function () {
			// Reports with mandatory filters can't preview — fall back to the launcher.
			content.html(
				'<div style="max-width:560px">' +
				"<h4>" + esc(tx(cfg.title)) + "</h4>" +
				'<p style="color:#64748b">' + esc(tx("يفتح التقرير الكامل في وحدة التقارير — بعض التقارير تتطلب تحديد فلاتر أولاً.")) + "</p>" +
				'<button class="btn btn-primary aws-open-report">' + esc(tx("فتح التقرير")) + "</button>" +
				'<button class="btn btn-default aws-back" style="margin-right:8px">' + esc(tx("رجوع")) + "</button>" +
				"</div>"
			);
			content.find(".aws-open-report").on("click", function () {
				frappe.set_route("query-report", cfg.report);
			});
			content.find(".aws-back").on("click", function () { renderDashboard(); });
		});
	}

	function renderPage(cfg) {
		content.html(
			'<div style="max-width:560px">' +
			"<h4>" + esc(tx(cfg.title)) + "</h4>" +
			sectionHelpHtml(cfg._key) +
			'<p style="color:#64748b">' + esc(tx("يفتح في صفحة مستقلة داخل النظام.")) + "</p>" +
			'<button class="btn btn-primary aws-open-page">' + esc(tx("فتح")) + "</button>" +
			'<button class="btn btn-default aws-back" style="margin-right:8px">' + esc(tx("رجوع")) + "</button>" +
			"</div>"
		);
		content.find(".aws-open-page").on("click", function () {
			frappe.set_route(cfg.route);
		});
		content.find(".aws-back").on("click", function () { renderDashboard(); });
	}

	function renderPeriods() {
		content.html('<div class="aws-table-wrap"><div style="color:#64748b;padding:20px">' + esc(tx("جارٍ التحميل…")) + "</div></div>");
		callAPI("omnexa_accounting.accounting_workspace_api.get_fiscal_periods", {})
			.then(function (res) {
				var rows = (res && res.periods) || [];
				var canManage = !!(res && res.can_manage);
				var h = '<div style="max-width:900px">' +
					"<h4>" + esc(tx("الفترات المحاسبية")) + "</h4>" +
					sectionHelpHtml("periods") +
					'<p style="color:#64748b">' + esc(tx("الفترة المقفلة تمنع أي ترحيل جديد على تاريخها. إقفال الفترة وإعادة فتحها يتم من مستند السنة المالية مع ضوابط الصلاحيات والفصل بين المهام.")) + "</p>";
				if (!rows.length) {
					h += '<div class="aws-empty">' + esc(tx("لا توجد فترات معرفة.")) + "</div>";
				} else {
					h += '<div class="aws-tbl-wrap"><table class="aws-tbl" style="width:100%"><thead><tr>' +
						"<th>" + esc(tx("السنة المالية")) + "</th><th>" + esc(tx("الفترة")) + "</th>" +
						"<th>" + esc(tx("من")) + "</th><th>" + esc(tx("إلى")) + "</th>" +
						"<th>" + esc(tx("الحالة")) + "</th><th>" + esc(tx("أقفلها")) + "</th><th></th></tr></thead><tbody>";
					rows.forEach(function (r) {
						var badge = r.frozen
							? '<span style="background:#fee2e2;color:#991b1b;padding:2px 10px;border-radius:10px;font-size:12px;font-weight:600">' + esc(tx("مقفلة")) + "</span>"
							: '<span style="background:#dcfce7;color:#166534;padding:2px 10px;border-radius:10px;font-size:12px;font-weight:600">' + esc(tx("مفتوحة")) + "</span>";
						var meta = r.frozen
							? esc((r.frozen_by || "") + (r.frozen_on ? " · " + r.frozen_on.slice(0, 10) : ""))
							: "—";
						h += "<tr><td>" + esc(r.fiscal_year) + "</td><td>" + esc(r.period_name || "—") +
							"</td><td>" + esc(r.start) + "</td><td>" + esc(r.end) +
							"</td><td>" + badge + "</td><td style='font-size:12px;color:#64748b'>" + meta + "</td>" +
							'<td><button class="btn btn-default btn-xs aws-open-fy" data-name="' + esc(r.fiscal_year) + '">' + esc(tx("فتح")) + "</button></td></tr>";
					});
					h += "</tbody></table></div>";
					if (!canManage) {
						h += '<p style="color:#94a3b8;font-size:12px;margin-top:8px">' + esc(tx("تعديل حالة الفترة يتطلب صلاحية Accounts Manager أو System Manager.")) + "</p>";
					}
				}
				h += '<button class="btn btn-default aws-back" style="margin-top:14px">' + esc(tx("رجوع")) + "</button></div>";
				content.html(h);
				content.find(".aws-open-fy").on("click", function () {
					frappe.set_route("Form", "Fiscal Year", $(this).attr("data-name"));
				});
				content.find(".aws-back").on("click", function () { renderDashboard(); });
			})
			.catch(function (e) { showError(e); });
	}

	function renderSetup() {
		content.html(
			'<div style="max-width:560px">' +
			"<h4>" + esc(tx("معالج إعداد النشاط")) + "</h4>" +
			sectionHelpHtml("setup") +
			'<p style="color:#64748b">' + esc(tx("يحدد نشاط الشركة (صحة/تعليم/إنشاءات/خدمات...) ويفعّل الحقول والاقتراحات المناسبة.")) + "</p>" +
			'<button class="btn btn-primary aws-wizard">' + esc(tx("فتح المعالج")) + "</button>" +
			'<button class="btn btn-default aws-back" style="margin-right:8px">' + esc(tx("رجوع")) + "</button>" +
			"</div>"
		);
		content.find(".aws-wizard").on("click", function () {
			frappe.set_route("activity-setup-wizard");
		});
		content.find(".aws-back").on("click", function () { renderDashboard(); });
	}

	showSection("dashboard");
};
