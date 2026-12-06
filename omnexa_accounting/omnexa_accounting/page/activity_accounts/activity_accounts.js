/* Activity Accounts desk — حسابات الأنشطة
 * Per-activity CoA overview: root node, account/journal counts,
 * default income/expense/COGS accounts. Backend: omnexa_accounting.coa_desk_api
 */
frappe.pages["activity-accounts"].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({
		parent: wrapper,
		title: __("حسابات الأنشطة"),
		single_column: true,
	});
	page.main.addClass("coa-desk");

	const API = "omnexa_accounting.coa_desk_api";
	const isRtl = (frappe.boot.lang || "").startsWith("ar");
	const T = (ar, en) => (isRtl ? ar : en);

	const state = { companies: [], company: null, data: null, accounts: [] };

	const $style = $(`
	<style>
	.coa-desk{font-family:var(--font-stack);color:#2b2620}
	.coa-desk .coa-head{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:14px}
	.coa-desk .coa-title{font-size:20px;font-weight:800;margin:0}
	.coa-desk .coa-sub{color:#8a8172;font-size:13px}
	.coa-desk .coa-filters{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
	.coa-desk .coa-filters select{height:34px;border:1px solid #e6dfd1;border-radius:8px;padding:0 10px;background:#fff;font-size:13px}
	.coa-desk .coa-btn{display:inline-flex;align-items:center;gap:6px;padding:7px 13px;border-radius:999px;font-size:12.5px;font-weight:600;border:1px solid transparent;cursor:pointer;text-decoration:none;background:#fffdf8;color:#4a443b;border-color:#e6dfd1}
	.coa-desk .coa-btn:hover{border-color:#166e63;color:#166e63}
	.coa-desk .coa-btn-primary{background:#166e63;color:#fff}
	.coa-desk .coa-btn-primary:hover{background:#11574e;color:#fff}
	.coa-desk .coa-btn:disabled{opacity:.5;cursor:default}
	.coa-desk .coa-card{background:#fffdf8;border:1px solid #efe9dc;border-radius:14px;box-shadow:0 1px 2px rgba(60,50,35,.05);padding:16px;margin-bottom:14px}
	.coa-desk table.coa-table{width:100%;border-collapse:collapse;font-size:13px}
	.coa-desk table.coa-table th{background:#f3efe6;text-align:start;padding:8px 10px;font-size:12px;color:#8a8172;border-bottom:1px solid #e6dfd1}
	.coa-desk table.coa-table td{padding:8px 10px;border-bottom:1px dashed #efe9dc;vertical-align:middle}
	.coa-desk table.coa-table tr:hover td{background:#f8f5ee}
	.coa-desk .acct-select{width:100%;min-width:180px;height:32px;border:1px solid #e6dfd1;border-radius:8px;padding:0 8px;font-size:12.5px;background:#fff}
	.coa-desk .coa-badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700}
	.coa-desk .coa-badge.ok{background:#e6f2e8;color:#3f7d4e}
	.coa-desk .coa-badge.no{background:#fdf0dd;color:#b45309}
	.coa-desk .coa-empty{padding:30px;text-align:center;color:#8a8172}
	.coa-desk .coa-num{text-align:center;font-weight:700}
	</style>`);
	page.main.append($style);

	const $root = $(`
	<div>
		<div class="coa-head">
			<div>
				<h2 class="coa-title">${T("حسابات الأنشطة", "Activity Accounts")}</h2>
				<div class="coa-sub">${T("الحسابات الافتراضية وجذر الدليل لكل نشاط داخل الشركة", "Default accounts & CoA root per activity within the company")}</div>
			</div>
			<div class="coa-filters">
				<select data-f="company"><option value="">${T("— الشركة —", "— Company —")}</option></select>
				<button class="coa-btn coa-btn-primary" data-act="reload">${T("تحديث", "Reload")}</button>
			</div>
		</div>
		<div data-view="main"></div>
	</div>`);
	page.main.append($root);

	function call(method, args) {
		return new Promise((resolve, reject) => {
			frappe.call({ method: `${API}.${method}`, args: args || {}, callback: (r) => {
				if (r.exc) reject(r.exc); else resolve(r.message);
			}});
		});
	}
	function esc(v) { return frappe.utils.escape_html(String(v ?? "")); }
	function accLabel(a) {
		if (!a) return "";
		const code = a.account_number ? `${a.account_number} — ` : "";
		return `${code}${a.account_name_ar || a.account_name || a.name}`;
	}

	async function boot() {
		state.companies = await call("get_companies");
		const $sel = $root.find('[data-f="company"]');
		state.companies.forEach((c) => $sel.append(`<option value="${esc(c.name)}">${esc(c.name)}</option>`));
		const def = frappe.defaults.get_default("company");
		state.company = state.companies.some((c) => c.name === def) ? def : (state.companies[0] || {}).name;
		if (state.company) $sel.val(state.company);
		await render();
	}

	$root.on("change", '[data-f="company"]', async function () {
		state.company = $(this).val();
		await render();
	});
	$root.on("click", '[data-act="reload"]', render);
	$root.on("click", '[data-act="save"]', async function () {
		const $tr = $(this).closest("tr");
		const activity = $tr.data("activity");
		const btn = $(this).prop("disabled", true);
		try {
			await call("save_activity_defaults", {
				activity,
				default_income_account: $tr.find('[data-d="income"]').val() || null,
				default_expense_account: $tr.find('[data-d="expense"]').val() || null,
				default_cogs_account: $tr.find('[data-d="cogs"]').val() || null,
			});
			frappe.show_alert({ message: T("تم حفظ الحسابات الافتراضية", "Defaults saved"), indicator: "green" });
		} catch (e) {
			frappe.msgprint(__(e.message || e));
		} finally { btn.prop("disabled", false); }
	});
	$root.on("click", '[data-act="root"]', async function () {
		const $tr = $(this).closest("tr");
		const activity = $tr.data("activity");
		$(this).prop("disabled", true);
		try {
			const r = await call("ensure_activity_root", { activity, company: state.company });
			frappe.show_alert({ message: `${T("تم إنشاء/تأكيد الجذر", "Root ensured")}: ${r.root_account}`, indicator: "green" });
			await render();
		} catch (e) {
			frappe.msgprint(__(e.message || e));
			$(this).prop("disabled", false);
		}
	});
	$root.on("click", '[data-act="open"]', function () {
		frappe.set_route("Form", "Activity", $(this).closest("tr").data("activity"));
	});

	function accountOptions(selected) {
		return `<option value="">—</option>` + state.accounts.map((a) =>
			`<option value="${esc(a.name)}" ${a.name === selected ? "selected" : ""}>${esc(accLabel(a))}</option>`).join("");
	}

	async function render() {
		const $v = $root.find("[data-view]").empty();
		if (!state.company) { $v.html(`<div class="coa-empty">${T("اختر شركة", "Select a company")}</div>`); return; }
		$v.html(`<div class="coa-empty">${T("جارٍ التحميل…", "Loading…")}</div>`);
		const [data, accounts] = await Promise.all([
			call("get_activity_overview", { company: state.company }),
			call("get_posting_accounts", { company: state.company }),
		]);
		state.data = data; state.accounts = accounts;

		const gen = data.general || {};
		const rows = (data.activities || []).map((a) => {
			const root = a.root_account
				? `<span class="coa-badge ok">${esc(a.root_account)}</span>`
				: `<span class="coa-badge no">${T("لا يوجد", "missing")}</span>
				   <button class="coa-btn" data-act="root" style="padding:3px 9px;font-size:11px">${T("إنشاء الجذر", "Create root")}</button>`;
			return `<tr data-activity="${esc(a.name)}">
				<td><b>${esc(a.activity_name_ar || a.activity_name_en || a.name)}</b><br><span style="color:#8a8172;font-size:11.5px">${esc(a.activity_name_en || "")} · ${esc(a.activity_code || "")}</span></td>
				<td>${root}</td>
				<td class="coa-num">${a.gl_accounts}</td>
				<td class="coa-num">${a.journal_lines}</td>
				<td><select class="acct-select" data-d="income">${accountOptions(a.default_income_account)}</select></td>
				<td><select class="acct-select" data-d="expense">${accountOptions(a.default_expense_account)}</select></td>
				<td><select class="acct-select" data-d="cogs">${accountOptions(a.default_cogs_account)}</select></td>
				<td style="white-space:nowrap">
					<button class="coa-btn coa-btn-primary" data-act="save">${T("حفظ", "Save")}</button>
					<button class="coa-btn" data-act="open">${T("فتح", "Open")}</button>
				</td>
			</tr>`;
		}).join("");

		$v.html(`
		<div class="coa-card">
			<div style="display:flex;gap:24px;flex-wrap:wrap;margin-bottom:12px;font-size:13px">
				<span><b>${gen.gl_accounts || 0}</b> ${T("حساب بدون نشاط (عام)", "unassigned (general) accounts")}</span>
				<span><b>${gen.journal_lines || 0}</b> ${T("سطر قيد بدون نشاط", "journal lines without activity")}</span>
				<span style="color:#8a8172">${T("الجذر = حساب مجموعة ACT-{code} داخل دليل الشركة", "Root = ACT-{code} group account inside the company CoA")}</span>
			</div>
			<table class="coa-table">
				<thead><tr>
					<th>${T("النشاط", "Activity")}</th>
					<th>${T("حساب الجذر", "Root account")}</th>
					<th>${T("حسابات", "Accounts")}</th>
					<th>${T("سطور قيود", "Journal lines")}</th>
					<th>${T("إيراد افتراضي", "Default income")}</th>
					<th>${T("مصروف افتراضي", "Default expense")}</th>
					<th>${T("COGS افتراضي", "Default COGS")}</th>
					<th></th>
				</tr></thead>
				<tbody>${rows || `<tr><td colspan="8" class="coa-empty">${T("لا توجد أنشطة", "No activities")}</td></tr>`}</tbody>
			</table>
		</div>`);
	}

	boot();
};
