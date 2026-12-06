/* Activity Setup Wizard — معالج إعداد النشاط
 * 10-step onboarding orchestrating Activity + Branch Activity + Cost Center
 * + default GL accounts (ACT root auto-provisioned) + Warehouses.
 * Backend: omnexa_accounting.activity_setup_api — preview_setup / submit_setup
 */
frappe.pages["activity-setup-wizard"].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({
		parent: wrapper,
		title: __("معالج إعداد النشاط"),
		single_column: true,
	});
	page.main.addClass("coa-desk");

	const API = "omnexa_accounting.activity_setup_api";
	const isRtl = (frappe.boot.lang || "").startsWith("ar");
	const T = (ar, en) => (isRtl ? ar : en);

	const STEPS = [
		["بيانات النشاط", "Activity Data"],
		["الشركة والفروع", "Company & Branches"],
		["نوع النشاط", "Activity Type"],
		["المسؤولون والصلاحيات", "Roles & Permissions"],
		["مراكز التكلفة", "Cost Centers"],
		["الحسابات الافتراضية", "Default Accounts"],
		["المستودعات", "Warehouses"],
		["الضرائب والعملات", "Tax & Currency"],
		["سير العمليات", "Process Flow"],
		["المراجعة والاعتماد", "Review & Submit"],
	];

	const state = {
		ctx: null, step: 0, submitting: false, result: null,
		payload: {
			company: null,
			activity: { mode: "new", activity_code: "", activity_name_en: "", activity_name_ar: "",
				sector: "", app_slug: "", module: null, description: "", status: "Active" },
			assignments: [],
			cost_center: { mode: "none", cost_center: null, cost_center_name: "" },
			defaults: { default_income_account: null, default_expense_account: null,
				default_cogs_account: null, ensure_root: true },
			warehouses: [],
		},
	};

	const $style = $(`
	<style>
	.coa-wiz{font-family:var(--font-stack);color:#2b2620}
	.coa-wiz .wiz-steps{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px}
	.coa-wiz .wiz-step-chip{padding:6px 12px;border-radius:999px;font-size:12px;font-weight:600;background:#f6f2e9;color:#8a8172;border:1px solid #e6dfd1;cursor:pointer}
	.coa-wiz .wiz-step-chip.active{background:#166e63;color:#fff;border-color:#166e63}
	.coa-wiz .wiz-step-chip.done{background:#e6f2e8;color:#3f7d4e;border-color:#cfe3d4}
	.coa-wiz .wiz-card{background:#fffdf8;border:1px solid #efe9dc;border-radius:14px;box-shadow:0 1px 2px rgba(60,50,35,.05);padding:18px;margin-bottom:14px}
	.coa-wiz .wiz-title{font-size:17px;font-weight:800;margin:0 0 4px}
	.coa-wiz .wiz-sub{color:#8a8172;font-size:12.5px;margin-bottom:14px}
	.coa-wiz label{display:block;font-size:12px;font-weight:700;color:#6b6353;margin:10px 0 4px}
	.coa-wiz input[type=text],.coa-wiz input[type=date],.coa-wiz select,.coa-wiz textarea{width:100%;height:36px;border:1px solid #e6dfd1;border-radius:8px;padding:0 10px;font-size:13px;background:#fff}
	.coa-wiz textarea{height:auto;padding:8px 10px}
	.coa-wiz .wiz-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
	.coa-wiz table.wiz-table{width:100%;border-collapse:collapse;font-size:13px}
	.coa-wiz table.wiz-table th{background:#f3efe6;text-align:start;padding:8px 10px;font-size:12px;color:#8a8172;border-bottom:1px solid #e6dfd1}
	.coa-wiz table.wiz-table td{padding:7px 10px;border-bottom:1px dashed #efe9dc;vertical-align:middle}
	.coa-wiz .wiz-btn{display:inline-flex;align-items:center;gap:6px;padding:8px 16px;border-radius:999px;font-size:13px;font-weight:600;border:1px solid #e6dfd1;background:#fffdf8;color:#4a443b;cursor:pointer}
	.coa-wiz .wiz-btn:hover{border-color:#166e63;color:#166e63}
	.coa-wiz .wiz-btn-primary{background:#166e63;color:#fff;border-color:#166e63}
	.coa-wiz .wiz-btn-primary:hover{background:#11574e;color:#fff}
	.coa-wiz .wiz-btn:disabled{opacity:.5;cursor:default}
	.coa-wiz .wiz-btn-danger{color:#b42318}
	.coa-wiz .wiz-note{background:#f6f2e9;border:1px dashed #e0d6c2;border-radius:10px;padding:10px 12px;font-size:12.5px;color:#6b6353;margin-top:10px}
	.coa-wiz .wiz-err{background:#fdf0f0;border:1px solid #f3c1c1;color:#9b1c1c;border-radius:10px;padding:10px 12px;font-size:12.5px;margin-top:10px}
	.coa-wiz .wiz-ok{background:#e6f2e8;border:1px solid #cfe3d4;color:#2f6b3f;border-radius:10px;padding:10px 12px;font-size:12.5px;margin-top:10px}
	.coa-wiz .wiz-nav{display:flex;justify-content:space-between;gap:10px;margin-top:6px}
	.coa-wiz .acct-select{width:100%;min-width:160px;height:32px;border:1px solid #e6dfd1;border-radius:8px;padding:0 8px;font-size:12.5px;background:#fff}
	.coa-wiz .wiz-kv{display:grid;grid-template-columns:160px 1fr;gap:6px 14px;font-size:13px}
	.coa-wiz .wiz-kv b{color:#6b6353}
	</style>`);
	page.main.append($style);

	const $root = $(`<div class="wiz-steps" data-view="steps"></div>
		<div data-view="body"></div>
		<div class="wiz-nav" data-view="nav" style="display:none">
			<button class="wiz-btn" data-act="prev">${T("→ السابق", "← Previous")}</button>
			<button class="wiz-btn wiz-btn-primary" data-act="next">${T("التالي ←", "Next →")}</button>
		</div>`);
	page.main.append($root);

	function call(method, args) {
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error(
				`${method}: request timed out`)), 20000);
			frappe.call({ method: `${API}.${method}`, args: args || {}, callback: (r) => {
				clearTimeout(timer);
				if (r.exc) reject(r.exc); else resolve(r.message);
			}, error: () => {
				clearTimeout(timer);
				reject(new Error(`${method}: request failed`));
			}});
		});
	}
	function esc(v) { return frappe.utils.escape_html(String(v ?? "")); }
	function accLabel(a) {
		if (!a) return "";
		const code = a.account_number ? `${a.account_number} — ` : "";
		return `${code}${a.account_name_ar || a.account_name || a.name}`;
	}
	function accOptions(selected, cls) {
		return `<option value="">—</option>` + (state.ctx?.accounts || []).map((a) =>
			`<option value="${esc(a.name)}" ${a.name === selected ? "selected" : ""}>${esc(accLabel(a))}</option>`).join("");
	}

	// ---------------- step chips ----------------
	function renderSteps() {
		$root.find('[data-view="steps"]').html(STEPS.map((s, i) => {
			const cls = i === state.step ? "active" : (i < state.step ? "done" : "");
			return `<div class="wiz-step-chip ${cls}" data-step="${i}">${i + 1}. ${T(s[0], s[1])}</div>`;
		}).join(""));
	}

	function collectPayload() {
		// pull current DOM values into state.payload before preview/submit
		const $b = $root.find('[data-view="body"]');
		const p = state.payload;
		p.company = $b.find('[data-f="company"]').val() || p.company;
		const act = p.activity;
		act.activity_code = ($b.find('[data-f="act_code"]').val() || act.activity_code).trim();
		act.activity_name_en = ($b.find('[data-f="act_en"]').val() || act.activity_name_en).trim();
		act.activity_name_ar = ($b.find('[data-f="act_ar"]').val() || "").trim();
		act.sector = ($b.find('[data-f="act_sector"]').val() || "").trim();
		act.app_slug = ($b.find('[data-f="act_slug"]').val() || "").trim();
		act.module = $b.find('[data-f="act_module"]').val() || null;
		act.description = ($b.find('[data-f="act_desc"]').val() || "").trim();
		act.status = $b.find('[data-f="act_status"]').val() || "Active";
		act.mode = $b.find('[data-f="act_mode"]:checked')?.val() || act.mode;
		act.name = $b.find('[data-f="act_existing"]').val() || null;

		// assignments table
		p.assignments = [];
		$b.find("tr[data-assign]").each(function () {
			const $tr = $(this);
			p.assignments.push({
				branch: $tr.find('[data-d="branch"]').val(),
				financial_mode: $tr.find('[data-d="fmode"]').val(),
				own_legal_entity: $tr.find('[data-d="ole"]').is(":checked") ? 1 : 0,
				effective_from: $tr.find('[data-d="from"]').val() || null,
				effective_to: $tr.find('[data-d="to"]').val() || null,
			});
		});

		p.cost_center.mode = $b.find('[data-f="cc_mode"]:checked')?.val() || p.cost_center.mode;
		p.cost_center.cost_center = $b.find('[data-f="cc_existing"]').val() || null;
		p.cost_center.cost_center_name = ($b.find('[data-f="cc_name"]').val() || "").trim();

		p.defaults.default_income_account = $b.find('[data-f="def_income"]').val() || null;
		p.defaults.default_expense_account = $b.find('[data-f="def_expense"]').val() || null;
		p.defaults.default_cogs_account = $b.find('[data-f="def_cogs"]').val() || null;
		p.defaults.ensure_root = $b.find('[data-f="ensure_root"]').is(":checked");

		p.warehouses = [];
		$b.find("tr[data-wh]").each(function () {
			const $tr = $(this);
			p.warehouses.push({
				mode: $tr.find('[data-d="wh_mode"]').val(),
				warehouse: $tr.find('[data-d="wh_existing"]').val() || null,
				warehouse_name: ($tr.find('[data-d="wh_name"]').val() || "").trim(),
				warehouse_code: ($tr.find('[data-d="wh_code"]').val() || "").trim(),
				warehouse_type: $tr.find('[data-d="wh_type"]').val() || null,
			});
		});
	}

	// ---------------- step renderers ----------------
	const R = {};

	R[0] = function () {
		const acts = state.ctx.activities || [];
		const modeNew = state.payload.activity.mode !== "existing";
		return `
		<div class="wiz-card">
			<h3 class="wiz-title">${T("بيانات النشاط", "Activity Data")}</h3>
			<div class="wiz-sub">${T("أنشئ نشاطاً جديداً أو عدّل نشاطاً قائماً — كل التهيئة التالية تُبنى عليه", "Create a new activity or configure an existing one — everything below builds on it")}</div>
			<label><input type="radio" name="act_mode" data-f="act_mode" value="new" ${modeNew ? "checked" : ""}> ${T("نشاط جديد", "New activity")}</label>
			<label><input type="radio" name="act_mode" data-f="act_mode" value="existing" ${!modeNew ? "checked" : ""}> ${T("نشاط قائم", "Existing activity")}</label>
			<div data-pane="new" ${modeNew ? "" : "style='display:none'"}>
				<div class="wiz-grid">
					<div><label>${T("كود النشاط *", "Activity code *")}</label><input type="text" data-f="act_code" value="${esc(state.payload.activity.activity_code)}" placeholder="e.g. trading, manufacturing"></div>
					<div><label>${T("اسم النشاط (EN) *", "Name (EN) *")}</label><input type="text" data-f="act_en" value="${esc(state.payload.activity.activity_name_en)}"></div>
					<div><label>${T("اسم النشاط (AR)", "Name (AR)")}</label><input type="text" data-f="act_ar" value="${esc(state.payload.activity.activity_name_ar)}"></div>
					<div><label>${T("الحالة", "Status")}</label>
						<select data-f="act_status">${["Planned","Active","Suspended","Retired"].map(s=>`<option ${state.payload.activity.status===s?"selected":""}>${s}</option>`).join("")}</select></div>
					<div><label>${T("الوحدة Module", "Module")}</label>
						<select data-f="act_module"><option value="">—</option>${(state.ctx.modules||[]).map(m=>`<option value="${esc(m)}" ${state.payload.activity.module===m?"selected":""}>${esc(m)}</option>`).join("")}</select></div>
				</div>
				<label>${T("الوصف", "Description")}</label><textarea data-f="act_desc" rows="2">${esc(state.payload.activity.description)}</textarea>
			</div>
			<div data-pane="existing" ${modeNew ? "style='display:none'" : ""}>
				<label>${T("اختر النشاط", "Select activity")}</label>
				<select data-f="act_existing"><option value="">—</option>${acts.map(a=>`<option value="${esc(a.name)}" ${state.payload.activity.name===a.name?"selected":""}>${esc(a.activity_name_ar||a.activity_name_en)} (${esc(a.activity_code||a.name)})</option>`).join("")}</select>
			</div>
		</div>`;
	};

	R[1] = function () {
		const branches = (state.ctx.branches || []).filter(b => !state.payload.company || b.company === state.payload.company);
		const rows = state.payload.assignments.map((r, i) => assignRow(r, i)).join("");
		return `
		<div class="wiz-card">
			<h3 class="wiz-title">${T("الشركة والفروع", "Company & Branches")}</h3>
			<div class="wiz-sub">${T("اربط النشاط بفرع أو أكثر وحدد النموذج المالي لكل فرع", "Assign the activity to one or more branches and pick the financial model per branch")}</div>
			<label>${T("الشركة", "Company")}</label>
			<select data-f="company">${(state.ctx.companies||[]).map(c=>`<option value="${esc(c)}" ${state.payload.company===c?"selected":""}>${esc(c)}</option>`).join("")}</select>
			<div style="margin-top:12px">
				<table class="wiz-table"><thead><tr>
					<th>${T("الفرع", "Branch")}</th><th>${T("النموذج المالي", "Financial mode")}</th>
					<th>${T("كيان قانوني مستقل", "Own legal entity")}</th>
					<th>${T("من", "From")}</th><th>${T("إلى", "To")}</th><th></th>
				</tr></thead><tbody data-assign-body>${rows}</tbody></table>
				<button class="wiz-btn" data-act="add-assign" style="margin-top:8px">+ ${T("إضافة فرع", "Add branch")}</button>
			</div>
			<div class="wiz-note">${T("فرع تابع = يُرحّل تحت بُعد الفرع. مستقل = شجرة حسابات ACT-{code} خاصة وقوائم مالية مستقلة.", "Branch-dependent posts under the branch dimension. Independent gets its own ACT-{code} CoA subtree and standalone statements.")}</div>
		</div>`;
	};

	function assignRow(r, i) {
		const branches = (state.ctx.branches || []).filter(b => !state.payload.company || b.company === state.payload.company);
		return `<tr data-assign>
			<td><select class="acct-select" data-d="branch"><option value="">—</option>${branches.map(b=>`<option value="${esc(b.name)}" ${r.branch===b.name?"selected":""}>${esc(b.branch_name||b.name)} (${esc(b.branch_code||"")})</option>`).join("")}</select></td>
			<td><select class="acct-select" data-d="fmode">
				<option value="branch_dependent" ${r.financial_mode!=="independent"?"selected":""}>${T("تابع للفرع","Branch-dependent")}</option>
				<option value="independent" ${r.financial_mode==="independent"?"selected":""}>${T("مستقل","Independent")}</option></select></td>
			<td style="text-align:center"><input type="checkbox" data-d="ole" ${r.own_legal_entity?"checked":""}></td>
			<td><input type="date" data-d="from" value="${esc(r.effective_from||"")}"></td>
			<td><input type="date" data-d="to" value="${esc(r.effective_to||"")}"></td>
			<td><button class="wiz-btn wiz-btn-danger" data-act="del-assign" style="padding:4px 10px">✕</button></td>
		</tr>`;
	}

	R[2] = function () {
		const types = ["تجاري","صناعي","خدمي","مقاولات","عقاري","زراعي","تعليمي","صحي","سياحي","مالي","تجارة عامة"];
		return `
		<div class="wiz-card">
			<h3 class="wiz-title">${T("نوع النشاط", "Activity Type")}</h3>
			<div class="wiz-sub">${T("التصنيف القطاعي ورمز التطبيق — يُستخدم في عزل البيانات والتقارير", "Sector classification & app slug — used for data isolation & reporting")}</div>
			<div class="wiz-grid">
				<div><label>${T("القطاع", "Sector")}</label>
					<input type="text" data-f="act_sector" list="wiz-sectors" value="${esc(state.payload.activity.sector)}">
					<datalist id="wiz-sectors">${types.map(t=>`<option value="${t}">`).join("")}</datalist></div>
				<div><label>${T("رمز التطبيق app_slug", "App slug")}</label><input type="text" data-f="act_slug" value="${esc(state.payload.activity.app_slug)}" placeholder="e.g. trading, manufacturing"></div>
				<div><label>${T("الوحدة", "Module")}</label>
					<select data-f="act_module"><option value="">—</option>${(state.ctx.modules||[]).map(m=>`<option value="${esc(m)}" ${state.payload.activity.module===m?"selected":""}>${esc(m)}</option>`).join("")}</select></div>
			</div>
			<div class="wiz-note">${T("نوع النشاط يحدد القوالب المقترحة للحسابات وسياسات التشغيل — التخصيص الدقيق يتم في الخطوتين 5–6.", "Activity type drives suggested account templates & operating policies — fine-tune in steps 5–6.")}</div>
		</div>`;
	};

	R[3] = function () {
		return `
		<div class="wiz-card">
			<h3 class="wiz-title">${T("المسؤولون والصلاحيات", "Roles & Permissions")}</h3>
			<div class="wiz-sub">${T("الصلاحيات تُدار مركزياً حسب الدور — لا تُكرر هنا", "Permissions are managed centrally per role — not duplicated here")}</div>
			<div class="wiz-note">
				${T("لإدارة من يصل إلى بيانات هذا النشاط: استخدم <b>User Permissions</b> على المستخدمين (Activity / Branch Activity) و <b>Role Permission Manager</b> للأدوار. الحد الأدنى: المحاسب يُعدّ، المدير يعتمد — الفصل بينهما مفروض على الخادم.", "To control who reaches this activity's data: use <b>User Permissions</b> on users (Activity / Branch Activity) and the <b>Role Permission Manager</b> for roles. Minimum: accountant prepares, manager approves — enforced server-side.")}
			</div>
			<div style="margin-top:10px">
				<button class="wiz-btn" data-act="goto-user-perms">${T("فتح صلاحيات المستخدمين", "Open User Permissions")}</button>
				<button class="wiz-btn" data-act="goto-role-perms">${T("فتح مدير صلاحيات الأدوار", "Open Role Permission Manager")}</button>
			</div>
		</div>`;
	};

	R[4] = function () {
		const ccs = state.ctx.cost_centers || [];
		const mode = state.payload.cost_center.mode;
		return `
		<div class="wiz-card">
			<h3 class="wiz-title">${T("مراكز التكلفة", "Cost Centers")}</h3>
			<div class="wiz-sub">${T("ربط النشاط بمركز تكلفة موجود أو إنشاء واحد جديد", "Link the activity to an existing cost center or create a new one")}</div>
			<label><input type="radio" name="cc_mode" data-f="cc_mode" value="none" ${mode==="none"?"checked":""}> ${T("بدون مركز تكلفة", "No cost center")}</label>
			<label><input type="radio" name="cc_mode" data-f="cc_mode" value="existing" ${mode==="existing"?"checked":""}> ${T("مركز تكلفة قائم", "Existing cost center")}</label>
			<label><input type="radio" name="cc_mode" data-f="cc_mode" value="create" ${mode==="create"?"checked":""}> ${T("إنشاء مركز تكلفة جديد", "Create new cost center")}</label>
			<div data-pane="cc_existing" ${mode==="existing"?"":"style='display:none'"} style="margin-top:8px">
				<select data-f="cc_existing"><option value="">—</option>${ccs.map(c=>`<option value="${esc(c.name)}" ${state.payload.cost_center.cost_center===c.name?"selected":""}>${esc(c.cost_center_name)} (${esc(c.name)})</option>`).join("")}</select>
			</div>
			<div data-pane="cc_create" ${mode==="create"?"":"style='display:none'"} style="margin-top:8px">
				<input type="text" data-f="cc_name" value="${esc(state.payload.cost_center.cost_center_name)}" placeholder="${T("اسم مركز التكلفة", "Cost center name")}">
			</div>
			<div class="wiz-note">${T("مراكز التكلفة الحالية تُعرض للتحليل على مستوى النشاط — الربط يتم عبر حقل activity في Cost Center.", "Existing cost centers shown for activity-level analysis — linkage via the activity field on Cost Center.")}</div>
		</div>`;
	};

	R[5] = function () {
		const d = state.payload.defaults;
		return `
		<div class="wiz-card">
			<h3 class="wiz-title">${T("الحسابات الافتراضية", "Default Accounts")}</h3>
			<div class="wiz-sub">${T("حسابات الإيراد/المصروف/COGS الافتراضية للنشاط + جذر ACT-{code} في الدليل الموحد", "Default income/expense/COGS accounts + the ACT-{code} root in the unified CoA")}</div>
			<div class="wiz-grid">
				<div><label>${T("حساب الإيراد الافتراضي", "Default income")}</label><select class="acct-select" data-f="def_income">${accOptions(d.default_income_account)}</select></div>
				<div><label>${T("حساب المصروف الافتراضي", "Default expense")}</label><select class="acct-select" data-f="def_expense">${accOptions(d.default_expense_account)}</select></div>
				<div><label>${T("حساب COGS الافتراضي", "Default COGS")}</label><select class="acct-select" data-f="def_cogs">${accOptions(d.default_cogs_account)}</select></div>
			</div>
			<label style="margin-top:12px"><input type="checkbox" data-f="ensure_root" ${d.ensure_root?"checked":""}> ${T("إنشاء جذر ACT-{code} + الحسابات القياسية تلقائياً (idempotent)", "Create ACT-{code} root + canonical accounts automatically (idempotent)")}</label>
			<div class="wiz-note">${T("لا تُنشأ نسخة مستقلة من دليل الحسابات — كل الحسابات ضمن الدليل الموحد للمؤسسة وتُرقّم بمحرك المقاطع المنشور.", "No parallel chart is created — all accounts live in the company's unified CoA and are numbered by the published segment engine.")}</div>
		</div>`;
	};

	R[6] = function () {
		const branches = (state.ctx.branches || []).filter(b => !state.payload.company || b.company === state.payload.company);
		const rows = state.payload.warehouses.map((r, i) => whRow(r, i)).join("");
		return `
		<div class="wiz-card">
			<h3 class="wiz-title">${T("المستودعات", "Warehouses")}</h3>
			<div class="wiz-sub">${T("اختياري — أنشئ مستودعاً خاصاً بالنشاط أو اربط مستودعات الفرع القائمة", "Optional — create an activity warehouse or link existing branch warehouses")}</div>
			<table class="wiz-table"><thead><tr>
				<th>${T("الإجراء", "Action")}</th><th>${T("مستودع قائم", "Existing")}</th>
				<th>${T("اسم جديد", "New name")}</th><th>${T("كود", "Code")}</th><th>${T("النوع", "Type")}</th><th></th>
			</tr></thead><tbody data-wh-body>${rows}</tbody></table>
			<button class="wiz-btn" data-act="add-wh" style="margin-top:8px">+ ${T("إضافة مستودع", "Add warehouse")}</button>
			<div class="wiz-note">${T("المستودعات تُربط تلقائياً بالنشاط والفرع الأول في التعيينات.", "Warehouses are linked to the activity and the first assigned branch automatically.")}</div>
		</div>`;
	};

	function whRow(r, i) {
		const whs = (state.ctx.warehouses || []).filter(w => !state.payload.company || w.company === state.payload.company);
		const isCreate = r.mode === "create";
		return `<tr data-wh>
			<td><select class="acct-select" data-d="wh_mode">
				<option value="existing" ${!isCreate?"selected":""}>${T("قائم","Existing")}</option>
				<option value="create" ${isCreate?"selected":""}>${T("جديد","New")}</option></select></td>
			<td><select class="acct-select" data-d="wh_existing"><option value="">—</option>${whs.map(w=>`<option value="${esc(w.name)}" ${r.warehouse===w.name?"selected":""}>${esc(w.warehouse_name)} (${esc(w.name)})</option>`).join("")}</select></td>
			<td><input type="text" data-d="wh_name" value="${esc(r.warehouse_name||"")}"></td>
			<td><input type="text" data-d="wh_code" value="${esc(r.warehouse_code||"")}" style="width:90px"></td>
			<td><input type="text" data-d="wh_type" value="${esc(r.warehouse_type||"")}" placeholder="${T("مثال: Raw Material","e.g. Raw Material")}"></td>
			<td><button class="wiz-btn wiz-btn-danger" data-act="del-wh" style="padding:4px 10px">✕</button></td>
		</tr>`;
	}

	R[7] = function () {
		const branches = state.ctx.branches || [];
		const sel = state.payload.assignments[0]?.branch;
		const b = branches.find(x => x.name === sel) || branches[0] || {};
		return `
		<div class="wiz-card">
			<h3 class="wiz-title">${T("الضرائب والعملات", "Tax & Currency")}</h3>
			<div class="wiz-sub">${T("ملخص إعداد الفرع — الإعداد الفعلي يُدار على مستوى الفرع ولا يُكرر هنا", "Branch config summary — actual settings live on Branch and are not duplicated")}</div>
			<div class="wiz-kv">
				<b>${T("الفرع المرجعي", "Reference branch")}</b><span>${esc(b.branch_name || sel || "—")} (${esc(b.branch_code || "")})</span>
				<b>${T("دولة الفرع", "Branch country")}</b><span>${esc(b.country_code || "—")}</span>
				<b>${T("ضريبة القيمة المضافة", "VAT rate")}</b><span>${esc(b.default_vat_rate ?? "—")}%</span>
				<b>${T("مزوّد الضريبة", "Tax provider")}</b><span>—</span>
			</div>
			<div class="wiz-note">${T("لتعديل الضرائب (ZATCA/ETA) أو العملات: افتح سجل الفرع — إعداداته تخدم كل الأنشطة المعيّنة عليه.", "To change taxes (ZATCA/ETA) or currencies: open the Branch record — its settings serve all assigned activities.")}</div>
			<button class="wiz-btn" data-act="goto-branch" ${sel?"":"disabled"}>${T("فتح الفرع", "Open Branch")}</button>
		</div>`;
	};

	R[8] = function () {
		return `
		<div class="wiz-card">
			<h3 class="wiz-title">${T("سير العمليات", "Process Flow")}</h3>
			<div class="wiz-sub">${T("سير الاعتماد يُبنى على Workflow المعياري — مصمم السحب والإفلات مرحلة لاحقة", "Approval flows use standard Workflow — the drag & drop designer is a later phase")}</div>
			<div class="wiz-note">
				${T("أضف Workflow على DocTypes التشغيلية (Purchase Order, Journal Entry, Stock Entry…) من <b>Workflow List</b>. محرك المعالجات الديناميكية (خطوات غير محدودة + شروط + مسارات متفرعة) هو مكوّن مستقل في خارطة الطريق.", "Add Workflows on operational DocTypes (Purchase Order, Journal Entry, Stock Entry…) from the <b>Workflow List</b>. The dynamic process engine (unlimited steps + conditions + branches) is a separate roadmap component.")}
			</div>
			<button class="wiz-btn" data-act="goto-workflows">${T("فتح قائمة سير العمل", "Open Workflow List")}</button>
		</div>`;
	};

	R[9] = function () {
		if (state.result) {
			const r = state.result.results || {};
			const rows = [];
			if (r.activity) rows.push(`<b>${T("النشاط","Activity")}:</b> ${esc(r.activity.name)} ${r.activity.created ? T("(جديد)","(new)") : T("(محدّث)","(updated)")}`);
			(r.branch_activities || []).forEach(b => rows.push(`<b>${T("فرع","Branch")}:</b> ${esc(b.name)} ${b.created ? T("(جديد)","(new)") : T("(محدّث)","(updated)")}`));
			if (r.cost_center) rows.push(`<b>${T("مركز التكلفة","Cost Center")}:</b> ${esc(r.cost_center.name)}`);
			Object.entries(r.accounts || {}).forEach(([k, v]) => rows.push(`<b>${esc(k)}:</b> ${esc(v)}`));
			(r.warehouses || []).forEach(w => rows.push(`<b>${T("مستودع","Warehouse")}:</b> ${esc(w.name)}`));
			return `
			<div class="wiz-card">
				<h3 class="wiz-title">${T("تم الإعداد بنجاح", "Setup completed")}</h3>
				<div class="wiz-ok">${rows.join("<br>") || "—"}</div>
				<div style="margin-top:12px">
					<button class="wiz-btn" data-act="open-activity">${T("فتح النشاط", "Open Activity")}</button>
					<button class="wiz-btn wiz-btn-primary" data-act="reset">${T("إعداد نشاط آخر", "Setup another activity")}</button>
				</div>
			</div>`;
		}
		return `
		<div class="wiz-card">
			<h3 class="wiz-title">${T("المراجعة والاعتماد", "Review & Submit")}</h3>
			<div class="wiz-sub">${T("تحقق من الخطة ثم نفّذ — كل الخطوات في معاملة واحدة على الخادم", "Review the plan then execute — all steps run server-side in one transaction")}</div>
			<div data-view="preview"><div class="wiz-note">${T("اضغط «معاينة الخطة» لعرض ما سيتم إنشاؤه/تعديله قبل التنفيذ.", "Press “Preview plan” to see what will be created/updated before executing.")}</div></div>
			<div style="margin-top:12px;display:flex;gap:8px">
				<button class="wiz-btn" data-act="preview">${T("معاينة الخطة", "Preview plan")}</button>
				<button class="wiz-btn wiz-btn-primary" data-act="submit" disabled>${T("تنفيذ الإعداد", "Execute setup")}</button>
			</div>
		</div>`;
	};

	// ---------------- navigation ----------------
	function render() {
		renderSteps();
		const $b = $root.find('[data-view="body"]').empty();
		$b.html(R[state.step]());
		const isLast = state.step === STEPS.length - 1;
		$root.find('[data-view="nav"]').css("display", state.result ? "none" : "flex");
		$root.find('[data-act="prev"]').prop("disabled", state.step === 0 || !!state.result);
		$root.find('[data-act="next"]').text(isLast ? T("المراجعة ←", "Review →") : T("التالي ←", "Next →"))
			.prop("disabled", !!state.result);
		bindStep();
	}

	function bindStep() {
		const $b = $root.find('[data-view="body"]');
		// activity mode toggle
		$b.find('[data-f="act_mode"]').off("change").on("change", function () {
			const v = $(this).val();
			$b.find('[data-pane="new"]').toggle(v === "new");
			$b.find('[data-pane="existing"]').toggle(v === "existing");
		});
		$b.find('[data-f="company"]').off("change").on("change", function () {
			state.payload.company = $(this).val();
			state.payload.assignments = [];
			state.payload.warehouses = [];
		});
		$b.find('[data-act="add-assign"]').off("click").on("click", function () {
			state.payload.assignments.push({ branch: null, financial_mode: "branch_dependent",
				own_legal_entity: 0, effective_from: null, effective_to: null });
			$b.find('[data-assign-body]').append(assignRow(state.payload.assignments.at(-1), 0));
			bindStepRows();
		});
		$b.find('[data-f="cc_mode"]').off("change").on("change", function () {
			const v = $(this).val();
			$b.find('[data-pane="cc_existing"]').toggle(v === "existing");
			$b.find('[data-pane="cc_create"]').toggle(v === "create");
		});
		$b.find('[data-act="add-wh"]').off("click").on("click", function () {
			state.payload.warehouses.push({ mode: "existing", warehouse: null,
				warehouse_name: "", warehouse_code: "", warehouse_type: null });
			$b.find('[data-wh-body]').append(whRow(state.payload.warehouses.at(-1), 0));
			bindStepRows();
		});
		bindStepRows();
		$b.find('[data-act="goto-user-perms"]').off("click").on("click", () => frappe.set_route("List", "User Permission"));
		$b.find('[data-act="goto-role-perms"]').off("click").on("click", () => frappe.set_route("List", "Role"));
		$b.find('[data-act="goto-branch"]').off("click").on("click", function () {
			const br = state.payload.assignments[0]?.branch; if (br) frappe.set_route("Form", "Branch", br);
		});
		$b.find('[data-act="goto-workflows"]').off("click").on("click", () => frappe.set_route("List", "Workflow"));
		$b.find('[data-act="open-activity"]').off("click").on("click", function () {
			const a = state.result?.results?.activity?.name; if (a) frappe.set_route("Form", "Activity", a);
		});
		$b.find('[data-act="reset"]').off("click").on("click", () => {
			state.step = 0; state.result = null;
			state.payload.activity = { mode: "new", activity_code: "", activity_name_en: "",
				activity_name_ar: "", sector: "", app_slug: "", module: null, description: "", status: "Active" };
			state.payload.assignments = []; state.payload.cost_center = { mode: "none" };
			state.payload.defaults = { default_income_account: null, default_expense_account: null,
				default_cogs_account: null, ensure_root: true };
			state.payload.warehouses = [];
			render();
		});
		$b.find('[data-act="preview"]').off("click").on("click", doPreview);
		$b.find('[data-act="submit"]').off("click").on("click", doSubmit);
	}

	function bindStepRows() {
		const $b = $root.find('[data-view="body"]');
		$b.find('[data-act="del-assign"]').off("click").on("click", function () {
			const idx = $(this).closest("tr").index();
			state.payload.assignments.splice(idx, 1); $(this).closest("tr").remove();
		});
		$b.find('[data-act="del-wh"]').off("click").on("click", function () {
			const idx = $(this).closest("tr").index();
			state.payload.warehouses.splice(idx, 1); $(this).closest("tr").remove();
		});
	}

	async function doPreview() {
		collectPayload();
		const $v = $root.find('[data-view="preview"]').empty()
			.html(`<div class="wiz-note">${T("جارٍ التحقق…", "Validating…")}</div>`);
		try {
			const r = await call("preview_setup", { payload: state.payload });
			if (!r.ok) {
				$v.html(`<div class="wiz-err">${(r.errors || []).map(esc).join("<br>")}${(r.warnings || []).length ? `<br><span style="color:#8a6d1f">${r.warnings.map(esc).join("<br>")}</span>` : ""}</div>`);
				$root.find('[data-act="submit"]').prop("disabled", true);
				return;
			}
			const plan = (r.plan || []).map(s => `• ${esc(s.detail)}`).join("<br>");
			$v.html(`<div class="wiz-ok"><b>${T("الخطة:", "Plan:")}</b><br>${plan || "—"}${(r.warnings||[]).length ? `<br><span style="color:#8a6d1f">${r.warnings.map(esc).join("<br>")}</span>` : ""}</div>`);
			$root.find('[data-act="submit"]').prop("disabled", false);
		} catch (e) {
			$v.html(`<div class="wiz-err">${esc(e.message || e)}</div>`);
		}
	}

	async function doSubmit() {
		collectPayload();
		state.submitting = true;
		const $v = $root.find('[data-view="preview"]');
		$root.find('[data-act="submit"]').prop("disabled", true).text(T("جارٍ التنفيذ…", "Executing…"));
		try {
			const r = await call("submit_setup", { payload: state.payload });
			state.result = r;
			state.submitting = false;
			render();
		} catch (e) {
			state.submitting = false;
			$v.html(`<div class="wiz-err">${esc(e.message || e)}</div>`);
			$root.find('[data-act="submit"]').prop("disabled", false).text(T("تنفيذ الإعداد", "Execute setup"));
		}
	}

	// ---------------- boot ----------------
	async function boot() {
		try {
			const defCompany = frappe.defaults.get_default("company");
			state.payload.company = defCompany || null;
			state.ctx = await call("get_setup_context", { company: state.payload.company });
			if (!state.payload.company && state.ctx.companies?.length) {
				state.payload.company = state.ctx.companies[0];
			}
			render();
		} catch (e) {
			$root.find('[data-view="body"]').html(
				`<div class="wiz-card"><div class="wiz-err">${esc((e && (e.message || e)) || e)}</div></div>`);
			if (window.console) console.error("activity-setup-wizard boot failed:", e);
		}
	}
	$root.on("click", '[data-view="steps"] .wiz-step-chip', function () {
		if (state.result) return;
		collectPayload();
		state.step = parseInt($(this).data("step"), 10);
		render();
	});
	$root.on("click", '[data-act="prev"]', () => { collectPayload(); state.step = Math.max(0, state.step - 1); render(); });
	$root.on("click", '[data-act="next"]', () => {
		collectPayload();
		if (state.step < STEPS.length - 1) { state.step += 1; render(); }
	});
	boot();
};
