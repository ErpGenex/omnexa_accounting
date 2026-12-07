/* Activity Setup Wizard — معالج إعداد النشاط (v2 rebuild)
 * Static shell renders synchronously; context loads async with
 * visible error surfacing. Backend: activity_setup_api.
 */
frappe.pages["activity-setup-wizard"].on_page_load = function (wrapper) {
	let page;
	try {
		page = frappe.ui.make_app_page({
			parent: wrapper,
			title: __("معالج إعداد النشاط"),
			single_column: true,
		});
	} catch (e) {
		$(wrapper).html(`<div class="text-muted" style="padding:20px">${frappe.utils.escape_html(String(e))}</div>`);
		return;
	}
	page.main.addClass("coa-desk");

	const API = "omnexa_accounting.activity_setup_api";
	const isRtl = (frappe.boot.lang || "").startsWith("ar");
	const T = (ar, en) => (isRtl ? ar : en);
	const esc = (v) => frappe.utils.escape_html(String(v ?? ""));

	const STEPS = [
		["بيانات النشاط", "Activity"], ["الشركة والفروع", "Company & Branches"],
		["نوع النشاط", "Type"], ["الصلاحيات", "Permissions"],
		["مراكز التكلفة", "Cost Centers"], ["الحسابات الافتراضية", "Default Accounts"],
		["المستودعات", "Warehouses"], ["الضرائب والعملات", "Tax & Currency"],
		["سير العمليات", "Process Flow"], ["المراجعة والاعتماد", "Review"],
	];

	const state = {
		ctx: null, ctxError: null, step: 0, submitting: false, result: null,
		payload: {
			company: null,
			activity: { mode: "new", name: null, activity_code: "", activity_name_en: "",
				activity_name_ar: "", sector: "", app_slug: "", module: null,
				description: "", status: "Active" },
			assignments: [],
			cost_center: { mode: "none", cost_center: null, cost_center_name: "" },
			defaults: { default_income_account: null, default_expense_account: null,
				default_cogs_account: null, ensure_root: true },
			warehouses: [],
		},
	};

	const $style = $(`<style>
	.wiz{font-family:var(--font-stack);color:#2b2620}
	.wiz .chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}
	.wiz .chip{padding:5px 11px;border-radius:999px;font-size:12px;font-weight:600;background:#f6f2e9;color:#8a8172;border:1px solid #e6dfd1;cursor:pointer}
	.wiz .chip.on{background:#166e63;color:#fff;border-color:#166e63}
	.wiz .chip.done{background:#e6f2e8;color:#3f7d4e;border-color:#cfe3d4}
	.wiz .card{background:#fffdf8;border:1px solid #efe9dc;border-radius:12px;padding:16px;margin-bottom:12px}
	.wiz h3{font-size:16px;font-weight:800;margin:0 0 3px}
	.wiz .sub{color:#8a8172;font-size:12px;margin-bottom:12px}
	.wiz label{display:block;font-size:12px;font-weight:700;color:#6b6353;margin:10px 0 4px}
	.wiz input[type=text],.wiz input[type=date],.wiz select,.wiz textarea{width:100%;height:34px;border:1px solid #e6dfd1;border-radius:8px;padding:0 9px;font-size:13px;background:#fff}
	.wiz textarea{height:auto;padding:7px 9px}
	.wiz .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}
	.wiz table{width:100%;border-collapse:collapse;font-size:13px}
	.wiz th{background:#f3efe6;text-align:start;padding:7px 9px;font-size:12px;color:#8a8172;border-bottom:1px solid #e6dfd1}
	.wiz td{padding:6px 9px;border-bottom:1px dashed #efe9dc;vertical-align:middle}
	.wiz .btn{display:inline-flex;align-items:center;gap:5px;padding:7px 14px;border-radius:999px;font-size:13px;font-weight:600;border:1px solid #e6dfd1;background:#fffdf8;color:#4a443b;cursor:pointer}
	.wiz .btn:hover{border-color:#166e63;color:#166e63}
	.wiz .btn-p{background:#166e63;color:#fff;border-color:#166e63}
	.wiz .btn:disabled{opacity:.5;cursor:default}
	.wiz .btn-x{color:#b42318;padding:4px 9px}
	.wiz .note{background:#f6f2e9;border:1px dashed #e0d6c2;border-radius:9px;padding:9px 11px;font-size:12.5px;color:#6b6353;margin-top:10px}
	.wiz .err{background:#fdf0f0;border:1px solid #f3c1c1;color:#9b1c1c;border-radius:9px;padding:10px 12px;font-size:12.5px;margin-top:10px}
	.wiz .ok{background:#e6f2e8;border:1px solid #cfe3d4;color:#2f6b3f;border-radius:9px;padding:10px 12px;font-size:12.5px;margin-top:10px}
	.wiz .nav{display:flex;justify-content:space-between;gap:10px;margin-top:8px}
	.wiz .sel{width:100%;height:32px;border:1px solid #e6dfd1;border-radius:8px;padding:0 8px;font-size:12.5px;background:#fff}
	.wiz .kv{display:grid;grid-template-columns:150px 1fr;gap:5px 12px;font-size:13px}
	.wiz .kv b{color:#6b6353}
	.wiz .muted{color:#8a8172;font-size:12px;padding:14px}
	</style>`);
	page.main.append($style);

	const $root = $(`<div class="wiz">
		<div class="chips" data-v="chips"></div>
		<div data-v="banner"></div>
		<div data-v="body"><div class="muted">${T("جارٍ تحميل بيانات الإعداد…", "Loading setup context…")}</div></div>
		<div class="nav" data-v="nav" style="display:none">
			<button class="btn" data-a="prev">${T("→ السابق", "← Previous")}</button>
			<button class="btn btn-p" data-a="next">${T("التالي ←", "Next →")}</button>
		</div>
	</div>`);
	page.main.append($root);

	// ---------- API ----------
	function call(method, args) {
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error(`${method}: timeout`)), 25000);
			frappe.call({
				method: `${API}.${method}`, args: args || {},
				callback: (r) => { clearTimeout(timer); r.exc ? reject(r.exc) : resolve(r.message); },
				error: () => { clearTimeout(timer); reject(new Error(`${method}: request failed`)); },
			});
		});
	}

	// ---------- helpers ----------
	function branches() { return (state.ctx?.branches || []).filter(b => !state.payload.company || b.company === state.payload.company); }
	function warehouses() { return (state.ctx?.warehouses || []).filter(w => !state.payload.company || w.company === state.payload.company); }
	function accOptions(sel) {
		const accs = state.ctx?.accounts || [];
		return `<option value="">—</option>` + accs.map(a =>
			`<option value="${esc(a.name)}" ${a.name === sel ? "selected" : ""}>${esc((a.account_number ? a.account_number + " — " : "") + (a.account_name_ar || a.account_name || a.name))}</option>`).join("");
	}
	function ctxReady() { return !!state.ctx && !state.ctxError; }

	// ---------- payload collect ----------
	function collect() {
		const $b = $root.find('[data-v="body"]');
		const p = state.payload, act = p.activity;
		const v = (f) => $b.find(`[data-f="${f}"]`).val();
		if (v("company")) p.company = v("company");
		act.mode = ($b.find('[data-f="act_mode"]:checked').val()) || act.mode;
		act.name = v("act_existing") || null;
		act.activity_code = (v("act_code") || "").trim();
		act.activity_name_en = (v("act_en") || "").trim();
		act.activity_name_ar = (v("act_ar") || "").trim();
		act.sector = (v("act_sector") || "").trim();
		act.app_slug = (v("act_slug") || "").trim();
		act.module = v("act_module") || null;
		act.description = (v("act_desc") || "").trim();
		act.status = v("act_status") || "Active";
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
		p.cost_center.mode = ($b.find('[data-f="cc_mode"]:checked').val()) || p.cost_center.mode;
		p.cost_center.cost_center = v("cc_existing") || null;
		p.cost_center.cost_center_name = (v("cc_name") || "").trim();
		p.defaults.default_income_account = v("def_income") || null;
		p.defaults.default_expense_account = v("def_expense") || null;
		p.defaults.default_cogs_account = v("def_cogs") || null;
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

	// ---------- step renderers ----------
	function stepHTML(i) {
		try { return R[i](); } catch (e) {
			return `<div class="card"><div class="err">${esc("render: " + (e.message || e))}</div></div>`;
		}
	}
	const R = [];

	R[0] = () => {
		const acts = state.ctx?.activities || [];
		const isNew = state.payload.activity.mode !== "existing";
		return `<div class="card"><h3>${T("بيانات النشاط", "Activity Data")}</h3>
			<div class="sub">${T("نشاط جديد أو قائم — كل التهيئة التالية تُبنى عليه", "New or existing — everything below builds on it")}</div>
			${ctxReady() ? "" : `<div class="note">${T("البيانات تُحمَّل…", "Loading context…")}</div>`}
			<label><input type="radio" data-f="act_mode" value="new" ${isNew ? "checked" : ""}> ${T("نشاط جديد", "New activity")}</label>
			<label><input type="radio" data-f="act_mode" value="existing" ${!isNew ? "checked" : ""}> ${T("نشاط قائم", "Existing activity")}</label>
			<div data-pane="new" ${isNew ? "" : 'style="display:none"'}>
				<div class="grid">
					<div><label>${T("كود النشاط *", "Code *")}</label><input type="text" data-f="act_code" value="${esc(state.payload.activity.activity_code)}"></div>
					<div><label>${T("الاسم EN *", "Name EN *")}</label><input type="text" data-f="act_en" value="${esc(state.payload.activity.activity_name_en)}"></div>
					<div><label>${T("الاسم AR", "Name AR")}</label><input type="text" data-f="act_ar" value="${esc(state.payload.activity.activity_name_ar)}"></div>
					<div><label>${T("الحالة", "Status")}</label><select data-f="act_status">${["Planned", "Active", "Suspended", "Retired"].map(s => `<option ${state.payload.activity.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></div>
					<div><label>${T("الوحدة", "Module")}</label><select data-f="act_module"><option value="">—</option>${(state.ctx?.modules || []).map(m => `<option value="${esc(m)}" ${state.payload.activity.module === m ? "selected" : ""}>${esc(m)}</option>`).join("")}</select></div>
				</div>
				<label>${T("الوصف", "Description")}</label><textarea data-f="act_desc" rows="2">${esc(state.payload.activity.description)}</textarea>
			</div>
			<div data-pane="existing" ${isNew ? 'style="display:none"' : ""}>
				<label>${T("اختر النشاط", "Select activity")}</label>
				<select data-f="act_existing"><option value="">—</option>${acts.map(a => `<option value="${esc(a.name)}" ${state.payload.activity.name === a.name ? "selected" : ""}>${esc(a.activity_name_ar || a.activity_name_en)} (${esc(a.activity_code || a.name)})</option>`).join("")}</select>
			</div></div>`;
	};

	function assignRow(r) {
		return `<tr data-assign>
			<td><select class="sel" data-d="branch"><option value="">—</option>${branches().map(b => `<option value="${esc(b.name)}" ${r.branch === b.name ? "selected" : ""}>${esc(b.branch_name || b.name)} (${esc(b.branch_code || "")})</option>`).join("")}</select></td>
			<td><select class="sel" data-d="fmode">
				<option value="branch_dependent" ${r.financial_mode !== "independent" ? "selected" : ""}>${T("تابع للفرع", "Branch-dep.")}</option>
				<option value="independent" ${r.financial_mode === "independent" ? "selected" : ""}>${T("مستقل", "Independent")}</option></select></td>
			<td style="text-align:center"><input type="checkbox" data-d="ole" ${r.own_legal_entity ? "checked" : ""}></td>
			<td><input type="date" data-d="from" value="${esc(r.effective_from || "")}"></td>
			<td><input type="date" data-d="to" value="${esc(r.effective_to || "")}"></td>
			<td><button class="btn btn-x" data-a="del-assign">✕</button></td></tr>`;
	}

	R[1] = () => `<div class="card"><h3>${T("الشركة والفروع", "Company & Branches")}</h3>
		<div class="sub">${T("اربط النشاط بفرع أو أكثر ونموذجاً مالياً لكل فرع", "Assign activity to branches with a financial model each")}</div>
		<label>${T("الشركة", "Company")}</label>
		<select data-f="company">${(state.ctx?.companies || []).map(c => `<option value="${esc(c)}" ${state.payload.company === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
		<div style="margin-top:10px"><table><thead><tr>
			<th>${T("الفرع", "Branch")}</th><th>${T("النموذج المالي", "Financial mode")}</th>
			<th>${T("كيان مستقل", "Own entity")}</th><th>${T("من", "From")}</th><th>${T("إلى", "To")}</th><th></th>
		</tr></thead><tbody data-v="assign-body">${state.payload.assignments.map(assignRow).join("")}</tbody></table>
		<button class="btn" data-a="add-assign" style="margin-top:8px">+ ${T("إضافة فرع", "Add branch")}</button></div>
		<div class="note">${T("تابع = يُرحّل تحت بُعد الفرع. مستقل = شجرة ACT-{code} خاصة.", "Dependent posts under branch dimension. Independent gets its own ACT-{code} subtree.")}</div></div>`;

	R[2] = () => `<div class="card"><h3>${T("نوع النشاط", "Activity Type")}</h3>
		<div class="sub">${T("التصنيف القطاعي ورمز التطبيق — لعزل البيانات والتقارير", "Sector & app slug — for data isolation & reporting")}</div>
		<div class="grid">
			<div><label>${T("القطاع", "Sector")}</label><input type="text" data-f="act_sector" value="${esc(state.payload.activity.sector)}"></div>
			<div><label>${T("رمز التطبيق", "App slug")}</label><input type="text" data-f="act_slug" value="${esc(state.payload.activity.app_slug)}"></div>
			<div><label>${T("الوحدة", "Module")}</label><select data-f="act_module"><option value="">—</option>${(state.ctx?.modules || []).map(m => `<option value="${esc(m)}" ${state.payload.activity.module === m ? "selected" : ""}>${esc(m)}</option>`).join("")}</select></div>
		</div></div>`;

	R[3] = () => `<div class="card"><h3>${T("المسؤولون والصلاحيات", "Roles & Permissions")}</h3>
		<div class="note">${T("تُدار الصلاحيات مركزياً بالأدوار — لا تُكرر هنا. للمستخدمين: User Permissions على (Activity / Branch Activity).", "Permissions are role-managed centrally. For users: User Permissions on (Activity / Branch Activity).")}</div>
		<div style="margin-top:10px;display:flex;gap:8px">
			<button class="btn" data-a="goto-up">${T("صلاحيات المستخدمين", "User Permissions")}</button>
			<button class="btn" data-a="goto-role">${T("مدير صلاحيات الأدوار", "Role Manager")}</button></div></div>`;

	R[4] = () => {
		const mode = state.payload.cost_center.mode;
		return `<div class="card"><h3>${T("مراكز التكلفة", "Cost Centers")}</h3>
			<div class="sub">${T("ربط بمركز قائم أو إنشاء جديد", "Link existing or create new")}</div>
			<label><input type="radio" data-f="cc_mode" value="none" ${mode === "none" ? "checked" : ""}> ${T("بدون", "None")}</label>
			<label><input type="radio" data-f="cc_mode" value="existing" ${mode === "existing" ? "checked" : ""}> ${T("قائم", "Existing")}</label>
			<label><input type="radio" data-f="cc_mode" value="create" ${mode === "create" ? "checked" : ""}> ${T("جديد", "Create")}</label>
			<div data-pane="cc_existing" ${mode === "existing" ? "" : 'style="display:none"'} style="margin-top:8px">
				<select data-f="cc_existing"><option value="">—</option>${(state.ctx?.cost_centers || []).map(c => `<option value="${esc(c.name)}" ${state.payload.cost_center.cost_center === c.name ? "selected" : ""}>${esc(c.cost_center_name)} (${esc(c.name)})</option>`).join("")}</select></div>
			<div data-pane="cc_create" ${mode === "create" ? "" : 'style="display:none"'} style="margin-top:8px">
				<input type="text" data-f="cc_name" value="${esc(state.payload.cost_center.cost_center_name)}" placeholder="${T("اسم مركز التكلفة", "Cost center name")}"></div></div>`;
	};

	R[5] = () => { const d = state.payload.defaults;
		return `<div class="card"><h3>${T("الحسابات الافتراضية", "Default Accounts")}</h3>
			<div class="sub">${T("إيراد/مصروف/COGS + جذر ACT-{code} في الدليل الموحد", "Income/expense/COGS + ACT-{code} root in unified CoA")}</div>
			<div class="grid">
				<div><label>${T("الإيراد", "Income")}</label><select class="sel" data-f="def_income">${accOptions(d.default_income_account)}</select></div>
				<div><label>${T("المصروف", "Expense")}</label><select class="sel" data-f="def_expense">${accOptions(d.default_expense_account)}</select></div>
				<div><label>${T("COGS", "COGS")}</label><select class="sel" data-f="def_cogs">${accOptions(d.default_cogs_account)}</select></div>
			</div>
			<label style="margin-top:10px"><input type="checkbox" data-f="ensure_root" ${d.ensure_root ? "checked" : ""}> ${T("إنشاء جذر ACT-{code} + الحسابات القياسية تلقائياً", "Auto-create ACT-{code} root + canonical accounts")}</label>
			<div class="note">${T("كل الحسابات ضمن دليل الشركة الموحد — لا نسخة موازية.", "All accounts stay in the company's unified CoA — no parallel chart.")}</div></div>`;
	};

	function whRow(r) {
		const isNew = r.mode === "create";
		return `<tr data-wh>
			<td><select class="sel" data-d="wh_mode">
				<option value="existing" ${!isNew ? "selected" : ""}>${T("قائم", "Existing")}</option>
				<option value="create" ${isNew ? "selected" : ""}>${T("جديد", "New")}</option></select></td>
			<td><select class="sel" data-d="wh_existing"><option value="">—</option>${warehouses().map(w => `<option value="${esc(w.name)}" ${r.warehouse === w.name ? "selected" : ""}>${esc(w.warehouse_name)} (${esc(w.name)})</option>`).join("")}</select></td>
			<td><input type="text" data-d="wh_name" value="${esc(r.warehouse_name || "")}"></td>
			<td><input type="text" data-d="wh_code" value="${esc(r.warehouse_code || "")}" style="width:90px"></td>
			<td><input type="text" data-d="wh_type" value="${esc(r.warehouse_type || "")}"></td>
			<td><button class="btn btn-x" data-a="del-wh">✕</button></td></tr>`;
	}

	R[6] = () => `<div class="card"><h3>${T("المستودعات", "Warehouses")}</h3>
		<div class="sub">${T("اختياري — خاص بالنشاط أو ربط مستودعات الفرع", "Optional — activity warehouse or link branch warehouses")}</div>
		<table><thead><tr><th>${T("الإجراء", "Action")}</th><th>${T("قائم", "Existing")}</th>
		<th>${T("اسم", "Name")}</th><th>${T("كود", "Code")}</th><th>${T("النوع", "Type")}</th><th></th></tr></thead>
		<tbody data-v="wh-body">${state.payload.warehouses.map(whRow).join("")}</tbody></table>
		<button class="btn" data-a="add-wh" style="margin-top:8px">+ ${T("إضافة مستودع", "Add warehouse")}</button></div>`;

	R[7] = () => {
		const bs = state.ctx?.branches || [];
		const sel = state.payload.assignments[0]?.branch;
		const b = bs.find(x => x.name === sel) || bs[0] || {};
		return `<div class="card"><h3>${T("الضرائب والعملات", "Tax & Currency")}</h3>
			<div class="sub">${T("ملخص إعداد الفرع — يُدار على مستوى الفرع", "Branch config summary — managed on Branch")}</div>
			<div class="kv">
				<b>${T("الفرع", "Branch")}</b><span>${esc(b.branch_name || sel || "—")} (${esc(b.branch_code || "")})</span>
				<b>${T("الدولة", "Country")}</b><span>${esc(b.country_code || "—")}</span>
				<b>${T("ض.ق.م", "VAT")}</b><span>${esc(b.default_vat_rate ?? "—")}%</span></div>
			<div class="note">${T("لتعديل الضرائب/العملات: افتح سجل الفرع.", "To change taxes/currencies: open the Branch record.")}</div>
			<button class="btn" data-a="goto-branch" ${sel ? "" : "disabled"} style="margin-top:8px">${T("فتح الفرع", "Open Branch")}</button></div>`;
	};

	R[8] = () => `<div class="card"><h3>${T("سير العمليات", "Process Flow")}</h3>
		<div class="sub">${T("سير الاعتماد عبر Workflow المعياري", "Approval flows via standard Workflow")}</div>
		<div class="note">${T("أضف Workflow على DocTypes التشغيلية من Workflow List.", "Add Workflows on operational DocTypes from Workflow List.")}</div>
		<button class="btn" data-a="goto-wf" style="margin-top:8px">${T("فتح سير العمل", "Open Workflows")}</button></div>`;

	R[9] = () => {
		if (state.result) {
			const r = state.result.results || {}, rows = [];
			if (r.activity) rows.push(`<b>${T("النشاط", "Activity")}:</b> ${esc(r.activity.name)}`);
			(r.branch_activities || []).forEach(b => rows.push(`<b>${T("فرع", "Branch")}:</b> ${esc(b.name)}`));
			if (r.cost_center) rows.push(`<b>${T("مركز التكلفة", "Cost Center")}:</b> ${esc(r.cost_center.name)}`);
			Object.entries(r.accounts || {}).forEach(([k, v]) => rows.push(`<b>${esc(k)}:</b> ${esc(v)}`));
			(r.warehouses || []).forEach(w => rows.push(`<b>${T("مستودع", "Warehouse")}:</b> ${esc(w.name)}`));
			return `<div class="card"><h3>${T("تم الإعداد بنجاح", "Setup completed")}</h3>
				<div class="ok">${rows.join("<br>") || "—"}</div>
				<div style="margin-top:10px;display:flex;gap:8px">
				<button class="btn" data-a="open-act">${T("فتح النشاط", "Open Activity")}</button>
				<button class="btn btn-p" data-a="reset">${T("نشاط آخر", "Another")}</button></div></div>`;
		}
		return `<div class="card"><h3>${T("المراجعة والاعتماد", "Review & Submit")}</h3>
			<div class="sub">${T("معاينة الخطة ثم نفّذ — معاملة واحدة على الخادم", "Preview the plan then execute — one server transaction")}</div>
			<div data-v="preview"><div class="note">${T("اضغط «معاينة الخطة» لعرض ما سيتم.", "Press “Preview plan” to see what will happen.")}</div></div>
			<div style="margin-top:10px;display:flex;gap:8px">
			<button class="btn" data-a="preview">${T("معاينة الخطة", "Preview plan")}</button>
			<button class="btn btn-p" data-a="submit" disabled>${T("تنفيذ الإعداد", "Execute setup")}</button></div></div>`;
	};

	// ---------- render ----------
	function renderChips() {
		$root.find('[data-v="chips"]').html(STEPS.map((s, i) => {
			const cls = i === state.step ? "on" : (i < state.step ? "done" : "");
			return `<span class="chip ${cls}" data-a="goto-step" data-i="${i}">${i + 1}. ${T(s[0], s[1])}</span>`;
		}).join(""));
	}
	function render() {
		try {
			renderChips();
			const $b = $root.find('[data-v="body"]').empty().html(stepHTML(state.step));
			const last = state.step === STEPS.length - 1;
			$root.find('[data-v="nav"]').css("display", state.result ? "none" : "flex");
			$root.find('[data-a="prev"]').prop("disabled", state.step === 0 || !!state.result);
			$root.find('[data-a="next"]').text(last ? T("المراجعة ←", "Review →") : T("التالي ←", "Next →"))
				.prop("disabled", !!state.result);
			bind();
		} catch (e) {
			$root.find('[data-v="body"]').html(`<div class="card"><div class="err">${esc("render: " + (e.message || e))}</div></div>`);
		}
	}
	function bind() {
		const $b = $root.find('[data-v="body"]');
		$b.find('[data-f="act_mode"]').off("change").on("change", function () {
			const v = $(this).val();
			$b.find('[data-pane="new"]').toggle(v === "new");
			$b.find('[data-pane="existing"]').toggle(v === "existing");
		});
		$b.find('[data-f="cc_mode"]').off("change").on("change", function () {
			const v = $(this).val();
			$b.find('[data-pane="cc_existing"]').toggle(v === "existing");
			$b.find('[data-pane="cc_create"]').toggle(v === "create");
		});
		$b.find('[data-f="company"]').off("change").on("change", function () {
			state.payload.company = $(this).val(); state.payload.assignments = []; state.payload.warehouses = [];
		});
		$b.find('[data-a="add-assign"]').off("click").on("click", () => {
			state.payload.assignments.push({ branch: null, financial_mode: "branch_dependent", own_legal_entity: 0, effective_from: null, effective_to: null });
			render();
		});
		$b.find('[data-a="add-wh"]').off("click").on("click", () => {
			state.payload.warehouses.push({ mode: "existing", warehouse: null, warehouse_name: "", warehouse_code: "", warehouse_type: null });
			render();
		});
		$b.find('[data-a="del-assign"]').off("click").on("click", function () {
			state.payload.assignments.splice($(this).closest("tr").index(), 1); render();
		});
		$b.find('[data-a="del-wh"]').off("click").on("click", function () {
			state.payload.warehouses.splice($(this).closest("tr").index(), 1); render();
		});
		$b.find('[data-a="goto-up"]').off("click").on("click", () => frappe.set_route("List", "User Permission"));
		$b.find('[data-a="goto-role"]').off("click").on("click", () => frappe.set_route("List", "Role"));
		$b.find('[data-a="goto-branch"]').off("click").on("click", function () {
			const br = state.payload.assignments[0]?.branch; if (br) frappe.set_route("Form", "Branch", br);
		});
		$b.find('[data-a="goto-wf"]').off("click").on("click", () => frappe.set_route("List", "Workflow"));
		$b.find('[data-a="open-act"]').off("click").on("click", function () {
			const a = state.result?.results?.activity?.name; if (a) frappe.set_route("Form", "Activity", a);
		});
		$b.find('[data-a="reset"]').off("click").on("click", () => {
			state.step = 0; state.result = null;
			state.payload.activity = { mode: "new", name: null, activity_code: "", activity_name_en: "", activity_name_ar: "", sector: "", app_slug: "", module: null, description: "", status: "Active" };
			state.payload.assignments = []; state.payload.warehouses = [];
			state.payload.cost_center = { mode: "none", cost_center: null, cost_center_name: "" };
			state.payload.defaults = { default_income_account: null, default_expense_account: null, default_cogs_account: null, ensure_root: true };
			render();
		});
		$b.find('[data-a="preview"]').off("click").on("click", doPreview);
		$b.find('[data-a="submit"]').off("click").on("click", doSubmit);
	}

	async function doPreview() {
		collect();
		const $v = $root.find('[data-v="preview"]').empty().html(`<div class="note">${T("جارٍ التحقق…", "Validating…")}</div>`);
		try {
			const r = await call("preview_setup", { payload: state.payload });
			const plan = (r.plan || []).map(p => `• ${esc(p.action)} — ${esc(p.detail)}`).join("<br>");
			const errs = (r.errors || []).map(e => `✗ ${esc(e)}`).join("<br>");
			const warns = (r.warnings || []).map(w => `⚠ ${esc(w)}`).join("<br>");
			$v.html(`<div class="${r.ok ? "ok" : "err"}">${errs}${warns}${plan || "—"}</div>`);
			$root.find('[data-a="submit"]').prop("disabled", !r.ok);
		} catch (e) {
			$v.html(`<div class="err">${esc(e.message || e)}</div>`);
		}
	}

	async function doSubmit() {
		collect();
		state.submitting = true;
		const $v = $root.find('[data-v="preview"]');
		const $btn = $root.find('[data-a="submit"]').prop("disabled", true).text(T("جارٍ التنفيذ…", "Executing…"));
		try {
			const r = await call("submit_setup", { payload: state.payload });
			state.result = r;
			render();
		} catch (e) {
			$v.html(`<div class="err">${esc(e.message || e)}</div>`);
			state.submitting = false;
			$btn.prop("disabled", false).text(T("تنفيذ الإعداد", "Execute setup"));
		}
	}

	// ---------- nav ----------
	$root.on("click", '[data-a="prev"]', () => { collect(); state.step = Math.max(0, state.step - 1); render(); });
	$root.on("click", '[data-a="next"]', () => {
		collect();
		if (state.step < STEPS.length - 1) { state.step += 1; render(); }
	});
	$root.on("click", '[data-a="goto-step"]', function () {
		if (state.result) return;
		collect(); state.step = parseInt($(this).data("i"), 10); render();
	});

	// ---------- boot ----------
	async function boot() {
		try {
			state.payload.company = (window.omnexa_core && omnexa_core.view_scope ? omnexa_core.view_scope.get().company : "") || frappe.defaults.get_default("company") || null;
			state.ctx = await call("get_setup_context", { company: state.payload.company });
			state.ctxError = null;
			if (!state.payload.company && state.ctx.companies?.length) {
				state.payload.company = state.ctx.companies[0];
			}
		} catch (e) {
			state.ctxError = e.message || String(e);
		}
		$root.find('[data-v="banner"]').html(state.ctxError
			? `<div class="err">${esc(state.ctxError)} — ${T("الواجهة تعمل لكن القوائم فارغة", "UI works but lists are empty")}</div>` : "");
		$root.find('[data-v="body"]').html(""); // clear loading note
		render();
	}
	render(); // static shell immediately
	boot();
};
