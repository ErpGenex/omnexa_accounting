/* Accounting Workspace — مساحة العمل المحاسبية الموحّدة (v2 rebuild)
 * Static shell renders synchronously; context loads async with visible
 * error surfacing. Backend: accounting_workspace_api.get_workspace_context
 */
frappe.pages["accounting-workspace"].on_page_load = function (wrapper) {
	let page;
	try {
		page = frappe.ui.make_app_page({
			parent: wrapper,
			title: __("مساحة العمل المحاسبية"),
			single_column: true,
		});
	} catch (e) {
		$(wrapper).html(`<div class="text-muted" style="padding:20px">${frappe.utils.escape_html(String(e))}</div>`);
		return;
	}
	page.main.addClass("ws-desk");

	const API = "omnexa_accounting.accounting_workspace_api";
	const isRtl = (frappe.boot.lang || "").startsWith("ar");
	const T = (ar, en) => (isRtl ? ar : en);
	const esc = (v) => frappe.utils.escape_html(String(v ?? ""));

	const state = { ctx: null, ctxError: null, tab: "accountant" };

	const $style = $(`<style>
	.ws-desk{font-family:var(--font-stack);color:#2b2620}
	.ws-desk .ws-tabs{display:flex;gap:8px;margin-bottom:14px}
	.ws-desk .ws-tab{padding:8px 18px;border-radius:999px;font-size:13px;font-weight:700;background:#f6f2e9;color:#8a8172;border:1px solid #e6dfd1;cursor:pointer}
	.ws-desk .ws-tab.active{background:#166e63;color:#fff;border-color:#166e63}
	.ws-desk .ws-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:14px}
	.ws-desk .ws-kpi{background:#fffdf8;border:1px solid #efe9dc;border-radius:14px;padding:14px;box-shadow:0 1px 2px rgba(60,50,35,.05)}
	.ws-desk .ws-kpi .v{font-size:24px;font-weight:800;color:#166e63}
	.ws-desk .ws-kpi .l{font-size:12px;color:#8a8172;font-weight:600;margin-top:2px}
	.ws-desk .ws-card{background:#fffdf8;border:1px solid #efe9dc;border-radius:14px;padding:16px;margin-bottom:14px;box-shadow:0 1px 2px rgba(60,50,35,.05)}
	.ws-desk .ws-title{font-size:15px;font-weight:800;margin:0 0 10px;display:flex;justify-content:space-between;align-items:center}
	.ws-desk .ws-sub{color:#8a8172;font-size:12.5px;margin-bottom:10px}
	.ws-desk .ws-btn{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:999px;font-size:12.5px;font-weight:600;border:1px solid #e6dfd1;background:#fffdf8;color:#4a443b;cursor:pointer;text-decoration:none}
	.ws-desk .ws-btn:hover{border-color:#166e63;color:#166e63}
	.ws-desk .ws-btn-primary{background:#166e63;color:#fff;border-color:#166e63}
	.ws-desk .ws-btn-primary:hover{background:#11574e;color:#fff}
	.ws-desk table.ws-table{width:100%;border-collapse:collapse;font-size:12.5px}
	.ws-desk table.ws-table th{background:#f3efe6;text-align:start;padding:7px 10px;font-size:11.5px;color:#8a8172;border-bottom:1px solid #e6dfd1}
	.ws-desk table.ws-table td{padding:7px 10px;border-bottom:1px dashed #efe9dc}
	.ws-desk .ws-chip{display:inline-block;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:700}
	.ws-desk .ws-chip-draft{background:#fdf3e0;color:#8a6d1f}
	.ws-desk .ws-chip-sub{background:#e6f2e8;color:#3f7d4e}
	.ws-desk .ws-chip-can{background:#fdf0f0;color:#9b1c1c}
	.ws-desk .ws-chip-ind{background:#eee8ff;color:#5b4bb3}
	.ws-desk .ws-err{background:#fdf0f0;border:1px solid #f3c1c1;color:#9b1c1c;border-radius:10px;padding:10px 12px;font-size:12.5px}
	.ws-desk .ws-note{background:#f6f2e9;border:1px dashed #e0d6c2;border-radius:10px;padding:10px 12px;font-size:12.5px;color:#6b6353}
	.ws-desk .ws-actions{display:flex;flex-wrap:wrap;gap:8px}
	.ws-desk .ws-two{display:grid;grid-template-columns:1fr 1fr;gap:14px}
	.ws-desk .ws-muted{color:#8a8172;font-size:12.5px;padding:16px}
	@media(max-width:900px){.ws-desk .ws-two{grid-template-columns:1fr}}
	</style>`);
	page.main.append($style);

	const $root = $(`<div>
		<div class="ws-tabs" data-v="tabs"></div>
		<div data-v="banner"></div>
		<div data-v="body"><div class="ws-muted">${T("جارٍ تحميل بيانات مساحة العمل…", "Loading workspace…")}</div></div>
	</div>`);
	page.main.append($root);

	// ---------- API ----------
	function call(args) {
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error("get_workspace_context: timed out")), 25000);
			frappe.call({
				method: `${API}.get_workspace_context`, args: args || {},
				callback: (r) => { clearTimeout(timer); r.exc ? reject(r.exc) : resolve(r.message); },
				error: () => { clearTimeout(timer); reject(new Error("get_workspace_context: request failed")); },
			});
		});
	}
	function fmt(n) { return frappe.format(Number(n || 0), { fieldtype: "Currency" }); }

	const JE_STATUS = { 0: ["مسودة", "ws-chip-draft"], 1: ["مرحّل", "ws-chip-sub"], 2: ["ملغى", "ws-chip-can"] };

	function kpiCard(v, l) {
		return `<div class="ws-kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`;
	}
	function qaRoutes(canSetup) {
		const items = [
			["New Journal Entry", "قيد يومية جديد", "new", "Journal Entry"],
			["New GL Account", "حساب جديد", "new", "GL Account"],
			["Chart of Accounts", "دليل الحسابات", "page", "chart-of-accounts"],
			["Activity Accounts", "حسابات الأنشطة", "page", "activity-accounts"],
		];
		if (canSetup) items.push(["Setup Wizard", "معالج إعداد النشاط", "page", "activity-setup-wizard"]);
		items.push(["Trial Balance", "ميزان المراجعة", "report", "Trial Balance"]);
		items.push(["General Ledger", "دفتر الأستاذ", "report", "General Ledger"]);
		return items;
	}
	function quickActions(canSetup) {
		return `<div class="ws-card"><div class="ws-title">${T("إجراءات سريعة", "Quick actions")}</div>
			<div class="ws-actions">${qaRoutes(canSetup).map(([en, ar, kind, target], i) =>
				`<a class="ws-btn ${i === 0 ? "ws-btn-primary" : ""}" href="#" data-qa="${i}">${T(ar, en)}</a>`).join("")}</div></div>`;
	}
	function bindQuick($card) {
		const items = qaRoutes(!!state.ctx?.can_setup);
		$card.find(".ws-btn[data-qa]").each(function () {
			const [, , kind, target] = items[parseInt($(this).data("qa"), 10)] || [];
			$(this).on("click", (e) => {
				e.preventDefault();
				if (kind === "page") frappe.set_route("Page", target);
				else if (kind === "report") frappe.set_route("query-report", target, { company: state.ctx?.company });
				else frappe.new_doc(target);
			});
		});
	}

	// ---------------- accountant tab ----------------
	function renderAccountant(ctx) {
		const k = ctx.kpis || {};
		const q = ctx.je_queue || {};
		const dq = ctx.data_quality || {};
		const jes = ctx.recent_jes || [];
		return `
		<div class="ws-grid">
			${kpiCard(k.gl_accounts ?? "—", T("حسابات في الدليل", "CoA accounts"))}
			${kpiCard(k.activities ?? "—", T("أنشطة نشطة", "Active activities"))}
			${kpiCard(k.branches ?? "—", T("فروع", "Branches"))}
			${kpiCard(q.draft ?? "—", T("قيود مسودة", "Draft JEs"))}
			${kpiCard(q.submitted ?? "—", T("قيود مرحّلة", "Submitted JEs"))}
			${kpiCard(dq.accounts_missing_class ?? "—", T("حسابات ترحيل بلا تصنيف", "Posting accounts w/o class"))}
		</div>
		<div class="ws-two">
			<div class="ws-card">
				<div class="ws-title">${T("أحدث القيود", "Recent journal entries")}
					<a class="ws-btn" href="#" data-go="list-je">${T("الكل", "All")}</a></div>
				<table class="ws-table"><thead><tr>
					<th>${T("القيد", "Entry")}</th><th>${T("النوع", "Type")}</th>
					<th>${T("التاريخ", "Date")}</th><th>${T("الحالة", "Status")}</th>
				</tr></thead><tbody>
				${jes.length ? jes.map(j => {
					const s = JE_STATUS[j.docstatus] || [j.docstatus, ""];
					return `<tr data-je="${esc(j.name)}" style="cursor:pointer">
						<td><b>${esc(j.name)}</b></td><td>${esc(j.entry_type || "—")}</td>
						<td>${esc(j.posting_date || "—")}</td>
						<td><span class="ws-chip ${s[1]}">${s[0]}</span></td></tr>`;
				}).join("") : `<tr><td colspan="4" class="ws-sub">${T("لا قيود بعد", "No entries yet")}</td></tr>`}
				</tbody></table>
			</div>
			<div>
				<div class="ws-card">
					<div class="ws-title">${T("جودة البيانات", "Data quality")}</div>
					<table class="ws-table"><tbody>
						<tr><td>${T("حسابات ترحيل بدون account_class", "Posting accounts missing class")}</td><td><b>${dq.accounts_missing_class ?? "—"}</b></td></tr>
						<tr><td>${T("حسابات بدون segment_values", "Accounts missing segment values")}</td><td><b>${dq.accounts_missing_segment_values ?? "—"}</b></td></tr>
						<tr><td>${T("أنشطة نشطة بدون مركز تكلفة", "Active activities w/o cost center")}</td><td><b>${dq.activities_without_cost_center ?? "—"}</b></td></tr>
					</tbody></table>
					<div class="ws-note" style="margin-top:10px">${T("أصلحها من صفحات «دليل حسابات» و«حسابات الأنشطة» أو عبر patch التصحيح التلقائي.", "Fix them from the CoA desk / Activity Accounts pages or via the auto-backfill patch.")}</div>
				</div>
				${quickActions(ctx.can_setup)}
			</div>
		</div>`;
	}

	// ---------------- manager tab ----------------
	function renderManager(ctx) {
		const k = ctx.kpis || {};
		const ap = ctx.approvals || {};
		const acts = ctx.activity_activity || [];
		const bas = ctx.branch_activity || [];
		return `
		<div class="ws-grid">
			${kpiCard(ap.pending_je ?? "—", T("قيود بانتظار الاعتماد", "JEs awaiting approval"))}
			${kpiCard(ap.pending_payment ?? "—", T("سندات بانتظار الاعتماد", "Payments awaiting approval"))}
			${kpiCard(k.gl_accounts ?? "—", T("حسابات في الدليل", "CoA accounts"))}
			${kpiCard(k.activities ?? "—", T("أنشطة نشطة", "Active activities"))}
		</div>
		<div class="ws-two">
			<div class="ws-card">
				<div class="ws-title">${T("نشاط الأنشطة — آخر 90 يوماً", "Activity activity — last 90 days")}</div>
				<table class="ws-table"><thead><tr>
					<th>${T("النشاط", "Activity")}</th><th>${T("قيود", "Entries")}</th><th>${T("مدين", "Debit")}</th>
				</tr></thead><tbody>
				${acts.length ? acts.map(a => `<tr>
					<td><b>${esc(a.activity_code)}</b></td><td>${a.entries}</td><td>${fmt(a.debit)}</td></tr>`).join("")
					: `<tr><td colspan="3" class="ws-sub">${T("لا حركات مسجّلة على مستوى النشاط بعد", "No activity-level postings yet")}</td></tr>`}
				</tbody></table>
				<div class="ws-sub" style="margin-top:8px">${T("يُحسب من حقل activity على سطور القيود — يتطلب تعبئة البُعد عند الترحيل.", "Computed from the activity field on JE lines — requires the dimension at posting time.")}</div>
			</div>
			<div class="ws-card">
				<div class="ws-title">${T("تعيينات الأنشطة على الفروع", "Branch activity assignments")}
					<a class="ws-btn" href="#" data-go="list-ba">${T("الكل", "All")}</a></div>
				<table class="ws-table"><thead><tr>
					<th>${T("فرع", "Branch")}</th><th>${T("نشاط", "Activity")}</th>
					<th>${T("النموذج", "Mode")}</th><th>${T("الحالة", "Status")}</th>
				</tr></thead><tbody>
				${bas.length ? bas.map(b => `<tr>
					<td>${esc(b.branch)}</td><td>${esc(b.activity)}</td>
					<td><span class="ws-chip ${b.financial_mode === "independent" ? "ws-chip-ind" : "ws-chip-sub"}">${esc(b.financial_mode || "—")}</span></td>
					<td>${esc(b.status || "—")}</td></tr>`).join("")
					: `<tr><td colspan="4" class="ws-sub">${T("لا تعيينات", "No assignments")}</td></tr>`}
				</tbody></table>
			</div>
		</div>
		${quickActions(ctx.can_setup)}`;
	}

	// ---------------- render ----------------
	function render() {
		try {
			const ctx = state.ctx || {};
			const tabs = [
				["accountant", T("المحاسب", "Accountant"), ctx.is_accountant],
				["manager", T("المدير", "Manager"), ctx.is_manager],
			].filter(t => t[2]);
			if (!tabs.length) tabs.push(["accountant", T("المحاسب", "Accountant"), true]);
			if (!tabs.find(t => t[0] === state.tab)) state.tab = tabs[0][0];

			$root.find('[data-v="tabs"]').html(tabs.map(([k, l]) =>
				`<div class="ws-tab ${k === state.tab ? "active" : ""}" data-tab="${k}">${l}</div>`).join(""));

			const $body = $root.find('[data-v="body"]').empty();
			$body.html(state.tab === "manager" ? renderManager(ctx) : renderAccountant(ctx));
		} catch (e) {
			$root.find('[data-v="body"]').html(
				`<div class="ws-err">${esc("render: " + (e.message || e))}</div>`);
			return;
		}

		const $body = $root.find('[data-v="body"]');
		$body.find('[data-go="list-je"]').on("click", (e) => { e.preventDefault(); frappe.set_route("List", "Journal Entry"); });
		$body.find('[data-go="list-ba"]').on("click", (e) => { e.preventDefault(); frappe.set_route("List", "Branch Activity"); });
		$body.find("tr[data-je]").on("click", function () {
			frappe.set_route("Form", "Journal Entry", $(this).data("je"));
		});
		bindQuick($body);
	}

	// ---------- boot ----------
	async function boot() {
		try {
			state.ctx = await call({ company: frappe.defaults.get_default("company") || null });
			state.ctxError = null;
		} catch (e) {
			state.ctxError = e.message || String(e);
		}
		if (state.ctxError) {
			$root.find('[data-v="banner"]').html(`<div class="ws-err">${esc(state.ctxError)}</div>`);
			$root.find('[data-v="body"]').html(`<div class="ws-muted">${T("تعذّر تحميل البيانات — أعد المحاولة بعد قليل.", "Could not load data — try again shortly.")}</div>`);
			return;
		}
		$root.find('[data-v="banner"]').empty();
		render();
	}

	$root.on("click", ".ws-tab", function () {
		state.tab = $(this).data("tab");
		render();
	});

	render(); // static tabs shell immediately
	boot();
};
