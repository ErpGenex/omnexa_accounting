frappe.pages["accounting-workspace"].on_page_load = function (wrapper) {
	var page = frappe.ui.make_app_page({
		parent: wrapper,
		title: "مساحة العمل المحاسبية",
		single_column: true,
	});

	var state = { section: "dashboard", company: null, ctx: null };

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

	// ---------- dashboard (role-aware, live context) ----------

	function dashHeader(ctx) {
		var badgeStyle = "display:inline-block;padding:3px 10px;border-radius:20px;font-size:11px;font-weight:700;";
		var roleBadge = ctx.is_manager
			? '<span style="' + badgeStyle + 'background:#ecfdf5;color:#047857">مدير حسابات</span>'
			: '<span style="' + badgeStyle + 'background:#eff6ff;color:#1d4ed8">محاسب</span>';
		return (
			'<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:18px">' +
			'<div><h3 style="margin:0">لوحة التحكم</h3>' +
			'<div style="color:#64748b;font-size:12px;margin-top:2px">' + esc(ctx.company || "—") + "</div></div>" +
			'<div style="display:flex;align-items:center;gap:10px">' + roleBadge + companySelect(ctx) + "</div></div>"
		);
	}

	function companySelect(ctx) {
		var opts = (state.companies || []).map(function (c) {
			return '<option value="' + esc(c.name) + '"' + (c.name === ctx.company ? " selected" : "") + ">" + esc(c.name) + "</option>";
		}).join("");
		return '<select id="aws-company" class="form-control" style="width:auto;min-width:160px">' + opts + "</select>";
	}

	function bindCompanySelect() {
		content.find("#aws-company").on("change", function () {
			state.company = $(this).val();
			renderDashboard();
		});
	}

	function kpiCard(icon, label, value, key) {
		return (
			'<div class="aws-card" data-key="' + (key || "") + '" style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:16px;cursor:' + (key ? "pointer" : "default") + ';box-shadow:0 1px 2px rgba(0,0,0,.04);display:flex;align-items:center;gap:12px">' +
			'<div style="width:42px;height:42px;border-radius:10px;background:#eff6ff;color:#1d4ed8;display:flex;align-items:center;justify-content:center;font-size:18px"><i class="fa ' + icon + '"></i></div>' +
			'<div><div style="font-size:22px;font-weight:700;color:#0f172a;line-height:1">' + esc(value) + '</div>' +
			'<div style="font-size:12px;color:#64748b;margin-top:2px">' + esc(label) + "</div></div></div>"
		);
	}

	function sectionTitle(icon, text) {
		return '<div style="display:flex;align-items:center;gap:8px;margin:22px 0 10px"><i class="fa ' + icon + '" style="color:#3b82f6"></i><b style="font-size:14px">' + esc(text) + "</b></div>";
	}

	function renderDashboard() {
		content.html('<div style="color:#64748b">جارٍ تحميل لوحة التحكم…</div>');

		var api = "omnexa_accounting.accounting_workspace_api.get_workspace_context";
		var companiesP = state.companies
			? Promise.resolve(state.companies)
			: callAPI("frappe.client.get_list", { doctype: "Company", fields: '["name"]', limit_page_length: 50 })
				.then(function (r) { state.companies = r || []; return state.companies; })
				.catch(function () { state.companies = []; return []; });

		Promise.all([
			companiesP,
			callAPI(api, { company: state.company || null }),
		]).then(function (res) {
			var ctx = res[1] || {};
			state.ctx = ctx;
			if (!state.company && ctx.company) state.company = ctx.company;
			if (!state.companies.length && ctx.company) state.companies = [{ name: ctx.company }];
			renderDashboardBody(ctx);
		}).catch(function (e) { showError(e); });
	}

	function renderDashboardBody(ctx) {
		var k = ctx.kpis || {};
		var html = dashHeader(ctx);

		// ── KPI cards ──
		html += '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px">';
		html += kpiCard("fa-sitemap", "حسابات دليلية", k.gl_accounts, "gl");
		html += kpiCard("fa-bullseye", "أنشطة", k.activities, "activity");
		html += kpiCard("fa-code-fork", "فروع", k.branches, "branch");
		html += kpiCard("fa-crosshairs", "مراكز تكلفة", k.cost_centers, "costcenter");
		html += "</div>";

		// ── JE queue (accountant) ──
		if (ctx.je_queue) {
			var jq = ctx.je_queue;
			html += sectionTitle("fa-book", "طابور القيود اليومية");
			html += '<div style="display:flex;gap:10px;flex-wrap:wrap">';
			html += '<div style="flex:1;min-width:130px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:12px;text-align:center"><div style="font-size:20px;font-weight:700;color:#0f172a">' + esc(jq.draft) + '</div><div style="font-size:12px;color:#64748b">مسودة</div></div>';
			html += '<div style="flex:1;min-width:130px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:12px;text-align:center"><div style="font-size:20px;font-weight:700;color:#059669">' + esc(jq.submitted) + '</div><div style="font-size:12px;color:#64748b">معتمد</div></div>';
			html += '<div style="flex:1;min-width:130px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:12px;text-align:center"><div style="font-size:20px;font-weight:700;color:#dc2626">' + esc(jq.cancelled) + '</div><div style="font-size:12px;color:#64748b">ملغي</div></div>';
			html += '<button class="btn btn-primary btn-sm" id="aws-new-je" style="align-self:center">+ قيد يومية</button>';
			html += "</div>";
			html += jeTable(ctx.recent_jes || []);
		}

		// ── data quality ──
		if (ctx.data_quality) {
			var dq = ctx.data_quality;
			html += sectionTitle("fa-exclamation-triangle", "جودة البيانات");
			html += '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px">';
			html += dqCard("fa-list-ol", "حسابات بدون فئة", dq.accounts_missing_class, "gl");
			html += dqCard("fa-tags", "حسابات بدون قيم مقاطع", dq.accounts_missing_segment_values, "gl");
			html += dqCard("fa-bullseye", "أنشطة بدون مركز تكلفة", dq.activities_without_cost_center, "activity");
			html += "</div>";
		}

		// ── manager oversight ──
		if (ctx.is_manager) {
			if (ctx.approvals) {
				var ap = ctx.approvals;
				html += sectionTitle("fa-check-double", "الاعتمادات والمراقبة");
				html += '<div style="display:flex;gap:10px;flex-wrap:wrap">';
				html += '<div style="flex:1;min-width:140px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:12px;text-align:center"><div style="font-size:20px;font-weight:700;color:#d97706">' + esc(ap.pending_je) + '</div><div style="font-size:12px;color:#64748b">قيود بانتظار الاعتماد</div></div>';
				html += '<div style="flex:1;min-width:140px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:12px;text-align:center"><div style="font-size:20px;font-weight:700;color:#d97706">' + esc(ap.pending_payment) + '</div><div style="font-size:12px;color:#64748b">مدفوعات معتمدة</div></div>';
				html += "</div>";
			}
			if (ctx.activity_activity && ctx.activity_activity.length) {
				html += sectionTitle("fa-chart-bar", "نشاط القيود حسب النشاط (90 يوم)");
				html += simpleTable(
					["النشاط", "عدد القيود", "إجمالي المدين"],
					ctx.activity_activity.map(function (r) {
						return [esc(r.activity_code || "—"), esc(r.entries), fmt(r.debit)];
					})
				);
			}
			if (ctx.branch_activity && ctx.branch_activity.length) {
				html += sectionTitle("fa-code-fork", "الفروع والأنشطة");
				html += simpleTable(
					["الفرع", "النشاط", "النمط المالي", "الحالة"],
					ctx.branch_activity.map(function (r) {
						return [esc(r.branch || "—"), esc(r.activity || "—"), esc(r.financial_mode || "—"), esc(r.status || "—")];
					})
				);
			}
		}

		// ── quick actions ──
		html += sectionTitle("fa-bolt", "إجراءات سريعة");
		html += '<div style="display:flex;gap:8px;flex-wrap:wrap">';
		[["fa-plus", "قيد يومية", "je"], ["fa-money", "سند دفع", "pe"], ["fa-file-text", "فاتورة مبيعات", "sinv"], ["fa-shopping-cart", "فاتورة مشتريات", "pinv"]].forEach(function (a) {
			var dt = { je: "Journal Entry", pe: "Payment Entry", sinv: "Sales Invoice", pinv: "Purchase Invoice" }[a[2]];
			if (canCreate(dt)) html += '<button class="btn btn-default btn-sm aws-qa" data-dt="' + dt + '"><i class="fa ' + a[0] + '"></i> ' + a[1] + "</button>";
		});
		html += '<button class="btn btn-default btn-sm" id="aws-go-report"><i class="fa fa-balance-scale"></i> ميزان المراجعة</button>';
		html += "</div>";

		content.html(html);
		bindCompanySelect();
		content.find(".aws-card[data-key]").on("click", function () {
			var k = $(this).attr("data-key");
			if (k) showSection(k);
		});
		content.find("#aws-new-je").on("click", function () { newDoc("Journal Entry"); });
		content.find(".aws-qa").on("click", function () { newDoc($(this).attr("data-dt")); });
		content.find("#aws-go-report").on("click", function () { frappe.set_route("query-report", "Trial Balance"); });
		content.find(".aws-je-row").on("click", function () {
			openDoc("Journal Entry", $(this).attr("data-name"));
		});
	}

	function jeTable(rows) {
		if (!rows.length) return '<div style="padding:16px;color:#94a3b8;background:#fff;border:1px solid #e2e8f0;border-radius:8px">لا توجد قيود</div>';
		var html = '<div class="aws-table-wrap" style="margin-top:8px"><table class="table table-bordered table-hover" style="background:#fff">';
		html += "<thead><tr><th>القيد</th><th>النوع</th><th>التاريخ</th><th>الحالة</th><th>الفرع</th></tr></thead><tbody>";
		rows.forEach(function (r) {
			var st = r.docstatus === 1 ? '<span style="color:#059669">معتمد</span>' : r.docstatus === 2 ? '<span style="color:#dc2626">ملغي</span>' : '<span style="color:#d97706">مسودة</span>';
			html += '<tr class="aws-je-row" data-name="' + esc(r.name) + '" style="cursor:pointer"><td><b>' + esc(r.name) + "</b></td><td>" + esc(r.entry_type || "—") + "</td><td>" + esc((r.posting_date || "").slice(0, 10)) + "</td><td>" + st + "</td><td>" + esc(r.branch || "—") + "</td></tr>";
		});
		html += "</tbody></table></div>";
		return html;
	}

	function dqCard(icon, label, value, key) {
		var warn = (value || 0) > 0;
		var color = warn ? "#d97706" : "#059669";
		return '<div class="aws-card" data-key="' + key + '" style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:12px;cursor:pointer;display:flex;align-items:center;gap:10px">' +
			'<i class="fa ' + icon + '" style="color:' + color + ';font-size:18px"></i>' +
			'<div style="flex:1"><div style="font-size:18px;font-weight:700;color:' + color + '">' + esc(value) + '</div><div style="font-size:11px;color:#64748b">' + esc(label) + "</div></div></div>";
	}

	function simpleTable(headers, rows) {
		if (!rows.length) return '<div style="padding:14px;color:#94a3b8;background:#fff;border:1px solid #e2e8f0;border-radius:8px">لا توجد بيانات</div>';
		var html = '<div class="aws-table-wrap"><table class="table table-bordered table-sm" style="background:#fff"><thead><tr>';
		headers.forEach(function (h) { html += "<th>" + esc(h) + "</th>"; });
		html += "</tr></thead><tbody>";
		rows.forEach(function (r) { html += "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; });
		return html + "</tbody></table></div>";
	}

	function renderDoctype(cfg) {
		content.html('<div class="aws-table-wrap"><div style="color:#64748b;padding:20px">جارٍ التحميل…</div></div>');

		frappe.model.with_doctype(cfg.doctype).then(function () {
			// Permissions must be evaluated after the DocType meta is synced —
			// a stale cache entry would hide the create/delete affordances.
			delete frappe.perm.doctype_perm[cfg.doctype];
			var canNew = canCreate(cfg.doctype);
			var deletable = canDelete(cfg.doctype);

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
				html += "<th>آخر تعديل</th>" + (deletable ? "<th></th>" : "") + "</tr></thead><tbody>";
				rows.forEach(function (r) {
					html += '<tr class="aws-row" data-name="' + esc(r.name) + '" style="cursor:pointer">';
					html += "<td><b>" + esc(r.name) + "</b></td>";
					cols.forEach(function (f) { html += "<td>" + fmt(r[f]) + "</td>"; });
					html += "<td style='color:#94a3b8;font-size:12px'>" + esc((r.modified || "").slice(0, 10)) + "</td>";
					if (deletable) {
						html += '<td class="aws-del-cell" data-name="' + esc(r.name) + '" style="text-align:center;width:40px">' +
							'<button class="btn btn-xs btn-danger aws-del" title="حذف (للمدير فقط)"><i class="fa fa-trash"></i></button></td>';
					}
					html += "</tr>";
				});
				html += "</tbody></table>";
				wrap.html(html);
				wrap.find(".aws-row").on("click", function (e) {
					if ($(e.target).closest(".aws-del-cell").length) return;
					openDoc(cfg.doctype, $(this).attr("data-name"));
				});
				wrap.find(".aws-del").on("click", function (e) {
					e.stopPropagation();
					var name = $(this).closest(".aws-del-cell").attr("data-name");
					deleteDoc(cfg.doctype, name, function () { renderDoctype(cfg); });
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
