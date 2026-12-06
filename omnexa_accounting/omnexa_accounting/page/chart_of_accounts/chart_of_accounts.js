/* Chart of Accounts desk — دليل حسابات
 * Unified CoA browser + account form + account-type manager + numbering config.
 * Backend: omnexa_accounting.coa_desk_api
 */
frappe.pages["chart-of-accounts"].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({
		parent: wrapper,
		title: __("دليل حسابات"),
		single_column: true,
	});
	page.main.addClass("coa-desk");

	const API = "omnexa_accounting.coa_desk_api";
	const isRtl = (frappe.boot.lang || "").startsWith("ar");
	const T = (ar, en) => (isRtl ? ar : en);

	const state = {
		companies: [],
		company: null,
		branch: null,
		activity: null,
		activities: [],
		rows: [],
		types: { main: [], subs: [], all: [] },
		tab: "chart",
		editing: null,
	};

	const $style = $(`
	<style>
	.coa-desk{font-family:var(--font-stack);color:#2b2620}
	.coa-desk .coa-head{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:14px}
	.coa-desk .coa-title{font-size:20px;font-weight:800;margin:0}
	.coa-desk .coa-sub{color:#8a8172;font-size:13px}
	.coa-desk .coa-tabs{display:flex;gap:6px;border-bottom:2px solid #e6dfd1;margin-bottom:14px;flex-wrap:wrap}
	.coa-desk .coa-tab{padding:9px 16px;border:none;background:none;font-weight:700;font-size:14px;color:#8a8172;cursor:pointer;border-bottom:3px solid transparent;margin-bottom:-2px}
	.coa-desk .coa-tab.active{color:#166e63;border-bottom-color:#166e63}
	.coa-desk .coa-card{background:#fffdf8;border:1px solid #efe9dc;border-radius:14px;box-shadow:0 1px 2px rgba(60,50,35,.05);padding:16px;margin-bottom:14px}
	.coa-desk .coa-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
	.coa-desk .coa-stat{background:#fffdf8;border:1px solid #efe9dc;border-radius:12px;padding:12px}
	.coa-desk .coa-stat b{font-size:20px;display:block}
	.coa-desk .coa-stat span{font-size:11.5px;color:#8a8172}
	.coa-desk .coa-filters{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}
	.coa-desk .coa-filters select,.coa-desk .coa-filters input{height:34px;border:1px solid #e6dfd1;border-radius:8px;padding:0 10px;background:#fff;font-size:13px}
	.coa-desk .coa-btn{display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:999px;font-size:13px;font-weight:600;border:1px solid transparent;cursor:pointer;text-decoration:none}
	.coa-desk .coa-btn-primary{background:#166e63;color:#fff}
	.coa-desk .coa-btn-primary:hover{background:#11574e;color:#fff}
	.coa-desk .coa-btn-ghost{background:#fffdf8;color:#4a443b;border-color:#e6dfd1}
	.coa-desk .coa-btn-ghost:hover{border-color:#166e63;color:#166e63}
	.coa-desk .coa-btn-danger{background:#a5443a;color:#fff}
	.coa-desk table.coa-table{width:100%;border-collapse:collapse;font-size:13px}
	.coa-desk table.coa-table th{background:#f3efe6;text-align:start;padding:8px 10px;font-size:12px;color:#8a8172;border-bottom:1px solid #e6dfd1}
	.coa-desk table.coa-table td{padding:7px 10px;border-bottom:1px dashed #efe9dc}
	.coa-desk table.coa-table tr:hover td{background:#f8f5ee}
	.coa-desk .coa-badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700}
	.coa-desk .coa-badge.A{background:#e6f2e8;color:#3f7d4e}
	.coa-desk .coa-badge.L{background:#fbe9e6;color:#a5443a}
	.coa-desk .coa-badge.E{background:#e7f0f6;color:#3d6b8e}
	.coa-desk .coa-badge.R{background:#e2f1ee;color:#166e63}
	.coa-desk .coa-badge.X{background:#fdf0dd;color:#b45309}
	.coa-desk .coa-group-row td{background:#f8f5ee;font-weight:700;cursor:pointer}
	.coa-desk .coa-indent{display:inline-block}
	.coa-desk .coa-form{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}
	.coa-desk .coa-field label{display:block;font-size:12px;font-weight:600;color:#8a8172;margin-bottom:4px}
	.coa-desk .coa-field input,.coa-desk .coa-field select,.coa-desk .coa-field textarea{width:100%;height:36px;border:1px solid #e6dfd1;border-radius:8px;padding:0 10px;font-size:13px;background:#fff}
	.coa-desk .coa-field textarea{height:auto;padding:8px 10px}
	.coa-desk .coa-field .coa-hint{font-size:11px;color:#8a8172;margin-top:3px}
	.coa-desk .coa-field.wide{grid-column:1/-1}
	.coa-desk .coa-flags{display:flex;flex-wrap:wrap;gap:10px}
	.coa-desk .coa-flags label{display:flex;align-items:center;gap:6px;font-size:13px;border:1px solid #efe9dc;border-radius:8px;padding:6px 10px;background:#fffdf8;cursor:pointer}
	.coa-desk .coa-seg{display:inline-flex;align-items:center;gap:4px;background:#f3efe6;border-radius:8px;padding:4px 8px;margin:2px;font-size:12px;font-family:monospace}
	.coa-desk .coa-tree-item{padding:5px 8px;border-radius:8px;cursor:pointer;font-size:13px;display:flex;justify-content:space-between;gap:8px}
	.coa-desk .coa-tree-item:hover{background:#f3efe6}
	.coa-desk .coa-tree-item.sel{background:#e2f1ee;color:#166e63;font-weight:700}
	.coa-desk .coa-modal{position:fixed;inset:0;background:rgba(40,35,28,.45);display:flex;align-items:center;justify-content:center;z-index:1050}
	.coa-desk .coa-modal .coa-modal-card{background:#fffdf8;border-radius:16px;max-width:560px;width:94%;max-height:88vh;overflow:auto;padding:20px;box-shadow:0 12px 40px rgba(40,35,28,.25)}
	.coa-desk .coa-empty{text-align:center;color:#8a8172;padding:40px 10px}
	.coa-desk .coa-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:14px}
	</style>
	`);
	$(document.head).append($style);

	const $root = $(`
	<div>
		<div class="coa-head">
			<div>
				<h2 class="coa-title">${T("دليل حسابات", "Chart of Accounts")}</h2>
				<div class="coa-sub">${T("شجرة الحسابات، أنواع الحسابات، وترقيم المقاطع", "Account tree, account types & segment numbering")}</div>
			</div>
			<div style="margin-inline-start:auto" class="coa-filters">
				<select data-f="company"><option value="">${T("— الشركة —", "— Company —")}</option></select>
				<select data-f="branch"><option value="">${T("كل الفروع", "All branches")}</option></select>
				<select data-f="activity"><option value="">${T("كل الأنشطة", "All activities")}</option></select>
				<button class="coa-btn coa-btn-primary" data-act="new-account">${T("+ حساب جديد", "+ New Account")}</button>
			</div>
		</div>
		<div class="coa-tabs">
			<button class="coa-tab active" data-tab="chart">${T("الدليل", "Chart")}</button>
			<button class="coa-tab" data-tab="types">${T("أنواع الحسابات", "Account Types")}</button>
			<button class="coa-tab" data-tab="numbering">${T("الترقيم", "Numbering")}</button>
		</div>
		<div data-view="chart"></div>
		<div data-view="types" style="display:none"></div>
		<div data-view="numbering" style="display:none"></div>
		<div data-view="form" style="display:none"></div>
	</div>
	`);
	$(page.body).append($root);

	function call(method, args) {
		return new Promise((resolve, reject) => {
			frappe.call({ method: `${API}.${method}`, args: args || {}, callback: (r) => {
				if (r.exc) reject(r.exc); else resolve(r.message);
			}});
		});
	}

	function esc(v) { return frappe.utils.escape_html(String(v ?? "")); }
	function t_(ar, en) { return T(ar, en); }
	function clsBadge(cls) {
		const map = { Asset: "A", Liability: "L", Equity: "E", Revenue: "R", Expense: "X" };
		const labels = { Asset: "أصول", Liability: "خصوم", Equity: "حقوق ملكية", Revenue: "إيراد", Expense: "مصروف" };
		const k = map[cls] || "X";
		return `<span class="coa-badge ${k}">${esc(isRtl ? (labels[cls] || cls || "—") : (cls || "—"))}</span>`;
	}

	/* ---------------- boot ---------------- */

	async function boot() {
		state.companies = await call("get_companies");
		const $sel = $root.find('[data-f="company"]');
		state.companies.forEach((c) => $sel.append(`<option value="${esc(c.name)}">${esc(c.name)}</option>`));
		const def = frappe.defaults.get_default("company");
		state.company = state.companies.some((c) => c.name === def) ? def : (state.companies[0] || {}).name;
		if (state.company) $sel.val(state.company);
		await loadBranches();
		await loadActivities();
		await loadTypes();
		switchTab(state.tab);
	}

	async function loadBranches() {
		const $b = $root.find('[data-f="branch"]');
		$b.empty().append(`<option value="">${T("كل الفروع", "All branches")}</option>`);
		if (!state.company) return;
		const rows = await call("get_branches", { company: state.company });
		rows.forEach((r) => $b.append(`<option value="${esc(r.name)}">${esc(r.name)}</option>`));
		state.branch = null;
	}

	async function loadActivities() {
		const $a = $root.find('[data-f="activity"]');
		$a.empty().append(`<option value="">${T("كل الأنشطة", "All activities")}</option>`);
		state.activities = await call("get_activities");
		state.activities.forEach((r) => {
			const label = r.activity_name_ar || r.name;
			$a.append(`<option value="${esc(r.name)}">${esc(label)}</option>`);
		});
		state.activity = null;
	}

	async function loadTypes() {
		state.types = await call("get_account_types");
	}

	/* ---------------- tabs ---------------- */

	function switchTab(tab) {
		state.tab = tab;
		$root.find(".coa-tab").removeClass("active");
		$root.find(`.coa-tab[data-tab="${tab}"]`).addClass("active");
		$root.find("[data-view]").hide();
		if (tab === "chart") renderChart();
		else if (tab === "types") renderTypes();
		else if (tab === "numbering") renderNumbering();
		else if (tab === "form") renderForm(state.editing);
	}

	$root.on("click", ".coa-tab", function () { switchTab($(this).data("tab")); });
	$root.on("change", '[data-f="company"]', async function () {
		state.company = $(this).val(); state.branch = null;
		await loadBranches();
		if (state.tab === "chart") renderChart();
		if (state.tab === "numbering") renderNumbering();
	});
	$root.on("change", '[data-f="branch"]', function () {
		state.branch = $(this).val() || null;
		if (state.tab === "chart") renderChart();
	});
	$root.on("change", '[data-f="activity"]', function () {
		state.activity = $(this).val() || null;
		if (state.tab === "chart") renderChart();
	});
	$root.on("click", '[data-act="new-account"]', function () {
		state.editing = null;
		$root.find('[data-view="chart"],[data-view="types"],[data-view="numbering"]').hide();
		$root.find('[data-view="form"]').show();
		renderForm(null);
	});

	/* ---------------- chart tab ---------------- */

	let expanded = new Set();

	async function renderChart() {
		const $v = $root.find('[data-view="chart"]').empty().show();
		if (!state.company) { $v.html(`<div class="coa-empty">${T("اختر شركة", "Select a company")}</div>`); return; }
		const statsP = call("get_coa_stats", { company: state.company, branch: state.branch || "", activity: state.activity || "" });
		const rowsP = call("get_coa_tree", { company: state.company, branch: state.branch || "", activity: state.activity || "" });
		const [stats, rows] = await Promise.all([statsP, rowsP]);
		state.rows = rows;

		const $card = $(`<div class="coa-card"><div class="coa-filters">
			<input data-f="q" placeholder="${T("بحث برقم أو اسم الحساب…", "Search number or name…")}" style="min-width:240px">
			<span style="color:#8a8172;font-size:12px">${T(`${rows.length} حساب`, `${rows.length} accounts`)}</span>
		</div><div data-tbl></div></div>`);
		$v.append(`
			<div class="coa-card"><div class="coa-grid">
				<div class="coa-stat"><b>${stats.total}</b><span>${T("إجمالي الحسابات", "Total accounts")}</span></div>
				<div class="coa-stat"><b>${stats.groups}</b><span>${T("مجموعات/ترويسات", "Groups/headers")}</span></div>
				<div class="coa-stat"><b>${stats.posting}</b><span>${T("حسابات ترحيل", "Posting accounts")}</span></div>
				<div class="coa-stat"><b>${stats.frozen}</b><span>${T("مجمّدة", "Frozen")}</span></div>
				${Object.entries(stats.by_class || {}).map(([k, n]) => `<div class="coa-stat"><b>${n}</b><span>${esc(k || "—")}</span></div>`).join("")}
			</div></div>`);
		$v.append($card);

		function draw() {
			const q = ($card.find('[data-f="q"]').val() || "").toLowerCase();
			const filtered = !q ? rows : rows.filter((r) =>
				(r.account_number || "").toLowerCase().includes(q) ||
				(r.account_name || "").toLowerCase().includes(q) ||
				(r.account_name_ar || "").toLowerCase().includes(q) ||
				(r.account_label || "").toLowerCase().includes(q));
			// Build tree via lft/rgt
			const byParent = {};
			const ids = new Set(filtered.map((r) => r.name));
			filtered.forEach((r) => {
				const p = r.parent_account && ids.has(r.parent_account) ? r.parent_account : "";
				(byParent[p] = byParent[p] || []).push(r);
			});
			const roots = byParent[""] || [];
			const $tbl = $(`<table class="coa-table"><thead><tr>
				<th>${T("الرقم", "Number")}</th><th>${T("اسم الحساب", "Account")}</th><th>${T("الاسم (ع)", "Name (AR)")}</th>
				<th>${T("الفئة", "Class")}</th><th>${T("النوع الرئيسي", "Main Type")}</th><th>${T("النوع الفرعي", "Sub Type")}</th>
				<th>${T("الحالة", "Status")}</th><th></th></tr></thead><tbody></tbody></table>`);
			const $tb = $tbl.find("tbody");
			const renderNodes = (nodes, depth) => {
				nodes.forEach((r) => {
				const hasKids = (byParent[r.name] || []).length > 0;
				const open = expanded.has(r.name);
				const indent = `<span class="coa-indent" style="width:${depth * 22}px"></span>`;
				const toggle = hasKids ? `<a href="#" data-tgl="${esc(r.name)}" style="color:#166e63;text-decoration:none">${open ? "▾" : "▸"}</a> ` : `<span style="display:inline-block;width:14px"></span>`;
				const status = r.is_frozen ? `<span class="coa-badge X">${T("مجمدة", "Frozen")}</span>` : (cint0js(r.is_group) ? `<span class="coa-badge E">${T("مجموعة", "Group")}</span>` : "");
				$tb.append(`<tr data-name="${esc(r.name)}" style="cursor:pointer">
					<td style="font-family:monospace;white-space:nowrap">${indent}${toggle}${esc(r.account_number || "—")}</td>
					<td><b>${esc(r.account_name || "—")}</b> ${r.account_name_ar ? `<span style="color:#8a8172">· ${esc(r.account_name_ar)}</span>` : ""}</td>
					<td>${esc(r.account_name_ar || "—")}</td>
					<td>${clsBadge(r.account_class)}</td>
					<td>${esc(r.main_account_type || "—")}</td>
					<td>${esc(r.sub_account_type || "—")}</td>
					<td>${status}</td>
					<td style="white-space:nowrap">
						<button class="coa-btn coa-btn-ghost" data-edit="${esc(r.name)}" style="padding:4px 10px;font-size:12px">${T("تعديل", "Edit")}</button>
						${canWrite() ? `<button class="coa-btn coa-btn-ghost" data-addchild="${esc(r.name)}" style="padding:4px 10px;font-size:12px">${T("+ فرعي", "+ Child")}</button>` : ""}
					</td></tr>`);
				if (hasKids && open) renderNodes(byParent[r.name], depth + 1);
			});
		};
			renderNodes(roots, 0);
			$card.find("[data-tbl]").empty().append($tbl);
		}
		draw();
		$card.on("input", '[data-f="q"]', draw);
		$card.on("click", "[data-tgl]", function (e) {
			e.preventDefault(); e.stopPropagation();
			const n = $(this).data("tgl");
			expanded.has(n) ? expanded.delete(n) : expanded.add(n);
			draw();
		});
		$card.on("click", "[data-edit]", function (e) {
			e.stopPropagation();
			openForm($(this).data("edit"));
		});
		$card.on("click", "[data-addchild]", function (e) {
			e.stopPropagation();
			openForm(null, $(this).data("addchild"));
		});
		$card.on("click", "tr[data-name]", function (e) {
			if ($(e.target).is("button,a")) return;
			openForm($(this).data("name"));
		});
	}

	function cint0js(v) { return v ? 1 : 0; }
	function canWrite() {
		const roles = frappe.user_roles || [];
		return frappe.session.user === "Administrator" || roles.includes("System Manager") || roles.includes("Accounts Manager");
	}

	async function openForm(name, parent) {
		state.editing = name || null;
		$root.find('[data-view="chart"],[data-view="types"],[data-view="numbering"]').hide();
		$root.find('[data-view="form"]').show();
		renderForm(name, parent);
	}

	/* ---------------- account form ---------------- */

	async function renderForm(name, presetParent) {
		const $v = $root.find('[data-view="form"]').empty().show();
		let doc = null;
		if (name) {
			doc = await call("get_account", { name });
		}
		doc = doc || {};
		const parentVal = presetParent || doc.parent_account || "";

		const typeOpts = (list, current) => {
			const opts = [`<option value="">—</option>`];
			(list || []).forEach((t) => {
				const sel = (t.name === current) ? "selected" : "";
				opts.push(`<option value="${esc(t.name)}" ${sel}>${esc(t.type_name)}${t.label_ar ? ` · ${esc(t.label_ar)}` : ""}</option>`);
			});
			return opts.join("");
		};
		const mainTypes = (state.types.main || []).filter((t) => cint0js(t.is_active) || t.name === doc.main_account_type);
		const subTypes = (state.types.subs || []).filter((t) => cint0js(t.is_active) || t.name === doc.sub_account_type);
		const allTypes = (state.types.all || []);

		const flag = (field, label, val) => `
			<label><input type="checkbox" data-f="${field}" ${cint0js(val) ? "checked" : ""}> ${esc(label)}</label>`;

		$v.html(`
		<div class="coa-card">
			<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
				<h3 style="margin:0">${name ? T("تعديل حساب", "Edit Account") : T("حساب جديد", "New Account")}</h3>
				<button class="coa-btn coa-btn-ghost" data-act="back-chart">${T("→ رجوع للدليل", "→ Back to Chart")}</button>
			</div>
			<div class="coa-form">
				<div class="coa-field"><label>${T("الشركة *", "Company *")}</label>
					<select data-f="company">${state.companies.map((c) => `<option value="${esc(c.name)}" ${c.name === (doc.company || state.company) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
				<div class="coa-field"><label>${T("الفرع", "Branch")}</label>
					<select data-f="branch"><option value="">—</option></select></div>
				<div class="coa-field"><label>${T("النشاط", "Activity")}</label>
					<select data-f="activity"><option value="">—</option></select></div>
				<div class="coa-field"><label>${T("الحساب الأب", "Parent Account")}</label>
					<input data-f="parent_account" list="coa-accounts-list" value="${esc(parentVal)}" placeholder="${T("اسم الحساب الأب (مجموعة)", "Parent group account")}">
					<datalist id="coa-accounts-list">${state.rows.filter((r) => cint0js(r.is_group)).map((r) => `<option value="${esc(r.name)}">${esc(r.account_label || r.account_name || r.name)}</option>`).join("")}</datalist>
					<div class="coa-hint">${T("يجب أن يكون الأب مجموعة (Is Group)", "Parent must be a group account")}</div></div>
				<div class="coa-field"><label>${T("رقم الحساب", "Account Number")}</label>
					<div style="display:flex;gap:6px">
						<input data-f="account_number" value="${esc(doc.account_number || "")}" placeholder="${T("يُولّد تلقائياً حسب الترقيم", "Auto-generated from numbering")}">
						<button class="coa-btn coa-btn-ghost" data-act="preview-num" type="button" title="${T("معاينة الرقم التالي", "Preview next number")}">👁</button>
					</div>
					<div class="coa-hint" data-f="num-preview"></div></div>
				<div class="coa-field"><label><input type="checkbox" data-f="manual_number_override" ${cint0js(doc.manual_number_override) ? "checked" : ""} style="width:auto"> ${T("رقم يدوي (صلاحية)", "Manual override (restricted)")}</label></div>
				<div class="coa-field"><label>${T("اسم الحساب (EN) *", "Account Name (EN) *")}</label>
					<input data-f="account_name" value="${esc(doc.account_name || "")}"></div>
				<div class="coa-field"><label>${T("اسم الحساب (عربي)", "Account Name (AR)")}</label>
					<input data-f="account_name_ar" value="${esc(doc.account_name_ar || "")}" dir="rtl"></div>
				<div class="coa-field"><label>${T("فئة الحساب *", "Account Class *")}</label>
					<select data-f="account_class">
						${["", "Asset", "Liability", "Equity", "Revenue", "Expense"].map((c) => `<option value="${c}" ${c === (doc.account_class || doc.account_type) ? "selected" : ""}>${c || "—"}</option>`).join("")}
					</select></div>
				<div class="coa-field"><label>${T("نوع الترحيل", "Posting Type")}</label>
					<select data-f="posting_type">
						${["Posting", "Header", "Control Account"].map((c) => `<option ${c === (doc.posting_type || "Posting") ? "selected" : ""}>${c}</option>`).join("")}
					</select></div>
				<div class="coa-field"><label>${T("مجموعة؟", "Is Group?")}</label>
					<select data-f="is_group"><option value="0" ${!cint0js(doc.is_group) ? "selected" : ""}>${T("لا — حساب ترحيل", "No — posting")}</option><option value="1" ${cint0js(doc.is_group) ? "selected" : ""}>${T("نعم — ترويسة", "Yes — header")}</option></select></div>
				<div class="coa-field"><label>${T("النوع الرئيسي", "Main Account Type")}</label>
					<select data-f="main_account_type">${typeOpts(mainTypes, doc.main_account_type)}</select></div>
				<div class="coa-field"><label>${T("النوع الفرعي", "Sub Account Type")}</label>
					<select data-f="sub_account_type">${typeOpts(subTypes, doc.sub_account_type)}</select></div>
				<div class="coa-field"><label>${T("تصنيف P&L", "P&L Bucket")}</label>
					<select data-f="pl_bucket"><option value="">—</option>${["Revenue", "Other Income", "COGS", "Operating Expense", "Other Expense"].map((c) => `<option ${c === doc.pl_bucket ? "selected" : ""}>${c}</option>`).join("")}</select></div>
				<div class="coa-field"><label>${T("قسم التدفق النقدي", "Cash Flow Section")}</label>
					<select data-f="cash_flow_section"><option value="">—</option>${["Exclude", "Operating Activities", "Investing Activities", "Financing Activities"].map((c) => `<option ${c === doc.cash_flow_section ? "selected" : ""}>${c}</option>`).join("")}</select></div>
				<div class="coa-field"><label>${T("حساب العمل الجاري", "Working Capital")}</label>
					<select data-f="working_capital_bucket"><option value="">—</option>${["Receivable", "Payable", "Inventory", "Other", "Trade Receivables", "Trade Payables", "Other Working Capital", "Exclude"].map((c) => `<option ${c === doc.working_capital_bucket ? "selected" : ""}>${c}</option>`).join("")}</select></div>
				<div class="coa-field"><label>${T("عملة الحساب", "Account Currency")}</label>
					<select data-f="account_currency"><option value="">—</option></select></div>
				<div class="coa-field"><label>${T("كود التجميع", "Consolidation Code")}</label>
					<input data-f="consolidation_account_code" value="${esc(doc.consolidation_account_code || "")}"></div>
				<div class="coa-field"><label>${T("وسم التقارير", "Group Reporting Tag")}</label>
					<input data-f="group_reporting_tag" value="${esc(doc.group_reporting_tag || "")}"></div>
				<div class="coa-field"><label>${T("مرجع خارجي", "External Ref")}</label>
					<input data-f="external_reference" value="${esc(doc.external_reference || "")}"></div>
				<div class="coa-field wide"><label>${T("الخصائص", "Flags")}</label>
					<div class="coa-flags">
						${flag("intercompany_account", T("بين الشركات", "Intercompany"), doc.intercompany_account)}
						${flag("is_stock_valuation", T("تقييم مخزون", "Stock Valuation"), doc.is_stock_valuation)}
						${flag("is_reconcilable", T("قابل للتسوية", "Reconcilable"), doc.is_reconcilable)}
						${flag("is_bank_account", T("حساب بنكي", "Bank"), doc.is_bank_account)}
						${flag("is_cash_account", T("حساب نقدي", "Cash"), doc.is_cash_account)}
						${flag("is_tax_account", T("حساب ضريبي", "Tax"), doc.is_tax_account)}
						${flag("is_inventory_account", T("حساب مخزون", "Inventory"), doc.is_inventory_account)}
						${flag("allow_direct_posting", T("سماح بالترحيل المباشر", "Direct Posting"), doc.allow_direct_posting)}
						${flag("requires_cost_center", T("يتطلب مركز تكلفة", "Req. Cost Center"), doc.requires_cost_center)}
						${flag("requires_project", T("يتطلب مشروعاً", "Req. Project"), doc.requires_project)}
						${flag("is_frozen", T("مجمّد", "Frozen"), doc.is_frozen)}
					</div></div>
			</div>
			<div class="coa-actions">
				${name ? `<button class="coa-btn coa-btn-ghost" data-act="open-doctype">${T("فتح في النموذج الكامل", "Open full form")}</button>` : ""}
				<button class="coa-btn coa-btn-primary" data-act="save-account">${T("حفظ", "Save")}</button>
				<button class="coa-btn coa-btn-ghost" data-act="back-chart">${T("إلغاء", "Cancel")}</button>
			</div>
		</div>`);

		// populate branch/activity/currency selects
		const comp = doc.company || state.company;
		frappe.call({
			method: `${API}.get_branches`, args: { company: comp },
			callback: (r) => {
				(r.message || []).forEach((b) => $v.find('[data-f="branch"]').append(`<option value="${esc(b.name)}" ${b.name === doc.branch ? "selected" : ""}>${esc(b.name)}</option>`));
			},
		});
		frappe.call({
			method: `${API}.get_activities`, args: {},
			callback: (r) => {
				(r.message || []).forEach((a) => $v.find('[data-f="activity"]').append(`<option value="${esc(a.name)}" ${a.name === doc.activity ? "selected" : ""}>${esc(a.name)}</option>`));
			},
		});
		frappe.db.get_list("Currency", { fields: ["name"], limit_page_length: 200, order_by: "name" }).then((ccy) => {
			(ccy || []).forEach((c) => $v.find('[data-f="account_currency"]').append(`<option ${c.name === doc.account_currency ? "selected" : ""}>${esc(c.name)}</option>`));
		});

		$v.on("click", '[data-act="back-chart"]', () => { state.editing = null; switchTab("chart"); });
		$v.on("click", '[data-act="open-doctype"]', () => { if (name) frappe.set_route("Form", "GL Account", name); });
		$v.on("click", '[data-act="preview-num"]', async function () {
			const $hint = $v.find('[data-f="num-preview"]');
			$hint.text(T("…", "…"));
			try {
				const r = await call("preview_account_number", {
					company: $v.find('[data-f="company"]').val(),
					account_class: $v.find('[data-f="account_class"]').val() || null,
					branch: $v.find('[data-f="branch"]').val() || null,
					activity: $v.find('[data-f="activity"]').val() || null,
					parent_account: $v.find('[data-f="parent_account"]').val() || null,
				});
				$hint.text(r.account_number ? `${T("التالي:", "Next:")} ${r.account_number}` : T("لا يوجد ترقيم مقطعي مُعد — يُستخدم القناع/التسلسل", "No segment config — mask/serial fallback"));
			} catch (e) { $hint.text(""); }
		});
		$v.on("click", '[data-act="save-account"]', async function () {
			const $b = $(this).prop("disabled", true);
			const payload = {};
			const company = $v.find('[data-f="company"]').val();
			const fields = ["account_number", "account_name", "account_name_ar", "branch", "activity",
				"account_class", "posting_type", "main_account_type", "sub_account_type", "pl_bucket",
				"cash_flow_section", "working_capital_bucket", "account_currency",
				"consolidation_account_code", "group_reporting_tag", "external_reference", "parent_account"];
			fields.forEach((f) => {
				const val = $v.find(`[data-f="${f}"]`).val();
				if (val !== "" && val != null) payload[f] = val;
			});
			["manual_number_override", "is_group", "intercompany_account", "is_stock_valuation",
				"is_reconcilable", "is_bank_account", "is_cash_account", "is_tax_account",
				"is_inventory_account", "allow_direct_posting", "requires_cost_center",
				"requires_project", "is_frozen"].forEach((f) => {
				const el = $v.find(`[data-f="${f}"]`);
				if (el.is(":checkbox")) payload[f] = el.is(":checked") ? 1 : 0;
				else if (el.val() !== "" && el.val() != null) payload[f] = parseInt(el.val(), 10);
			});
			// account_class/account_type consistency — server normalizes; send class as type too
			if (payload.account_class) payload.account_type = payload.account_class;
			payload.company = company;
			if (name) payload.name = name;
			try {
				const r = await call("save_account", payload);
				frappe.show_alert({ message: `${T("تم الحفظ", "Saved")}: ${r.account_number || r.name}`, indicator: "green" });
				switchTab("chart");
			} catch (e) {
				frappe.msgprint(__(e.message || e));
			} finally { $b.prop("disabled", false); }
		});
	}

	/* ---------------- account types tab ---------------- */

	function renderTypes() {
		const $v = $root.find('[data-view="types"]').empty().show();
		const { main, subs } = state.types;
		const subRows = (parentName) => subs
			.filter((s) => s.parent_type === parentName)
			.map((s) => `
				<tr>
					<td style="padding-inline-start:26px">↳ ${esc(s.type_name)}</td>
					<td>${esc(s.label_ar || "—")}</td>
					<td>${esc(s.account_class || "—")}</td>
					<td>${cint0js(s.is_active) ? "✓" : "—"}</td>
					<td style="white-space:nowrap">
						<button class="coa-btn coa-btn-ghost" data-edit-type="${esc(s.name)}" style="padding:3px 9px;font-size:12px">${T("تعديل", "Edit")}</button>
						<button class="coa-btn coa-btn-ghost" data-del-type="${esc(s.name)}" style="padding:3px 9px;font-size:12px">${T("حذف", "Del")}</button>
					</td>
				</tr>`).join("");

		$v.html(`
		<div class="coa-card">
			<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
				<h3 style="margin:0">${T("أنواع الحسابات الرئيسية والفرعية", "Main & Sub Account Types")}</h3>
				<div>
					<button class="coa-btn coa-btn-ghost" data-act="new-type" data-parent="">${T("+ نوع فرعي مستقل", "+ Standalone type")}</button>
					<button class="coa-btn coa-btn-primary" data-act="new-type" data-parent="__main__">${T("+ نوع رئيسي", "+ Main type")}</button>
				</div>
			</div>
			<table class="coa-table"><thead><tr>
				<th>${T("النوع", "Type")}</th><th>${T("الاسم (ع)", "AR")}</th><th>${T("الفئة", "Class")}</th><th>${T("نشط", "Active")}</th><th></th>
			</tr></thead><tbody>
			${main.map((m) => `
				<tr style="background:#f8f5ee;font-weight:700">
					<td>${esc(m.type_name)} <span class="coa-badge E" style="font-size:10px">${T("رئيسي", "MAIN")}</span></td>
					<td>${esc(m.label_ar || "—")}</td>
					<td>${esc(m.account_class || "—")}</td>
					<td>${cint0js(m.is_active) ? "✓" : "—"}</td>
					<td style="white-space:nowrap">
						<button class="coa-btn coa-btn-ghost" data-act="new-type" data-parent="${esc(m.name)}" style="padding:3px 9px;font-size:12px">${T("+ فرعي", "+ Sub")}</button>
						<button class="coa-btn coa-btn-ghost" data-edit-type="${esc(m.name)}" style="padding:3px 9px;font-size:12px">${T("تعديل", "Edit")}</button>
						<button class="coa-btn coa-btn-ghost" data-del-type="${esc(m.name)}" style="padding:3px 9px;font-size:12px">${T("حذف", "Del")}</button>
					</td>
				</tr>${subRows(m.name)}`).join("")}
			</tbody></table>
		</div>`);

		$v.on("click", "[data-act='new-type']", function () {
			openTypeModal(null, $(this).data("parent") || "");
		});
		$v.on("click", "[data-edit-type]", function () {
			const t = state.types.all.find((x) => x.name === $(this).data("edit-type"));
			openTypeModal(t, "");
		});
		$v.on("click", "[data-del-type]", async function () {
			const name = $(this).data("del-type");
			const usage = await call("get_type_usage", { name });
			if ((usage.main_usage + usage.sub_usage) > 0) {
				frappe.msgprint__(`used by ${usage.main_usage + usage.sub_usage} GL account(s)`);
				return;
			}
			frappe.confirm(__(`Delete account type "${name}"?`), async () => {
				await frappe.db.delete_doc("Account Type", name);
				await loadTypes(); renderTypes();
			});
		});
	}

	function openTypeModal(t, presetParent) {
		const existing = t || {};
		const parent = presetParent === "__main__" ? "" : (presetParent || existing.parent_type || "");
		const mainNames = (state.types.main || []).map((m) => m.name);
		const $m = $(`
		<div class="coa-modal"><div class="coa-modal-card">
			<h3 style="margin-top:0">${existing.name ? T("تعديل نوع حساب", "Edit Account Type") : (parent ? T("نوع فرعي جديد", "New Sub Type") : T("نوع حساب جديد", "New Account Type"))}</h3>
			<div class="coa-form">
				<div class="coa-field"><label>${T("اسم النوع (EN) *", "Type Name (EN) *")}</label>
				<input data-f="type_name" value="${esc(existing.type_name || "")}" ${existing.name ? "disabled" : ""}></div>
				<div class="coa-field"><label>${T("الاسم (عربي)", "Arabic Label")}</label>
				<input data-f="label_ar" value="${esc(existing.label_ar || "")}" dir="rtl"></div>
				<div class="coa-field"><label>${T("فئة الحساب", "Account Class")}</label>
				<select data-f="account_class"><option value="">—</option>${["Asset", "Liability", "Equity", "Revenue", "Expense"].map((c) => `<option ${c === existing.account_class ? "selected" : ""}>${c}</option>`).join("")}</select></div>
				<div class="coa-field"><label>${T("النوع الرئيسي الأب", "Parent Main Type")}</label>
				<select data-f="parent_type"><option value="">${T("— رئيسي (بدون أب) —", "— main (no parent) —")}</option>${mainNames.map((n) => `<option value="${esc(n)}" ${n === parent ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div>
				<div class="coa-field"><label>${T("نشط", "Active")}</label>
				<select data-f="is_active"><option value="1" ${existing.is_active !== 0 ? "selected" : ""}>${T("نعم", "Yes")}</option><option value="0" ${cint0js(existing.is_active) === 0 && existing.name ? "selected" : ""}>${T("لا", "No")}</option></select></div>
				<div class="coa-field"><label>${T("الترتيب", "Sort")}</label>
				<input type="number" data-f="seq" value="${esc(existing.seq || 0)}"></div>
				<div class="coa-field"><label>${T("P&L افتراضي", "Default P&L Bucket")}</label>
				<select data-f="default_pl_bucket"><option value="">—</option>${["Revenue", "Other Income", "COGS", "Operating Expense", "Other Expense"].map((c) => `<option ${c === existing.default_pl_bucket ? "selected" : ""}>${c}</option>`).join("")}</select></div>
				<div class="coa-field"><label>${T("تدفق نقدي افتراضي", "Default Cash Flow")}</label>
				<select data-f="default_cash_flow_section"><option value="">—</option>${["Exclude", "Operating Activities", "Investing Activities", "Financing Activities"].map((c) => `<option ${c === existing.default_cash_flow_section ? "selected" : ""}>${c}</option>`).join("")}</select></div>
				<div class="coa-field"><label>${T("رأس مال عامل افتراضي", "Default WC Bucket")}</label>
				<select data-f="default_working_capital_bucket"><option value="">—</option>${["Receivable", "Payable", "Inventory", "Other", "Trade Receivables", "Trade Payables", "Other Working Capital", "Exclude"].map((c) => `<option ${c === existing.default_working_capital_bucket ? "selected" : ""}>${c}</option>`).join("")}</select></div>
				<div class="coa-field wide"><label>${T("وصف", "Description")}</label>
				<textarea data-f="description" rows="2">${esc(existing.description || "")}</textarea></div>
			</div>
			<div class="coa-actions">
				<button class="coa-btn coa-btn-primary" data-act="save-type">${T("حفظ", "Save")}</button>
				<button class="coa-btn coa-btn-ghost" data-act="close-modal">${T("إلغاء", "Cancel")}</button>
			</div>
		</div></div>`);
		$(page.body).append($m);
		$m.on("click", '[data-act="close-modal"], .coa-modal', function (e) {
			if (e.target === this || $(e.target).data("act") === "close-modal") $m.remove();
		});
		$m.on("click", '[data-act="save-type"]', async function () {
			const payload = { name: existing.name || undefined };
			["type_name", "label_ar", "account_class", "parent_type", "default_pl_bucket",
				"default_cash_flow_section", "default_working_capital_bucket", "description"].forEach((f) => {
				const val = $m.find(`[data-f="${f}"]`).val();
				if (val) payload[f] = val;
			});
			payload.is_active = $m.find('[data-f="is_active"]').val() === "1" ? 1 : 0;
			payload.seq = parseInt($m.find('[data-f="seq"]').val() || "0", 10);
			try {
				await call("save_account_type", payload);
				$m.remove();
				await loadTypes(); renderTypes();
				frappe.show_alert({ message: T("تم الحفظ", "Saved"), indicator: "green" });
			} catch (e) { frappe.msgprint(__(e.message || e)); }
		});
	}

	/* ---------------- numbering tab ---------------- */

	async function renderNumbering() {
		const $v = $root.find('[data-view="numbering"]').empty().show();
		if (!state.company) { $v.html(`<div class="coa-empty">${T("اختر شركة", "Select a company")}</div>`); return; }
		const cfg = await call("get_numbering_config", { company: state.company });
		const preview = await call("preview_account_number", { company: state.company, account_class: "Expense" }).catch(() => ({}));
		const segRows = (cfg.segments || []).map((s) => `
			<tr><td>${esc(s.seq)}</td><td>${esc(s.segment_type)}</td><td>${esc(s.value || "—")}</td>
			<td>${esc(s.length || "—")}</td><td>${esc(s.pad_char || "0")}</td><td>${esc(s.separator || "")}</td></tr>`).join("");
		const maskRows = Object.entries(cfg.masks || {}).map(([k, v]) => `<span class="coa-seg">${esc(k)}: <b>${esc(v)}</b></span>`).join(" ");

		$v.html(`
		<div class="coa-card">
			<h3 style="margin-top:0">${T("ترقيم الحسابات — المقاطع", "Account Numbering — Segments")}</h3>
			<p style="color:#8a8172;font-size:13px">${T("يُبنى الرقم من مقاطع مُعدّة في CoA Settings (مثل Oracle): نوع ثابت، فئة، شركة، فرع، نشاط، سنة، تسلسل — مع فواصل مخصصة.", "Number is built from configured segments (Oracle-style): fixed, class, company, branch, activity, year, serial — with custom separators.")}</p>
			${cfg.segments && cfg.segments.length ? `
			<table class="coa-table"><thead><tr><th>#</th><th>${T("نوع المقطع", "Segment")}</th><th>${T("قيمة", "Value")}</th><th>${T("طول", "Len")}</th><th>${T("حشو", "Pad")}</th><th>${T("فاصل", "Sep")}</th></tr></thead><tbody>${segRows}</tbody></table>
			<div style="margin-top:10px"><b>${T("معاينة الرقم التالي (Expense):", "Next number preview (Expense):")}</b> <code>${esc(preview.account_number || "—")}</code></div>`
			: `<div class="coa-empty">${T("لا توجد مقاطع مُعدّة — تُستخدم أقنعة الفئات أو التسلسل الاحتياطي.", "No segments configured — class masks or fallback serial is used.")}</div>`}
			<hr style="border:none;border-top:1px solid #efe9dc;margin:14px 0">
			<h4>${T("أقنعة الفئات", "Class Masks")}</h4>
			<div>${maskRows}</div>
			<div class="coa-actions">
				<button class="coa-btn coa-btn-ghost" data-act="open-coa-settings">${T("فتح CoA Settings", "Open CoA Settings")}</button>
			</div>
		</div>`);
		$v.on("click", '[data-act="open-coa-settings"]', () => frappe.set_route("Form", "CoA Settings", cfg.settings || undefined));
	}

	boot().catch((e) => {
		$(page.body).html(`<div class="coa-empty">${esc(e.message || String(e))}</div>`);
	});
};
