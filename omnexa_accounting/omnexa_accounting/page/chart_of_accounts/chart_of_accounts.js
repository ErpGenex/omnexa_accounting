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
		scopeLabel: "",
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
	.coa-desk .coa-scope{display:inline-flex;align-items:center;gap:6px;background:#e2f1ee;color:#166e63;border-radius:999px;padding:6px 14px;font-size:12.5px;font-weight:700}
	.coa-desk .coa-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:14px}
.coa-desk table.coa-table tr.seg-inactive td{opacity:.45}
	.coa-desk .seg-in{height:30px;border:1px solid #e6dfd1;border-radius:6px;padding:0 6px;font-size:12.5px;background:#fff}
	.coa-desk .seg-in:focus{border-color:#166e63;outline:none}
	.coa-desk #seg-table td{padding:4px 6px}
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
				<span id="coa-scope-label" class="coa-scope"></span>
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
		const [scope, companies] = await Promise.all([call("get_desk_scope"), call("get_companies")]);
		state.companies = companies || [];
		state.company = scope.company || null;
		state.branch = scope.branch || null;
		state.activity = scope.activity || null;
		state.scopeLabel = scope.label || "";
		$root.find("#coa-scope-label").text(
			state.scopeLabel || T("كل النطاقات", "All scope"));
		await loadTypes();
		switchTab(state.tab);
	}

	async function loadBranches($b, company) {
		$b.empty().append(`<option value="">${T("— الفرع —", "— Branch —")}</option>`);
		const comp = company || state.company;
		if (!comp) return;
		const rows = await call("get_branches", { company: comp });
		rows.forEach((r) => $b.append(`<option value="${esc(r.name)}">${esc(r.name)}</option>`));
	}

	async function loadActivities($a) {
		$a.empty().append(`<option value="">${T("— النشاط —", "— Activity —")}</option>`);
		const rows = await call("get_activities");
		rows.forEach((r) => {
			const label = r.activity_name_ar || r.name;
			$a.append(`<option value="${esc(r.name)}">${esc(label)}</option>`);
		}
		);
	}

	async function loadParentCandidates($sel, opts) {
		opts = opts || {};
		const current = $sel.val();
		$sel.empty().append(`<option value="">—</option>`);
		const comp = opts.company || state.company;
		if (!comp) return;
		const rows = await call("get_parent_candidates", {
			company: comp,
			main_account_type: opts.main_account_type || null,
			sub_account_type: opts.sub_account_type || null,
			account_class: opts.account_class || null,
		});
		(rows || []).forEach((r) => {
			const label = r.account_label || r.account_name || r.name;
			const num = r.account_number ? `${r.account_number} — ` : "";
			$sel.append(`<option value="${esc(r.name)}">${esc(num + label)}</option>`);
		});
		// keep the existing value selectable even if it falls outside the
		// current type filter, so editing never silently clears the parent
		if (current && !(rows || []).some((r) => r.name === current)) {
			$sel.append(`<option value="${esc(current)}">${esc(current)} (${T("خارج الفلتر", "outside filter")})</option>`);
		}
		if (current) $sel.val(current);
		else if (opts.preset && (rows || []).some((r) => r.name === opts.preset)) $sel.val(opts.preset);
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
		if (!state.company) { $v.html(`<div class="coa-empty">${T("حدد الشركة من الفلتر العام في الشريط العلوي", "Select a company from the global filter in the top bar")}</div>`); return; }
		const statsP = call("get_coa_stats");
		const rowsP = call("get_coa_tree");
		const [stats, rows] = await Promise.all([statsP, rowsP]);
		state.rows = rows;

		const $card = $(`<div class="coa-card"><div class="coa-filters">
			<input data-f="q" placeholder="${T("بحث برقم أو اسم الحساب…", "Search number or name…")}" style="min-width:240px">
			<span style="color:#8a8172;font-size:12px">${T(`${rows.length} حساب`, `${rows.length} accounts`)}</span>
			<span style="margin-inline-start:auto"></span>
			<button class="coa-btn coa-btn-ghost" data-act="expand-all">${T("⤢ فتح الكل", "Expand all")}</button>
			<button class="coa-btn coa-btn-ghost" data-act="export-excel" title="${T("تصدير Excel", "Export Excel")}">⬇ ${T("Excel", "Excel")}</button>
			<button class="coa-btn coa-btn-ghost" data-act="print-pdf" title="${T("طباعة / PDF", "Print / PDF")}">🖨 ${T("طباعة", "Print")}</button>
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
				$tb.append(`<tr data-name="${esc(r.name)}" data-nt="${esc(r.node_type || "gl")}" style="cursor:pointer">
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
						${canWrite() && (r.node_type || "gl") === "gl" && !cint0js(r.is_group) ? `<button class="coa-btn coa-btn-ghost" data-del="${esc(r.name)}" title="${T("حذف (بدون حركات)", "Delete (unused)")}" style="padding:4px 10px;font-size:12px;color:#a5443a">🗑</button>` : ""}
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
			const name = $(this).data("edit");
			const nt = $(this).closest("tr").data("nt") || "gl";
			if (nt === "coa") frappe.set_route("Form", "Chart of Account", name);
			else openForm(name);
		});
		$card.on("click", "[data-addchild]", function (e) {
			e.stopPropagation();
			openForm(null, $(this).data("addchild"));
		});
		$card.on("click", "[data-del]", async function (e) {
			e.stopPropagation();
			const name = $(this).data("del");
			const row = rows.find((r) => r.name === name) || {};
			frappe.confirm(
				T(`حذف الحساب "${name}"؟ سيتم رفض الحذف إن كان له حركات أو حسابات فرعية.`,
				  `Delete account "${name}"? Deletion is refused if it has transactions or children.`),
				async () => {
					try {
						await call("delete_account", { name });
						frappe.show_alert({ message: T("تم الحذف", "Deleted"), indicator: "green" });
						renderChart();
					} catch (err) { frappe.msgprint(__(err.message || err)); }
				});
		});
		$card.on("click", '[data-act="expand-all"]', function () {
			state.rows.forEach((r) => expanded.add(r.name));
			draw();
		});
		$card.on("click", '[data-act="export-excel"]', function () {
			const p = $.param({ company: state.company, branch: state.branch || "", activity: state.activity || "" });
			window.open(`/api/method/omnexa_accounting.coa_desk_api.export_coa_excel?${p}`, "_blank");
		});
		$card.on("click", '[data-act="print-pdf"]', function () { printCoa(rows); });
		$card.on("click", "tr[data-name]", function (e) {
			if ($(e.target).is("button,a")) return;
			const name = $(this).data("name");
			const nt = $(this).data("nt") || "gl";
			if (nt === "coa") frappe.set_route("Form", "Chart of Account", name);
			else openForm(name);
		});
	}

	function cint0js(v) { return v ? 1 : 0; }
	function canWrite() {
		const roles = frappe.user_roles || [];
		return frappe.session.user === "Administrator" || roles.includes("System Manager") || roles.includes("Accounts Manager");
	}

	/* ---------------- print / PDF ---------------- */

	function printCoa(rows) {
		const comp = (state.companies || []).find((c) => c.name === state.company) || {};
		const title = isRtl ? "دليل الحسابات" : "Chart of Accounts";
		const compName = comp.company_name || state.company || "—";
		const dateStr = frappe.datetime.str_to_user(frappe.datetime.get_datetime_as_string());
		const scopeBits = [state.scopeLabel || ""].filter(Boolean).join(" · ");

		// tree via parent_account with lft/rgt ordering fallback
		const byParent = {};
		const ids = new Set(rows.map((r) => r.name));
		rows.forEach((r) => {
			const p = r.parent_account && ids.has(r.parent_account) ? r.parent_account : "";
			(byParent[p] = byParent[p] || []).push(r);
		});
		let body = "";
		const walk = (nodes, depth) => {
			nodes.forEach((r) => {
				const kids = byParent[r.name] || [];
				const isGroup = cint0js(r.is_group) || r.node_type === "coa";
				const num = esc(r.account_number || "—");
				const name = esc(r.account_name || "—");
				const ar = esc(r.account_name_ar || "—");
				const cls = esc(r.account_class || "—");
				const typ = esc(r.main_account_type || r.account_type || "—");
				body += `<tr class="${isGroup ? "grp" : ""}">
					<td style="padding-inline-start:${depth * 18}px">${isGroup ? "▸ " : ""}${num}</td>
					<td style="padding-inline-start:${depth * 14}px;font-weight:${isGroup ? 700 : 400}">${name}${r.account_name_ar ? ` <span style="color:#666">(${ar})</span>` : ""}</td>
					<td>${ar}</td><td>${cls}</td><td>${typ}</td>
					<td>${isGroup ? (isRtl ? "مجموعة" : "Group") : (isRtl ? "ترحيل" : "Posting")}</td>
				</tr>`;
				if (kids.length) walk(kids, depth + 1);
			});
		};
		walk(byParent[""] || [], 0);

		const html = `<!DOCTYPE html><html dir="${isRtl ? "rtl" : "ltr"}" lang="${isRtl ? "ar" : "en"}"><head><meta charset="utf-8"><title>${title} — ${esc(compName)}</title>
		<style>
			*{font-family:'Segoe UI',Tahoma,Arial,sans-serif}
			body{margin:24px;color:#1c1a17;font-size:11.5px}
			.hdr{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #166e63;padding-bottom:10px;margin-bottom:14px}
			.hdr h1{margin:0;font-size:20px;color:#166e63}
			.hdr .sub{color:#8a8172;font-size:11px;margin-top:4px}
			.meta{text-align:${isRtl ? "left" : "right"};font-size:10.5px;color:#555}
			table{width:100%;border-collapse:collapse}
			th{background:#166e63;color:#fff;padding:7px 8px;text-align:start;font-size:11px}
			td{padding:5px 8px;border-bottom:1px solid #e8e2d4;vertical-align:top}
			tr.grp td{background:#f6f3ec}
			tr:nth-child(even) td{background:#fbfaf6}
			tr.grp:nth-child(even) td{background:#f0ede4}
			.foot{margin-top:14px;font-size:9.5px;color:#999;text-align:center}
			@media print{body{margin:10mm}}
		</style></head><body>
		<div class="hdr">
			<div><h1>${title}</h1><div class="sub">${esc(compName)}${scopeBits ? " · " + esc(scopeBits) : ""}</div></div>
			<div class="meta">${T("تاريخ الطباعة:", "Printed:")} ${esc(dateStr)}<br>${T("الحسابات:", "Accounts:")} ${rows.length}<br>${T("بواسطة:", "By:")} ${esc(frappe.session.user)}</div>
		</div>
		<table><thead><tr>
			<th style="width:14%">${T("رقم الحساب", "Account No.")}</th>
			<th style="width:34%">${T("اسم الحساب", "Account Name")}</th>
			<th style="width:20%">${T("الاسم (ع)", "Name (AR)")}</th>
			<th style="width:12%">${T("الفئة", "Class")}</th>
			<th style="width:12%">${T("النوع", "Type")}</th>
			<th style="width:8%">${T("النوع", "Kind")}</th>
		</tr></thead><tbody>${body}</tbody></table>
		<div class="foot">ERPGenex · ${title} · ${esc(compName)} — ${esc(dateStr)}</div>
		<script>window.onload=function(){window.print();}</script>
		</body></html>`;

		const w = window.open("", "_blank", "width=900,height=700");
		if (!w) { frappe.msgprint(T("اسمح بالنوافذ المنبثقة للطباعة", "Allow pop-ups to print")); return; }
		w.document.write(html);
		w.document.close();
	}

	async function openForm(name, parent) {
		state.editing = name || null;
		$root.find('[data-view="chart"],[data-view="types"],[data-view="numbering"]').hide();
		$root.find('[data-view="form"]').show();
		renderForm(name, parent);
	}

	/* ---------------- numbering preview chips ---------------- */

	function renderNumberPreview(r) {
		if (!r) return "";
		const parts = r.parts || [];
		if (!parts.length) {
			return `<div style="font-family:monospace;font-size:12px;color:#166e63">${esc(r.account_number || T("(لا ترقيم مقطعي)", "(no segment numbering)"))}</div>`;
		}
		const chips = parts.map((p, i) => {
			const sep = i > 0 ? (p.separator || "-") : "";
			const label = esc(isRtl ? (p.name_ar || p.name_en || p.key || p.type) : (p.name_en || p.name_ar || p.key || p.type));
			const val = p.resolved
				? `<b style="font-family:monospace;font-size:13px;color:#166e63">${esc(p.value)}</b>`
				: `<b style="font-family:monospace;font-size:13px;color:#b45309">${esc(p.value || p.placeholder || "0")}</b>`;
			return `${sep ? `<span style="font-family:monospace;font-weight:800;color:#166e63">${esc(sep)}</span>` : ""}
			<span class="coa-seg" style="flex-direction:column;align-items:center;gap:1px;padding:5px 9px" title="${label}">
				<span style="font-size:10px;color:#8a8172;font-weight:600">${label}</span>${val}</span>`;
		}).join("");
		const next = r.account_number
			? `<div style="margin-top:6px;font-family:monospace;font-size:13px;font-weight:700;color:#166e63">${T("الرقم التالي:", "Next:")} ${esc(r.account_number)}</div>`
			: `<div style="margin-top:6px;font-size:11.5px;color:#8a8172">${T("اختر الفرع/النشاط لعرض الرقم الكامل", "Pick branch/activity for the full number")}</div>`;
		return `<div>${chips}</div>${next}`;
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
				const code = t.type_code ? `${esc(t.type_code)} — ` : "";
				opts.push(`<option value="${esc(t.name)}" ${sel}>${code}${esc(t.type_name)}${t.label_ar ? ` · ${esc(t.label_ar)}` : ""}</option>`);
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
					<select data-f="parent_account"><option value="">—</option></select>
					<div class="coa-hint">${T("يُفلتر حسب فئة ونوع الحساب المختار — يجب أن يكون مجموعة", "Filtered by the selected account class/type — must be a group")}</div></div>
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
		loadBranches($v.find('[data-f="branch"]'), comp).then(() => {
			if (doc.branch) $v.find('[data-f="branch"]').val(doc.branch);
		});
		loadActivities($v.find('[data-f="activity"]')).then(() => {
			if (doc.activity) $v.find('[data-f="activity"]').val(doc.activity);
		});
		const refreshParents = () => loadParentCandidates($v.find('[data-f="parent_account"]'), {
			company: $v.find('[data-f="company"]').val(),
			main_account_type: $v.find('[data-f="main_account_type"]').val() || null,
			sub_account_type: $v.find('[data-f="sub_account_type"]').val() || null,
			account_class: $v.find('[data-f="account_class"]').val() || null,
			preset: parentVal || null,
		});
		refreshParents();
		$v.on("change", '[data-f="main_account_type"], [data-f="sub_account_type"], [data-f="account_class"]', refreshParents);
		$v.on("change", '[data-f="company"]', async function () {
			const c = $(this).val();
			await loadBranches($v.find('[data-f="branch"]'), c);
			await loadActivities($v.find('[data-f="activity"]'));
			await refreshParents();
		});
		frappe.db.get_list("Currency", { fields: ["name"], limit_page_length: 200, order_by: "name" }).then((ccy) => {
			(ccy || []).forEach((c) => $v.find('[data-f="account_currency"]').append(`<option ${c.name === doc.account_currency ? "selected" : ""}>${esc(c.name)}</option>`));
		});

		$v.on("click", '[data-act="back-chart"]', () => { state.editing = null; switchTab("chart"); });
		$v.on("click", '[data-act="open-doctype"]', () => { if (name) frappe.set_route("Form", "Chart of Account", name); });
		$v.on("click", '[data-act="preview-num"]', async function () {
			const $hint = $v.find('[data-f="num-preview"]');
			$hint.html(`<span style="color:#8a8172">${T("…", "…")}</span>`);
			try {
				const r = await call("preview_account_number", {
					company: $v.find('[data-f="company"]').val(),
					account_class: $v.find('[data-f="account_class"]').val() || null,
					branch: $v.find('[data-f="branch"]').val() || null,
					activity: $v.find('[data-f="activity"]').val() || null,
					parent_account: $v.find('[data-f="parent_account"]').val() || null,
				});
				$hint.html(renderNumberPreview(r));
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
				const r = await call("save_account", { payload });
				frappe.show_alert({ message: `${T("تم الحفظ", "Saved")}: ${r.account_number || r.name}`, indicator: "green" });
				switchTab("chart");
			} catch (e) {
				frappe.msgprint(__(e.message || e));
			} finally { $b.prop("disabled", false); }
		});
	}

	/* ---------------- account types tab ---------------- */

	const typeCollapsed = new Set();

	function renderTypes() {
		const $v = $root.find('[data-view="types"]').empty().show();
		const all = state.types.all || [];

		// Build a real multi-level tree: children keyed by parent_type -> name.
		const byParent = {};
		const isRoot = (t) => cint0js(t.is_main) || !t.parent_type;
		all.forEach((t) => {
			const p = t.parent_type || "";
			(byParent[p] = byParent[p] || []).push(t);
		});
		Object.values(byParent).forEach((list) => list.sort((a, b) =>
			(cint0_(a.seq) - cint0_(b.seq)) || String(a.type_name || "").localeCompare(String(b.type_name || ""))));

		const visited = new Set();
		const rowHtml = (t, depth) => {
			if (visited.has(t.name)) return "";
			visited.add(t.name);
			const kids = byParent[t.name] || [];
			const collapsed = typeCollapsed.has(t.name);
			const main = isRoot(t);
			const indent = `<span class="coa-indent" style="width:${depth * 22}px"></span>`;
			const arrow = kids.length
				? `<a href="#" data-tgl-type="${esc(t.name)}" style="color:#166e63;text-decoration:none;display:inline-block;width:16px">${collapsed ? "▸" : "▾"}</a>`
				: `<span style="display:inline-block;width:16px"></span>`;
			const badge = main ? `<span class="coa-badge E" style="font-size:10px">${T("رئيسي", "MAIN")}</span>` : "";
			const codeBadge = t.type_code
				? `<span class="coa-badge" style="font-size:10px;font-family:monospace;background:#eef2ff;color:#3730a3">${esc(t.type_code)}</span> `
				: "";
			const kidsHtml = (kids.length && !collapsed) ? kids.map((k) => rowHtml(k, depth + 1)).join("") : "";
			return `<tr${main ? ' style="background:#f8f5ee;font-weight:700"' : ""}>
				<td>${indent}${arrow}${main ? "" : "↳ "}${codeBadge}${esc(t.type_name)} ${badge}</td>
				<td>${esc(t.label_ar || "—")}</td>
				<td>${esc(t.account_class || "—")}</td>
				<td>${cint0js(t.is_active) ? "✓" : "—"}</td>
				<td style="white-space:nowrap">
					<button class="coa-btn coa-btn-ghost" data-act="new-type" data-parent="${esc(t.name)}" style="padding:3px 9px;font-size:12px">${T("+ فرعي", "+ Sub")}</button>
					<button class="coa-btn coa-btn-ghost" data-edit-type="${esc(t.name)}" style="padding:3px 9px;font-size:12px">${T("تعديل", "Edit")}</button>
					<button class="coa-btn coa-btn-ghost" data-del-type="${esc(t.name)}" style="padding:3px 9px;font-size:12px">${T("حذف", "Del")}</button>
				</td></tr>` + kidsHtml;
		};

		// Roots: explicit mains first, then orphans whose parent is missing.
		const rootList = [];
		const seen = new Set();
		all.filter(isRoot).forEach((t) => { rootList.push(t); seen.add(t.name); });
		all.forEach((t) => {
			if (!seen.has(t.name) && (!t.parent_type || !all.some((x) => x.name === t.parent_type))) {
				rootList.push(t); seen.add(t.name);
			}
		});
		const treeHtml = rootList.map((t) => rowHtml(t, 0)).join("");

		$v.html(`
		<div class="coa-card">
			<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
				<h3 style="margin:0">${T("أنواع الحسابات — الشجرة الكاملة", "Account Types — Full Tree")}</h3>
				<div>
					<button class="coa-btn coa-btn-ghost" data-act="new-type" data-parent="">${T("+ نوع فرعي مستقل", "+ Standalone type")}</button>
					<button class="coa-btn coa-btn-primary" data-act="new-type" data-parent="__main__">${T("+ نوع رئيسي", "+ Main type")}</button>
				</div>
			</div>
			<div class="coa-filters" style="margin-bottom:8px">
				<button class="coa-btn coa-btn-ghost" data-act="type-expand-all" style="padding:4px 12px;font-size:12px">${T("⤢ فتح الكل", "Expand all")}</button>
				<button class="coa-btn coa-btn-ghost" data-act="type-collapse-all" style="padding:4px 12px;font-size:12px">${T("⤡ طي الكل", "Collapse all")}</button>
			</div>
			<table class="coa-table"><thead><tr>
				<th>${T("النوع", "Type")}</th><th>${T("الاسم (ع)", "AR")}</th><th>${T("الفئة", "Class")}</th><th>${T("نشط", "Active")}</th><th></th>
			</tr></thead><tbody>
			${treeHtml || `<tr><td colspan="5" class="coa-empty">—</td></tr>`}
			</tbody></table>
		</div>`);

		$v.on("click", "[data-tgl-type]", function (e) {
			e.preventDefault(); e.stopPropagation();
			const n = $(this).data("tgl-type");
			typeCollapsed.has(n) ? typeCollapsed.delete(n) : typeCollapsed.add(n);
			renderTypes();
		});
		$v.on("click", '[data-act="type-expand-all"]', function () { typeCollapsed.clear(); renderTypes(); });
		$v.on("click", '[data-act="type-collapse-all"]', function () {
			all.forEach((t) => { if ((byParent[t.name] || []).length) typeCollapsed.add(t.name); });
			renderTypes();
		});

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
				<div class="coa-field"><label>${T("كود النوع", "Type Code")}</label>
				<input data-f="type_code" value="${esc(existing.type_code || "")}" placeholder="${T("مثال: 02", "e.g. 02")}"></div>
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
			["type_name", "type_code", "label_ar", "account_class", "parent_type", "default_pl_bucket",
				"default_cash_flow_section", "default_working_capital_bucket", "description"].forEach((f) => {
				const val = $m.find(`[data-f="${f}"]`).val();
				if (val) payload[f] = val;
			});
			payload.is_active = $m.find('[data-f="is_active"]').val() === "1" ? 1 : 0;
			payload.seq = parseInt($m.find('[data-f="seq"]').val() || "0", 10);
			try {
				await call("save_account_type", { payload });
				$m.remove();
				await loadTypes(); renderTypes();
				frappe.show_alert({ message: T("تم الحفظ", "Saved"), indicator: "green" });
			} catch (e) { frappe.msgprint(__(e.message || e)); }
		});
	}

	/* ---------------- dynamic segment manager ---------------- */

	const DS_API = "omnexa_accounting.dynamic_segment_api";
	function dcall(method, args) {
		return new Promise((resolve, reject) => {
			frappe.call({ method: `${DS_API}.${method}`, args: args || {}, callback: (r) => {
				if (r.exc) reject(r.exc); else resolve(r.message);
			}});
		});
	}
	const segState = { rows: [], catalog: [], meta: null, dirty: false };

	function segDefaults() {
		return {
			segment_key: "", segment_name_en: "", segment_name_ar: "",
			segment_category: "Analytical", data_type: "Code",
			segment_type: "Fixed", value: "", length: 2, pad_char: "0",
			separator: "-", is_required: 0, allow_general_value: 0,
			general_value: "", parent_segment: "", validation_rule: "",
			is_active: 1, include_in_account_code: 1,
			include_in_account_combination: 1,
			effective_from: "", effective_to: "", seq: (segState.rows.length + 1),
		};
	}

	function segTypeLabel(t) {
		const c = (segState.catalog || []).find((x) => x.segment_type === t);
		return c ? c.category : "";
	}

	async function renderNumbering() {
		const $v = $root.find('[data-view="numbering"]').empty().show();
		if (!state.company) { $v.html(`<div class="coa-empty">${T("حدد الشركة من الفلتر العام في الشريط العلوي", "Select a company from the global filter in the top bar")}</div>`); return; }
		let st;
		try { st = await dcall("get_manager_state", { company: state.company }); }
		catch (e) { $v.html(`<div class="coa-empty">${esc(e.message || e)}</div>`); return; }
		segState.rows = (st.segments || []).map((s) => Object.assign({}, s));
		segState.catalog = st.catalog || [];
		segState.meta = st;
		segState.dirty = false;
		const published = (st.settings && st.settings.status) || "Published";
		const ver = st.settings ? st.settings.schema_version : 0;

		const statusBadge = published === "Published"
			? `<span class="coa-badge R">${T("منشور", "Published")}</span>`
			: `<span class="coa-badge X">${T("مسودة", "Draft")}</span>`;

		const typeOptions = segState.catalog.map((c) =>
			`<option value="${esc(c.segment_type)}">${esc(c.segment_type)} — ${esc(c.category)}</option>`).join("");
		const catOptions = (st.categories || []).map((c) => `<option>${esc(c)}</option>`).join("");
		const dtOptions = (st.data_types || []).map((c) => `<option>${esc(c)}</option>`).join("");

		const rowsHtml = segState.rows.map((s, i) => `
		<tr data-idx="${i}" class="${cint0_(s.is_active) ? "" : "seg-inactive"}">
			<td><input type="number" min="1" class="seg-in seq" value="${esc(s.seq)}" style="width:56px"></td>
			<td><input class="seg-in key" value="${esc(s.segment_key || "")}" placeholder="${T("مفتاح", "key")}" style="width:110px"></td>
			<td><input class="seg-in nen" value="${esc(s.segment_name_en || "")}" style="width:130px"></td>
			<td><input class="seg-in nar" value="${esc(s.segment_name_ar || "")}" style="width:110px"></td>
			<td><select class="seg-in stype">${typeOptions.replace(`value="${esc(s.segment_type)}"`, `value="${esc(s.segment_type)}" selected`)}</select></td>
			<td><input type="number" min="0" class="seg-in len" value="${esc(s.length ?? "")}" style="width:60px"></td>
			<td><input class="seg-in sep" value="${esc(s.separator || "")}" style="width:44px"></td>
			<td style="text-align:center"><input type="checkbox" class="seg-in req" ${cint0_(s.is_required) ? "checked" : ""}></td>
			<td style="text-align:center"><input type="checkbox" class="seg-in gen" ${cint0_(s.allow_general_value) ? "checked" : ""}></td>
			<td><input class="seg-in gval" value="${esc(s.general_value || "")}" style="width:80px" placeholder="${T("عامة", "gen")}"></td>
			<td style="text-align:center"><input type="checkbox" class="seg-in inc" ${s.include_in_account_code == null || cint0_(s.include_in_account_code) ? "checked" : ""}></td>
			<td style="text-align:center"><input type="checkbox" class="seg-in act" ${s.is_active == null || cint0_(s.is_active) ? "checked" : ""}></td>
			<td style="white-space:nowrap">
				<button class="coa-btn coa-btn-ghost seg-up" data-i="${i}" title="${T("أعلى", "Up")}">↑</button>
				<button class="coa-btn coa-btn-ghost seg-dn" data-i="${i}" title="${T("أسفل", "Down")}">↓</button>
				<button class="coa-btn coa-btn-ghost seg-dup" data-i="${i}" title="${T("تكرار", "Duplicate")}">⧉</button>
				<button class="coa-btn coa-btn-ghost seg-edit" data-i="${i}" title="${T("تحرير متقدم", "Advanced")}">✎</button>
				<button class="coa-btn coa-btn-danger seg-del" data-i="${i}" title="${T("حذف/تعطيل", "Delete")}">✕</button>
			</td></tr>`).join("");

		const verRows = (st.versions || []).map((v) => `
			<tr><td><code>${esc(v.name)}</code></td><td>${esc(v.version)}</td>
			<td>${esc(v.segment_count)}</td><td>${esc(v.status)}</td>
			<td>${esc(v.change_summary || "—")}</td><td>${esc(v.published_by || "—")}</td>
			<td>${esc(v.published_on || "—")}</td></tr>`).join("");

		$v.html(`
		<div class="coa-card">
			<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
				<h3 style="margin:0">${T("مدير مقاطع الحسابات الديناميكي", "Dynamic Account Segment Manager")}</h3>
				${statusBadge}
				<span class="coa-badge E">v${esc(ver)}</span>
				<span style="color:#8a8172;font-size:12px">${T("المقاطع الفعّالة في الكود:", "Code segments:")} <b>${esc(st.effective_count)}</b></span>
				<span style="margin-inline-start:auto"></span>
				<button class="coa-btn coa-btn-ghost" data-act="seg-add">${T("+ إضافة مقطع", "+ Add Segment")}</button>
				<button class="coa-btn coa-btn-ghost" data-act="seg-preview">${T("معاينة", "Preview")}</button>
				<button class="coa-btn coa-btn-ghost" data-act="seg-validate">${T("تحقق", "Validate")}</button>
				<button class="coa-btn coa-btn-primary" data-act="seg-save">${T("حفظ مسودة", "Save Draft")}</button>
				<button class="coa-btn coa-btn-primary" data-act="seg-publish" style="background:#3f7d4e">${T("نشر الإعداد", "Publish")}</button>
			</div>
			<p style="color:#8a8172;font-size:12.5px">${T("عدد المقاطع غير ثابت — أضف/احذف/أعد الترتيب من هنا. النشر ينشئ إصدار Schema جديداً ويجمّد اللقطات السابقة؛ الأكواد التاريخية لا تتغير.", "Segment count is dynamic — add/remove/reorder here. Publishing creates a new schema version snapshot; historical codes never change.")}</p>
			<div class="coa-filters" style="margin-bottom:8px">
				<input id="seg-summary" placeholder="${T("ملخص التغيير (اختياري)", "Change summary (optional)")}" style="flex:1;min-width:220px">
			</div>
			<div style="overflow:auto"><table class="coa-table" id="seg-table">
				<thead><tr>
					<th>${T("ترتيب", "Seq")}</th><th>${T("المفتاح", "Key")}</th>
					<th>${T("الاسم EN", "Name EN")}</th><th>${T("الاسم AR", "Name AR")}</th>
					<th>${T("المصدر", "Source")}</th><th>${T("الطول", "Len")}</th>
					<th>${T("فاصل", "Sep")}</th><th>${T("إلزامي", "Req")}</th>
					<th>${T("قيمة عامة", "Gen?")}</th><th>${T("القيمة", "Gen val")}</th>
					<th>${T("في الكود", "In code")}</th><th>${T("فعّال", "Active")}</th>
					<th>${T("إجراءات", "Actions")}</th>
				</tr></thead><tbody>${rowsHtml || `<tr><td colspan="13" class="coa-empty">${T("لا مقاطع — الترقيم يستخدم الأقنعة/التسلسل", "No segments — mask/serial fallback")}</td></tr>`}</tbody>
			</table></div>
			<div id="seg-result" style="margin-top:10px"></div>
			<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:700">${T("سجل الإصدارات", "Version history")}</summary>
				<table class="coa-table" style="margin-top:8px"><thead><tr>
					<th>${T("الإصدار", "Version")}</th><th>${T("المقاطع", "Segs")}</th>
					<th>${T("الحالة", "Status")}</th><th>${T("الملخص", "Summary")}</th>
					<th>${T("بواسطة", "By")}</th><th>${T("التاريخ", "On")}</th>
				</tr></thead><tbody>${verRows || `<tr><td colspan="6" class="coa-empty">—</td></tr>`}</tbody></table>
			</details>
			<hr style="border:none;border-top:1px solid #efe9dc;margin:14px 0">
			<h4>${T("معاينة الرقم التالي (منشور):", "Next number preview (published):")}</h4>
			<div id="seg-live-preview" style="font-family:monospace"></div>
		</div>`);

		// live preview
		dcall("preview_account_number", { company: state.company, dims: { account_class: "Expense" } })
			.then((r) => { $v.find("#seg-live-preview").html(renderNumberPreview(r)); })
			.catch(() => {});

		function collectRows() {
			segState.rows = [];
			$v.find("#seg-table tbody tr[data-idx]").each(function () {
				const i = cint0_($(this).attr("data-idx"));
				const r = segState.rows[i] || {};
				const g = (sel) => $(this).find(sel).val();
				const c = (sel) => $(this).find(sel).is(":checked") ? 1 : 0;
				segState.rows[i] = Object.assign({}, r, {
					seq: cint0_(g(".seq")), segment_key: g(".key"),
					segment_name_en: g(".nen"), segment_name_ar: g(".nar"),
					segment_type: g(".stype"), length: cint0_(g(".len")),
					separator: g(".sep"), is_required: c(".req"),
					allow_general_value: c(".gen"), general_value: g(".gval"),
					include_in_account_code: c(".inc"), is_active: c(".act"),
				});
			});
			segState.rows = segState.rows.filter(Boolean);
			segState.rows.forEach((r, i) => { r.seq = i + 1; });
			return segState.rows;
		}

		function showResult(html) { $v.find("#seg-result").html(html); }
		function fmtCheck(r) {
			let h = "";
			(r.errors || []).forEach((e) => { h += `<div style="color:#a5443a">✖ ${esc(e)}</div>`; });
			(r.warnings || []).forEach((w) => { h += `<div style="color:#b45309">⚠ ${esc(w)}</div>`; });
			if (r.current_preview !== undefined) {
				h += `<div style="margin-top:6px;font-family:monospace;font-size:12px">
					${T("الحالي:", "Current:")} <b>${esc(r.current_preview || "—")}</b><br>
					${T("الجديد:", "New:")} <b>${esc(r.new_preview || "—")}</b><br>
					${T("المقاطع:", "Segments:")} ${esc(r.current_segment_count)} → ${esc(r.new_segment_count)}</div>`;
			}
			if (r.impact) {
				h += `<div style="margin-top:4px;color:#8a8172;font-size:12px">${T("متأثر:", "Affected:")} ${esc(r.impact.accounts)} ${T("حساب،", "accounts,")} ${esc(r.impact.journal_entries)} ${T("قيد مرحّل", "posted JEs")}</div>`;
			}
			return h || `<div style="color:#3f7d4e">✓ ${T("لا أخطاء", "No errors")}</div>`;
		}

		$v.on("input change", "#seg-table .seg-in", () => { segState.dirty = true; });

		$v.on("click", '[data-act="seg-add"]', () => {
			const r = segDefaults();
			segState.rows.push(r); segState.dirty = true; renderNumbering();
		});
		$v.on("click", ".seg-up,.seg-dn", function () {
			const rows = collectRows();
			let i = cint0_($(this).attr("data-i"));
			const j = $(this).hasClass("seg-up") ? i - 1 : i + 1;
			if (j < 0 || j >= rows.length) return;
			[rows[i], rows[j]] = [rows[j], rows[i]];
			segState.rows = rows; segState.dirty = true; renderNumbering();
		});
		$v.on("click", ".seg-dup", function () {
			const rows = collectRows();
			const i = cint0_($(this).attr("data-i"));
			const copy = Object.assign({}, rows[i], { segment_key: (rows[i].segment_key || "seg") + "_copy" });
			rows.splice(i + 1, 0, copy);
			segState.rows = rows; segState.dirty = true; renderNumbering();
		});
		$v.on("click", ".seg-del", function () {
			const rows = collectRows();
			const i = cint0_($(this).attr("data-i"));
			const used = frappe.confirm(
				T("الحذف الفعلي غير مسموح للمقاطع المستخدمة — سيتم إيقافه (Active=0). متابعة؟",
				  "Hard delete is unsafe for used segments — it will be deactivated instead. Continue?"),
				() => {
					rows[i].is_active = 0; segState.rows = rows; segState.dirty = true; renderNumbering();
				});
		});
		$v.on("click", ".seg-edit", function () {
			const rows = collectRows();
			const i = cint0_($(this).attr("data-i"));
			const r = rows[i];
			const keys = Object.keys(r).filter((k) => !["seq","segment_key","segment_name_en","segment_name_ar","segment_type","length","separator","is_required","allow_general_value","general_value","is_active","include_in_account_code","segment_category","data_type"].includes(k));
			const fields = keys.map((k) => `
				<div class="coa-field"><label>${esc(k)}</label>
				<input data-k="${esc(k)}" value="${esc(r[k] == null ? "" : r[k])}"></div>`).join("");
			const cats = catOptions, dts = dtOptions;
			const html = `
			<div class="coa-modal" id="seg-modal"><div class="coa-modal-card">
				<h3 style="margin-top:0">${T("تحرير متقدم —", "Advanced edit —")} ${esc(r.segment_key || r.segment_type)}</h3>
				<div class="coa-form">
					<div class="coa-field"><label>${T("الفئة", "Category")}</label><select data-k="segment_category">${cats}</select></div>
					<div class="coa-field"><label>${T("نوع البيانات", "Data Type")}</label><select data-k="data_type">${dts}</select></div>
					${fields}
					<div class="coa-field wide"><label>${T("قاعدة التحقق", "Validation Rule")}</label><textarea data-k="validation_rule">${esc(r.validation_rule || "")}</textarea></div>
				</div>
				<div class="coa-actions">
					<button class="coa-btn coa-btn-ghost" id="seg-modal-cancel">${T("إلغاء", "Cancel")}</button>
					<button class="coa-btn coa-btn-primary" id="seg-modal-ok">${T("تطبيق", "Apply")}</button>
				</div></div></div>`;
			$(page.body).append(html);
			const $m = $("#seg-modal");
			$m.find('[data-k="segment_category"]').val(r.segment_category || "Analytical");
			$m.find('[data-k="data_type"]').val(r.data_type || "Code");
			$m.find('[data-k="validation_rule"]').val(r.validation_rule || "");
			$m.on("click", "#seg-modal-cancel", () => $m.remove());
			$m.on("click", "#seg-modal-ok", () => {
				$m.find("[data-k]").each(function () {
					const k = $(this).attr("data-k");
					rows[i][k] = $(this).val();
				});
				segState.rows = rows; segState.dirty = true; $m.remove(); renderNumbering();
			});
		});
		$v.on("click", '[data-act="seg-preview"]', async () => {
			const rows = collectRows();
			showResult(`<div style="color:#8a8172">${T("جارٍ المعاينة…", "Previewing…")}</div>`);
			try {
				const r = await dcall("preview_configuration", { company: state.company, segments: rows });
				showResult(fmtCheck(r));
			} catch (e) { showResult(`<div style="color:#a5443a">${esc(e.message || e)}</div>`); }
		});
		$v.on("click", '[data-act="seg-validate"]', async () => {
			const rows = collectRows();
			try {
				const r = await dcall("validate_configuration", { company: state.company, segments: rows });
				showResult(fmtCheck(r));
			} catch (e) { showResult(`<div style="color:#a5443a">${esc(e.message || e)}</div>`); }
		});
		$v.on("click", '[data-act="seg-save"]', async () => {
			const rows = collectRows();
			const summary = $v.find("#seg-summary").val();
			try {
				const r = await dcall("save_draft", { company: state.company, segments: rows, summary });
				frappe.show_alert({ message: T("حُفظت المسودة", "Draft saved"), indicator: "green" });
				showResult(fmtCheck({ warnings: r.warnings }));
				segState.dirty = false; renderNumbering();
			} catch (e) { showResult(`<div style="color:#a5443a">${esc(e.message || e)}</div>`); }
		});
		$v.on("click", '[data-act="seg-publish"]', () => {
			const rows = collectRows();
			const summary = $v.find("#seg-summary").val();
			frappe.confirm(
				T("نشر الإعداد ينشئ إصدار Schema جديداً ويبدأ محرّك الترقيم باستخدامه فوراً. متابعة؟",
				  "Publishing creates a new schema version and the numbering engine uses it immediately. Continue?"),
				async () => {
					try {
						await dcall("save_draft", { company: state.company, segments: rows, summary });
						const r = await dcall("publish", { company: state.company, summary });
						frappe.show_alert({ message: `${T("نُشر الإصدار", "Published v")}${r.version}`, indicator: "green" });
						segState.dirty = false; renderNumbering();
					} catch (e) { showResult(`<div style="color:#a5443a">${esc(e.message || e)}</div>`); }
				});
		});
	}

	function cint0_(v) { const n = parseInt(v, 10); return isNaN(n) ? 0 : n; }

boot().catch((e) => {
		$(page.body).html(`<div class="coa-empty">${esc(e.message || String(e))}</div>`);
	});
};
