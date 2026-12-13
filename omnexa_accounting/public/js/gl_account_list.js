// Chart of Account list = operational guide (balances + reports).
// Account creation lives in the dedicated CoA pages (Chart of Accounts /
// Activity Accounts), so the primary "Add" action is disabled here.

var COA_LIST_LANG = (frappe.boot && frappe.boot.lang) === "en" ? "en" : "ar";
function coaT(ar, en) { return COA_LIST_LANG === "en" ? en : ar; }

function coaOpenReport(report_name, filters) {
	frappe.set_route("query-report", report_name, filters || {});
}

var COA_PRIMARY_REPORTS = [
	["Trial Balance", coaT("ميزان المراجعة", "Trial Balance")],
	["General Ledger", coaT("دفتر الأستاذ", "General Ledger")],
	["Balance Sheet", coaT("الميزانية العمومية", "Balance Sheet")],
];

var COA_EXTRA_REPORTS = [
	["Adjusted Trial Balance", coaT("ميزان المراجعة المعدل", "Adjusted Trial Balance")],
	["Profit and Loss Statement", coaT("قائمة الأرباح والخسائر", "Profit & Loss")],
	["VAT Position", coaT("الموقف الضريبي", "VAT Position")],
	["Cash Flow Statement (Indirect)", coaT("التدفقات النقدية (غير المباشر)", "Cash Flow (Indirect)")],
	["Consolidated Trial Balance", coaT("ميزان المراجعة الموحد", "Consolidated Trial Balance")],
];

function coaEnsureReadOnly(listview) {
	listview.can_create = false;
	if (listview.page && listview.page.clear_primary_action) {
		listview.page.clear_primary_action();
	}
}

function coaInjectBanner(listview) {
	var $page = listview.page && listview.page.main ? listview.page.main : $(listview.wrapper);
	var $body = $page.find(".layout-main-section, .page-body, .layout-main").first();
	if (!$body.length || $body.find(".coa-guide-banner").length) return;
	if (!$("#coa-guide-banner-style").length) {
		$("head").append(`<style id="coa-guide-banner-style">
			.coa-guide-banner{display:flex;align-items:center;gap:10px;margin:0 0 10px;padding:8px 14px;
				border-radius:8px;background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a;font-size:12.5px}
			.coa-guide-banner .coa-guide-banner-actions{margin-inline-start:auto;display:flex;gap:6px}
			.coa-guide-banner .btn{font-size:12px;padding:3px 10px}
		</style>`);
	}
	var btns = COA_PRIMARY_REPORTS.map(function (r) {
		return `<button class="btn btn-default btn-xs coa-report-btn" data-report="${r[0]}">${r[1]}</button>`;
	}).join("");
	var $banner = $(`<div class="coa-guide-banner">
		<i class="fa fa-info-circle"></i>
		<span>${coaT(
			"دليل تشغيلي: عرض الأرصدة والتقارير فقط — لإضافة أو تعديل الحسابات استخدم صفحة دليل الحسابات.",
			"Operational guide: balances & reports only — use the Chart of Accounts page to add or edit accounts."
		)}</span>
		<span class="coa-guide-banner-actions">${btns}</span>
	</div>`);
	$banner.on("click", ".coa-report-btn", function () {
		coaOpenReport($(this).attr("data-report"));
	});
	$body.prepend($banner);
}

function coaSetupPageActions(listview) {
	var page = listview.page;
	if (!page || page._coa_actions_added) return;
	page._coa_actions_added = true;

	COA_PRIMARY_REPORTS.forEach(function (r) {
		page.add_inner_button(r[1], function () { coaOpenReport(r[0]); });
	});
	COA_EXTRA_REPORTS.forEach(function (r) {
		page.add_menu_item(r[1], function () { coaOpenReport(r[0]); });
	});
}

frappe.listview_settings["Chart of Account"] = {
	hide_name_column: true,
	add_fields: [
		"account_name", "account_number", "balance_snapshot",
		"company", "branch", "account_class", "account_type", "is_group", "posting_type",
	],

	formatters: {
		account_label(value, _df, doc) {
			const accountName = doc.account_name || "";
			return accountName || value || "";
		},
		tree_label(value, _df, doc) {
			return doc.account_name || value || "";
		},
		balance_snapshot(value) {
			return format_currency(value || 0);
		},
	},

	button: {
		show(doc) {
			return !doc.is_group;
		},
		get_label() {
			return coaT("كشف", "Ledger");
		},
		get_description() {
			return coaT("عرض حركات الحساب في دفتر الأستاذ", "View account movements in General Ledger");
		},
		action(doc) {
			coaOpenReport("General Ledger", { account: doc.name, company: doc.company });
		},
	},

	onload(listview) {
		coaEnsureReadOnly(listview);
		coaInjectBanner(listview);
		coaSetupPageActions(listview);
	},

	refresh(listview) {
		coaEnsureReadOnly(listview);
	},
};
