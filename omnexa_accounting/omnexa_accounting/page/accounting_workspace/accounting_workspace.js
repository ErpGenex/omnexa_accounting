frappe.pages["accounting-workspace"].on_page_load = function (wrapper) {
	var page = frappe.ui.make_app_page({
		parent: wrapper,
		title: "مساحة العمل المحاسبية",
		single_column: true,
	});

	var state = { section: "dashboard", company: null, ctx: null, branch: null, activity: null, period: "month", opsFilter: "" };

	var SECTIONS = {
		dashboard: { title: "لوحة التحكم", kind: "dashboard" },

		sinv: {
			title: "فواتير المبيعات",
			kind: "doctype",
			doctype: "Sales Invoice",
			fields: ["customer", "posting_date", "grand_total", "status"],
		},
		sq: {
			title: "عروض أسعار المبيعات",
			kind: "doctype",
			doctype: "Sales Quotation",
			fields: ["party_name", "transaction_date", "grand_total", "status"],
		},
		so: {
			title: "أوامر بيع المبيعات",
			kind: "doctype",
			doctype: "Sales Order",
			fields: ["customer", "transaction_date", "grand_total", "status"],
		},
		dn: {
			title: "أذونات التسليم",
			kind: "doctype",
			doctype: "Delivery Note",
			fields: ["customer", "posting_date", "grand_total", "status"],
		},

		pinv: {
			title: "فواتير المشتريات",
			kind: "doctype",
			doctype: "Purchase Invoice",
			fields: ["supplier", "posting_date", "grand_total", "status"],
		},
		pq: {
			title: "عروض أسعار المشتريات",
			kind: "doctype",
			doctype: "Purchase Quotation",
			fields: ["supplier_name", "transaction_date", "grand_total", "status"],
		},
		po: {
			title: "أوامر شراء",
			kind: "doctype",
			doctype: "Purchase Order",
			fields: ["supplier", "transaction_date", "grand_total", "status"],
		},
		pr: {
			title: "إشعارات الاستلام",
			kind: "doctype",
			doctype: "Purchase Receipt",
			fields: ["supplier", "posting_date", "grand_total", "status"],
		},

		je: {
			title: "القيود اليومية",
			kind: "doctype",
			doctype: "Journal Entry",
			fields: ["voucher_type", "posting_date", "total_debit", "total_credit"],
		},
		pe: {
			title: "سندات الدفع والقبض",
			kind: "doctype",
			doctype: "Payment Entry",
			fields: ["payment_type", "party", "posting_date", "paid_amount"],
		},

		item: {
			title: "الأصناف",
			kind: "doctype",
			doctype: "Item",
			fields: ["item_name", "item_group", "stock_uom"],
		},
		warehouse: {
			title: "المستودعات",
			kind: "doctype",
			doctype: "Warehouse",
			fields: ["warehouse_name", "company"],
		},
		stock: {
			title: "حركات المخزون",
			kind: "doctype",
			doctype: "Stock Entry",
			fields: ["stock_entry_type", "posting_date", "purpose"],
		},

		payroll: {
			title: "مسير الرواتب",
			kind: "doctype",
			doctype: "HR Payroll Entry",
			fields: ["company", "posting_date", "start_date", "end_date"],
		},
		salary: {
			title: "قسائم الرواتب",
			kind: "doctype",
			doctype: "HR Salary Slip",
			fields: ["employee", "posting_date", "gross_pay", "net_pay"],
		},
		employee: {
			title: "الموظفون",
			kind: "doctype",
			doctype: "Employee",
			fields: ["employee_name", "department", "designation"],
		},

		customer: {
			title: "العملاء",
			kind: "doctype",
			doctype: "Customer",
			fields: ["customer_name", "customer_type", "customer_group"],
		},
		supplier: {
			title: "الموردون",
			kind: "doctype",
			doctype: "Supplier",
			fields: ["supplier_name", "supplier_group"],
		},

		activity: {
			title: "الأنشطة",
			kind: "doctype",
			doctype: "Activity",
			fields: ["activity_name"],
		},
		project: {
			title: "المشروعات",
			kind: "doctype",
			doctype: "Project",
			fields: ["project_name", "status", "company"],
		},
		costcenter: {
			title: "مراكز التكلفة",
			kind: "doctype",
			doctype: "Cost Center",
			fields: ["cost_center_name", "company", "is_group"],
		},
		budget: {
			title: "الميزانيات",
			kind: "doctype",
			doctype: "Budget",
			fields: ["budget_against", "company", "fiscal_year"],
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
			fields: ["treasury_name", "type", "company", "currency", "status"],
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
			fields: ["bank_account", "statement_date", "closing_balance_statement", "closing_balance_book", "difference_amount", "status"],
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
			fields: ["item", "warehouse", "qty_in", "qty_out", "posting_date", "voucher_type"],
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
		{ header: "المخزون والأجور" },
		{ label: "الأصناف", key: "item" },
		{ label: "المستودعات", key: "warehouse" },
		{ label: "حركات المخزون", key: "stock" },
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

	// ---------- helpers ----------

	function callAPI(method, args) {
		return new Promise(function (resolve, reject) {
			var settled = false;
			var timer = setTimeout(function () {
				if (!settled) {
					settled = true;
					reject(new Error("انتهت مهلة الطلب: " + method));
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
					reject(new Error("فشل الطلب: " + method));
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
			"هل أنت متأكد من حذف " + name + "؟ لا يمكن التراجع عن هذا الإجراء.",
			function () {
				frappe.call({
					method: "frappe.client.delete",
					args: { doctype: doctype, name: name },
					callback: function () { if (done) done(); },
					error: function (r) {
						frappe.msgprint({ message: (r._server_messages || "تعذر الحذف"), indicator: "red" });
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
	var content = $('<div class="aws-content"></div>').css({
		flex: 1, "overflow-y": "auto", "padding": "20px", "background-color": "#f8fafc",
	});
	page.main.append(sidebar).append(content);

	NAV.forEach(function (item) {
		if (item.header) {
			sidebar.append(
				$('<div></div>').text(item.header).css({
					padding: "14px 20px 4px", "font-size": "11px", "font-weight": 700,
					color: "#94a3b8", "letter-spacing": "0.05em",
				})
			);
			return;
		}
		var el = $('<div class="aws-nav-item"></div>').text(item.label).css({
			padding: "8px 20px", cursor: "pointer", "font-size": "13px",
			"border-right": "3px solid transparent", "transition": "all .15s",
		});
		el.attr("data-key", item.key);
		el.on("click", function () { showSection(item.key); });
		el.on("mouseenter", function () { if (state.section !== item.key) el.css("background-color", "#f1f5f9"); });
		el.on("mouseleave", function () { if (state.section !== item.key) el.css("background-color", "transparent"); });
		sidebar.append(el);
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
		state.section = key;
		highlight(key);
		var cfg = SECTIONS[key];
		if (!cfg) return;
		content.empty();
		try {
			if (cfg.kind === "doctype") renderDoctype(cfg);
			else if (cfg.kind === "report") renderReport(cfg);
			else if (cfg.kind === "page") renderPage(cfg);
			else if (cfg.kind === "setup") renderSetup(cfg);
			else renderDashboard(cfg);
		} catch (e) {
			showError(e);
		}
	}

	function showError(e) {
		content.html(
			'<div style="background:#fef2f2;border:1px solid #fecaca;color:#991b1b;padding:16px;border-radius:8px">' +
			"<b>خطأ:</b> " + esc(e && e.message ? e.message : e) + "</div>"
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
		if (!win || !win.from_date) return win ? win.label : "";
		var f = String(win.from_date).slice(0, 10), t = String(win.to_date).slice(0, 10);
		return win.label + " (" + f + " ← " + t + ")";
	}

	function monthLabel(ym) {
		var AR = ["ينا","فبر","مار","أبر","ماي","يون","يول","أغس","سبت","أكت","نوف","ديس"];
		var p = ym.split("-");
		return AR[parseInt(p[1], 10) - 1] + " " + p[0].slice(2);
	}

	function kpiTarget(t) {
		var map = {
			rp_pl: function () { frappe.set_route("query-report", "Profit and Loss Statement"); },
			rp_ar: function () { frappe.set_route("query-report", "Receivables Aging"); },
			rp_ap: function () { frappe.set_route("query-report", "Payables Aging"); },
			bank: function () { showSection("bank"); },
			inv: function () { frappe.set_route("query-report", "Inventory Valuation Summary"); },
			project: function () { showSection("project"); },
		};
		return map[t] || function () {};
	}

	function kpiToneColor(tone) {
		return { ok: "#059669", warn: "#d97706", bad: "#dc2626", info: "#2563eb" }[tone] || "#2563eb";
	}

	function renderKpiCard(k) {
		var delta = "";
		if (k.delta !== null && k.delta !== undefined) {
			var up = k.delta > 0, flat = k.delta === 0;
			// invert metrics: rising expenses/overdues are bad
			var good = k.invert ? !up : up;
			var cls = flat ? "flat" : (good ? "up" : "down");
			var arrow = flat ? "" : (up ? "▲ " : "▼ ");
			delta = '<span class="aws-kpi-delta ' + cls + '">' + arrow + Math.abs(k.delta).toFixed(1) + "%</span>";
		}
		var val = k.money ? fmtMoney(k.value) : esc(k.value);
		return (
			'<div class="aws-cc-card aws-kpi" data-key="' + esc(k.key || "") + '" data-target="' + esc(k.target || "") + '" title="' + esc(k.tooltip || "") + '">' +
			'<div class="aws-kpi-ic" style="--kc:' + kpiToneColor(k.tone) + '"><i class="fa fa-' + k.icon + '"></i></div>' +
			'<div style="min-width:0">' +
			'<div class="aws-cc-label">' + esc(k.label) + ' <i class="fa fa-info-circle"></i></div>' +
			'<div class="aws-kpi-val">' + val + (k.money && state.cc && state.cc.meta.currency ? "<small>" + esc(state.cc.meta.currency) + "</small>" : "") + delta + "</div>" +
			'<div class="aws-kpi-sub">' + (k.prev !== null && k.prev !== undefined ? "السابق: " + fmtMoney(k.prev) : "رصيد حالي") + "</div>" +
			"</div></div>"
		);
	}

	function renderAlert(a) {
		var act = a.action || {};
		var btnType = act.type === "report" ? "report" : act.type === "list" ? "list" : act.type === "section" ? "section" : "route";
		return (
			'<div class="aws-alert ' + esc(a.severity || "info") + '">' +
			'<i class="fa fa-' + esc(a.icon || "info-circle") + '"></i>' +
			'<div style="flex:1;min-width:0"><b>' + esc(a.title) + "</b><span>" + esc(a.detail || "") + "</span>" +
			(act.label ? '<button class="btn btn-xs btn-default aws-alert-act" data-type="' + btnType + '" data-target="' + esc(act.target || "") + '">' + esc(act.label) + "</button>" : "") +
			"</div></div>"
		);
	}

	function renderProjectsTable(projects) {
		if (!projects || !projects.length) return '<div class="aws-empty">لا توجد بيانات مشروعات</div>';
		var html = '<div class="aws-tbl-wrap"><table class="aws-tbl"><thead><tr>' +
			"<th>المشروع</th><th>الحالة</th><th>التقدم</th><th>قيمة العقد</th><th>الميزانية</th>" +
			"<th>الإيرادات</th><th>المصروفات</th><th>صافي الربح</th><th>استهلاك الميزانية</th></tr></thead><tbody>";
		projects.forEach(function (p) {
			var pct = p.budget_used_pct;
			var bar = pct === null || pct === undefined ? '<span style="color:#94a3b8">—</span>'
				: '<div style="display:flex;align-items:center;gap:6px"><div class="aws-prog' + (pct > 100 ? " over" : "") + '"><i style="width:' + Math.min(pct, 100) + '%"></i></div><span style="font-size:11px;font-weight:700">' + pct.toFixed(0) + "%</span></div>";
			var profitCls = p.profit >= 0 ? "color:#047857" : "color:#b91c1c";
			html += '<tr class="aws-proj-row" data-name="' + esc(p.name) + '">' +
				"<td><b>" + esc(p.project_name) + '</b><div style="font-size:10px;color:#94a3b8">' + esc(p.name) + "</div></td>" +
				"<td><span class=\"aws-chip " + (p.status === "Active" ? "ok" : "muted") + "\">" + esc(p.status || "—") + "</span></td>" +
				"<td>" + (p.progress === null ? "—" : p.progress + "%") + "</td>" +
				"<td>" + fmtMoney(p.contract_value) + "</td><td>" + fmtMoney(p.approved_budget) + "</td>" +
				"<td>" + fmtMoney(p.revenue) + "</td><td>" + fmtMoney(p.expense) + "</td>" +
				'<td style="font-weight:700;' + profitCls + '">' + fmtMoney(p.profit) + "</td><td>" + bar + "</td></tr>";
		});
		return html + "</tbody></table></div>";
	}

	function renderExpenseMix(mix) {
		if (!mix || !mix.length) return '<div class="aws-empty">لا توجد مصروفات في الفترة</div>';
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
		[["قيمة المخزون", fmtMoney(inv.value)], ["أصناف برصيد", inv.items_with_stock],
		 ["وارد الفترة", inv.qty_in], ["منصرف الفترة", inv.qty_out],
		 ["تحويلات مخزنية", inv.transfers]].forEach(function (s) {
			html += '<div class="aws-stat"><b>' + esc(s[1]) + '</b><span>' + esc(s[0]) + "</span></div>";
		});
		html += "</div>";

		if (inv.by_warehouse && inv.by_warehouse.length) {
			html += '<div class="aws-tbl-wrap" style="margin-bottom:14px"><table class="aws-tbl"><thead><tr><th>المستودع</th><th>القيمة</th><th>الأصناف</th></tr></thead><tbody>';
			inv.by_warehouse.forEach(function (w) {
				html += "<tr><td><b>" + esc(w.warehouse) + "</b></td><td>" + fmtMoney(w.value) + "</td><td>" + w.items + "</td></tr>";
			});
			html += "</tbody></table></div>";
		}

		var side = "";
		if (inv.low_stock && inv.low_stock.length) {
			side += '<div style="margin-bottom:12px"><b style="font-size:12px;color:#b45309"><i class="fa fa-exclamation-triangle"></i> أصناف تحت حد الطلب</b><ul style="margin:6px 0 0;padding-inline-start:18px;font-size:12px;color:#475569">';
			inv.low_stock.forEach(function (r) {
				side += "<li>" + esc(r.item_name || r.item_code) + " — متاح " + fmtMoney(r.qty) + " / حد " + fmtMoney(r.reorder_level) + "</li>";
			});
			side += "</ul></div>";
		}
		if (inv.dead_stock && inv.dead_stock.length) {
			side += '<div><b style="font-size:12px;color:#64748b"><i class="fa fa-archive"></i> أصناف راكدة (90+ يوم)</b><ul style="margin:6px 0 0;padding-inline-start:18px;font-size:12px;color:#475569">';
			inv.dead_stock.forEach(function (r) {
				side += "<li>" + esc(r.item_name || r.item_code) + " — " + fmtMoney(r.qty) + " (آخر حركة " + esc(r.last_move) + ")</li>";
			});
			side += "</ul></div>";
		}
		if (side) html += '<div style="border-top:1px solid #f1f5f9;padding-top:12px">' + side + "</div>";

		if (inv.recent && inv.recent.length) {
			html += '<div style="margin-top:14px"><b style="font-size:12px;color:#334155">أحدث حركات المخزون</b>';
			html += '<div class="aws-tbl-wrap" style="margin-top:6px"><table class="aws-tbl"><thead><tr><th>التاريخ</th><th>الصنف</th><th>المستودع</th><th>وارد</th><th>منصرف</th><th>المستند</th></tr></thead><tbody>';
			inv.recent.forEach(function (r) {
				html += "<tr><td>" + esc(r.date) + "</td><td>" + esc(r.item_name || r.item) + "</td><td>" + esc(r.warehouse) +
					"</td><td>" + fmtMoney(r.qty_in) + "</td><td>" + fmtMoney(r.qty_out) + "</td><td style='font-size:11px;color:#64748b'>" + esc(r.voucher) + (r.project ? " · " + esc(r.project) : "") + "</td></tr>";
			});
			html += "</tbody></table></div></div>";
		}
		return html + "</div>";
	}

	var OPS_TYPES = {
		"Journal Entry": "Journal Entry", "Sales Invoice": "Sales Invoice",
		"Purchase Invoice": "Purchase Invoice", "Payment Entry": "Payment Entry",
		"Stock Entry": "Stock Entry", "Delivery Note": "Delivery Note",
		"Purchase Receipt": "Purchase Receipt",
	};

	function renderOpsTable(ops) {
		var filtered = ops;
		if (state.opsFilter) {
			var q = state.opsFilter.toLowerCase();
			filtered = ops.filter(function (o) {
				return (o.name + " " + o.party + " " + o.project + " " + o.label + " " + o.owner).toLowerCase().indexOf(q) !== -1;
			});
		}
		var html = '<input class="form-control aws-ops-search" id="aws-ops-q" placeholder="بحث في العمليات (رقم، طرف، مشروع، مستخدم)…" value="' + esc(state.opsFilter) + '">';
		if (!filtered.length) {
			return html + '<div class="aws-empty">لا توجد عمليات مطابقة</div>';
		}
		html += '<div class="aws-tbl-wrap"><table class="aws-tbl"><thead><tr>' +
			"<th>التاريخ</th><th>النوع</th><th>المرجع</th><th>المشروع</th><th>الطرف</th><th>المبلغ</th><th>الحالة</th><th>المستخدم</th></tr></thead><tbody>";
		filtered.forEach(function (o) {
			html += '<tr class="aws-op-row" data-dt="' + esc(OPS_TYPES[o.doctype] || "") + '" data-name="' + esc(o.name) + '">' +
				"<td>" + esc(o.date) + "</td>" +
				'<td><span class="aws-chip info">' + esc(o.label) + "</span></td>" +
				'<td><b>' + esc(o.name) + "</b>" + (o.sub ? '<div style="font-size:10px;color:#94a3b8">' + esc(o.sub) + "</div>" : "") + "</td>" +
				"<td>" + esc(o.project || "—") + "</td>" +
				"<td>" + esc(o.party || "—") + "</td>" +
				"<td>" + (o.amount ? fmtMoney(o.amount) : "—") + "</td>" +
				'<td><span class="aws-chip ' + esc(o.tone) + '">' + esc(o.status) + "</span></td>" +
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
			["fa-folder-open", "المشروعات", "Project", "list"],
			["fa-pie-chart", "لوحة المشروع", "page:project-dashboard", "route"],
			["fa-magic", "معالج مشروع", "page:pm-project-wizard", "route"],
			["fa-line-chart", "تكلفة المشروع", "report:Project Cost Ledger", "route"],
			["fa-money", "ربحية المشروع", "report:Project Profitability Report", "route"],
		]},
	];

	function renderQuickActions() {
		var perms = (state.cc && state.cc.permissions) || {};
		var html = "";
		QUICK_GROUPS.forEach(function (g) {
			html += '<div class="aws-qa-group"><h5><i class="fa fa-' + g.icon + '"></i> ' + esc(g.title) + "</h5><div class=\"aws-qa-row\">";
			g.items.forEach(function (it) {
				var target = it[2], mode = it[3];
				var allowed = true;
				if (mode === "new") {
					// prefer server-computed perms; fall back to client check
					allowed = perms[target] ? !!perms[target].create : canCreate(target);
				}
				if (!allowed) return;
				html += '<button class="btn btn-default btn-sm aws-qa" data-t="' + esc(target) + '" data-m="' + mode + '">' +
					'<i class="fa ' + it[0] + '"></i> ' + esc(it[1]) + "</button>";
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
			html += '<div class="aws-cat">' + esc(g.cat) + '</div><div class="aws-rep-grid">';
			g.items.forEach(function (it) {
				html += '<div class="aws-rep" data-report="' + esc(it[0]) + '"><i class="fa fa-file-text-o"></i> ' + esc(it[1]) + "</div>";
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
		var scopeLabel = meta.scope_label || meta.company || "—";
		html += '<div class="aws-cc-head"><div>' +
			'<h3 class="aws-cc-title"><i class="fa fa-balance-scale" style="color:#2563eb;margin-inline-end:8px"></i>مركز القيادة المحاسبي</h3>' +
			'<div class="aws-cc-sub"><i class="fa fa-sitemap" style="color:#94a3b8"></i> ' + esc(scopeLabel) +
			" · " + esc(periodLabel(win)) +
			(meta.currency ? " · " + esc(meta.currency) : "") + "</div></div>" +
			'<div class="aws-cc-filters">' +
			filterSelect("aws-f-period", "الفترة", [
				{ value: "month", label: "هذا الشهر" }, { value: "quarter", label: "هذا الربع" },
				{ value: "year", label: "هذه السنة" }, { value: "all", label: "كل الفترات" },
			], state.period, function (v) { state.period = v; renderDashboard(); }) +
			"</div></div>";

		if (data.restricted) {
			html += '<div class="aws-cc-card" style="color:#64748b">لا تملك صلاحية المحاسبة لعرض المؤشرات المالية. تواصل مع مدير الحسابات.</div></div>';
			content.html(html);
			return;
		}

		// KPI strip
		html += '<div class="aws-cc-kpis">';
		(data.kpis || []).forEach(function (k) { html += renderKpiCard(k); });
		html += "</div>";

		// alerts
		if (data.alerts && data.alerts.length) {
			html += '<div class="aws-cc-section"><h4 class="aws-cc-secttl"><i class="fa fa-bell"></i> التنبيهات والإجراءات المطلوبة</h4><div class="aws-alerts">';
			data.alerts.forEach(function (a) { html += renderAlert(a); });
			html += "</div></div>";
		}

		// projects + analytics
		html += '<div class="aws-cc-section"><h4 class="aws-cc-secttl"><i class="fa fa-briefcase"></i> التحليل المالي للمشروعات</h4>' +
			'<div class="aws-cc-card"><div class="aws-tbl-wrap">' + renderProjectsTable(data.projects) + "</div></div></div>";

		html += '<div class="aws-cc-section"><div class="aws-cc-grid2">' +
			'<div class="aws-cc-card"><h5 style="margin:0 0 10px;font-size:13px;color:#0f172a"><i class="fa fa-line-chart" style="color:#2563eb"></i> الإيرادات مقابل المصروفات (6 أشهر)</h5>' +
			'<div class="aws-cc-chart" id="aws-chart-trend"></div></div>' +
			'<div class="aws-cc-card"><h5 style="margin:0 0 10px;font-size:13px;color:#0f172a"><i class="fa fa-pie-chart" style="color:#2563eb"></i> أعلى المصروفات</h5>' +
			renderExpenseMix(data.expense_mix) + "</div></div></div>";

		// inventory
		html += '<div class="aws-cc-section"><h4 class="aws-cc-secttl"><i class="fa fa-cube"></i> إدارة المخزون</h4>' + renderInventoryPanel(data.inventory || {}) + "</div>";

		// recent ops
		html += '<div class="aws-cc-section"><h4 class="aws-cc-secttl"><i class="fa fa-history"></i> أحدث العمليات</h4><div class="aws-cc-card">' +
			renderOpsTable(data.recent_ops || []) + "</div></div>";

		// quick actions
		html += '<div class="aws-cc-section"><h4 class="aws-cc-secttl"><i class="fa fa-bolt"></i> الإجراءات السريعة</h4><div class="aws-cc-card">' + renderQuickActions() + "</div></div>";

		// reports
		html += '<div class="aws-cc-section"><h4 class="aws-cc-secttl"><i class="fa fa-file-text-o"></i> التقارير والتحليلات</h4><div class="aws-cc-card">' + renderReports() + "</div></div>";

		html += "</div>";
		content.html(html);
		bindCC(data);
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
						{ name: "الإيرادات", values: trend.revenue || [] },
						{ name: "المصروفات", values: trend.expense || [] },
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
		content.html('<div class="aws-cc"><div class="aws-cc-card" style="color:#64748b">جارٍ تحميل مركز القيادة المحاسبي…</div></div>');

		callAPI("omnexa_accounting.accounting_workspace_api.get_command_center", {
			period: state.period || "month",
		}).then(function (data) {
			data = data || {};
			renderCC(data);
		}).catch(function (e) { showError(e); });
	}

	function renderDoctype(cfg) {
		content.html('<div class="aws-table-wrap"><div style="color:#64748b;padding:20px">جارٍ التحميل…</div></div>');

		frappe.model.with_doctype(cfg.doctype).then(function () {
			// Permissions must be evaluated after the DocType meta is synced —
			// a stale cache entry would hide the create/delete affordances.
			delete frappe.perm.doctype_perm[cfg.doctype];
			var canNew = canCreate(cfg.doctype);

			var header =
				'<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">' +
				'<h4 style="margin:0">' + esc(cfg.title) + "</h4>" +
				'<div>' +
				(canNew ? '<button class="btn btn-primary btn-sm aws-new" style="margin-left:8px">+ جديد</button>' : "") +
				'<button class="btn btn-default btn-sm aws-all">عرض الكل</button>' +
				"</div></div>";
			content.html(header + '<div class="aws-table-wrap"><div style="color:#64748b;padding:20px">جارٍ التحميل…</div></div>');

			content.find(".aws-new").on("click", function () { newDoc(cfg.doctype); });
			content.find(".aws-all").on("click", function () { listAll(cfg.doctype); });

			var meta = frappe.get_meta(cfg.doctype) || {};
			var fmap = {};
			(meta.fields || []).forEach(function (d) { fmap[d.fieldname] = d; });
			var cols = cfg.fields.filter(function (f) { return fmap[f]; });
			var fields = ["name", "modified"].concat(cols);

			callAPI("frappe.client.get_list", {
				doctype: cfg.doctype,
				fields: JSON.stringify(fields),
				order_by: "modified desc",
				limit_page_length: 15,
			}).then(function (rows) {
				var wrap = content.find(".aws-table-wrap");
				if (!rows || !rows.length) {
					wrap.html('<div style="padding:30px;text-align:center;color:#94a3b8">لا توجد سجلات</div>');
					return;
				}
				var html = '<table class="table table-bordered table-hover" style="background:#fff">';
				html += "<thead><tr><th>الاسم</th>";
				cols.forEach(function (f) {
					var label = fmap[f] && fmap[f].label ? fmap[f].label : f;
					html += "<th>" + esc(label) + "</th>";
				});
				html += "<th>آخر تعديل</th></tr></thead><tbody>";
				rows.forEach(function (r) {
					html += '<tr class="aws-row" data-name="' + esc(r.name) + '" style="cursor:pointer">';
					html += "<td><b>" + esc(r.name) + "</b></td>";
					cols.forEach(function (f) { html += "<td>" + fmt(r[f]) + "</td>"; });
					html += "<td style='color:#94a3b8;font-size:12px'>" + esc((r.modified || "").slice(0, 10)) + "</td>";
					html += "</tr>";
				});
				html += "</tbody></table>";
				wrap.html(html);
				wrap.find(".aws-row").on("click", function () {
					openDoc(cfg.doctype, $(this).attr("data-name"));
				});
			}).catch(function (e) {
				content.find(".aws-table-wrap").html(
					'<div style="color:#991b1b;padding:20px">تعذر تحميل السجلات: ' + esc(e.message || e) + "</div>"
				);
			});
		}).catch(function (e) {
			content.find(".aws-table-wrap").html(
				'<div style="color:#991b1b;padding:20px">خطأ في تعريف النوع: ' + esc(e.message || e) + "</div>"
			);
		});
	}

	function renderReport(cfg) {
		content.html(
			'<div style="max-width:560px">' +
			'<h4>' + esc(cfg.title) + "</h4>" +
			'<p style="color:#64748b">يفتح التقرير الكامل في وحدة التقارير.</p>' +
			'<button class="btn btn-primary aws-open-report">فتح التقرير</button>' +
			'<button class="btn btn-default aws-back" style="margin-right:8px">رجوع</button>' +
			"</div>"
		);
		content.find(".aws-open-report").on("click", function () {
			frappe.set_route("query-report", cfg.report);
		});
		content.find(".aws-back").on("click", function () { renderDashboard(); });
	}

	function renderPage(cfg) {
		content.html(
			'<div style="max-width:560px">' +
			"<h4>" + esc(cfg.title) + "</h4>" +
			'<p style="color:#64748b">يفتح في صفحة مستقلة داخل النظام.</p>' +
			'<button class="btn btn-primary aws-open-page">فتح</button>' +
			'<button class="btn btn-default aws-back" style="margin-right:8px">رجوع</button>' +
			"</div>"
		);
		content.find(".aws-open-page").on("click", function () {
			frappe.set_route(cfg.route);
		});
		content.find(".aws-back").on("click", function () { renderDashboard(); });
	}

	function renderSetup() {
		content.html(
			'<div style="max-width:560px">' +
			"<h4>معالج إعداد النشاط</h4>" +
			'<p style="color:#64748b">يحدد نشاط الشركة (صحة/تعليم/إنشاءات/خدمات...) ويفعّل الحقول والاقتراحات المناسبة.</p>' +
			'<button class="btn btn-primary aws-wizard">فتح المعالج</button>' +
			'<button class="btn btn-default aws-back" style="margin-right:8px">رجوع</button>' +
			"</div>"
		);
		content.find(".aws-wizard").on("click", function () {
			frappe.set_route("activity-setup-wizard");
		});
		content.find(".aws-back").on("click", function () { renderDashboard(); });
	}

	showSection("dashboard");
};
