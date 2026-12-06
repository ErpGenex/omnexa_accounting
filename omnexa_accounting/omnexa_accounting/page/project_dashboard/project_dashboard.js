frappe.pages["project-dashboard"].on_page_load = function (wrapper) {
	var page = frappe.ui.make_app_page({
		parent: wrapper,
		title: "لوحة المشروع",
		single_column: true,
	});

	var route = frappe.get_route() || [];
	var projectName = route[1] || null;

	page.main.css({ padding: "20px", "background-color": "#f8fafc", "min-height": "calc(100vh - 90px)" });

	function callAPI(method, args) {
		return new Promise(function (resolve, reject) {
			var settled = false;
			var timer = setTimeout(function () {
				if (!settled) { settled = true; reject(new Error("انتهت مهلة الطلب")); }
			}, 25000);
			frappe.call({
				method: method,
				args: args || {},
				callback: function (r) {
					if (settled) return; settled = true; clearTimeout(timer); resolve(r.message);
				},
				error: function () {
					if (settled) return; settled = true; clearTimeout(timer); reject(new Error("فشل الطلب"));
				},
			});
		});
	}

	function esc(s) {
		return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
	}

	function fmt(v) {
		if (v === null || v === undefined || v === "") return "—";
		var n = parseFloat(v);
		if (!isNaN(n) && String(v).match(/^-?\d+(\.\d+)?$/)) {
			return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
		}
		return esc(v);
	}

	var RELATED = [
		{ key: "sinv", label: "فواتير المبيعات", doctype: "Sales Invoice", field: "project_reference", fields: ["customer", "posting_date", "grand_total", "status"] },
		{ key: "pinv", label: "فواتير المشتريات", doctype: "Purchase Invoice", field: "project_reference", fields: ["supplier", "posting_date", "grand_total", "status"] },
		{ key: "pe", label: "سندات الدفع/التحصيل", doctype: "Payment Entry", field: "project", fields: ["payment_type", "party", "posting_date", "paid_amount"] },
		{ key: "stock", label: "حركات المخزون", doctype: "Stock Entry", field: "project", fields: ["stock_entry_type", "posting_date", "purpose"] },
	];

	function renderShell() {
		page.main.html(
			'<div style="display:flex;gap:14px;align-items:center;margin-bottom:18px">' +
			'<select id="aws-pj-select" class="form-control" style="max-width:380px"></select>' +
			'<button class="btn btn-default btn-sm" id="aws-pj-open">فتح المشروع</button>' +
			'<button class="btn btn-primary btn-sm" id="aws-pj-new">+ مشروع جديد</button>' +
			'<button class="btn btn-default btn-sm" id="aws-pj-wizard">معالج مشروع</button>' +
			'<button class="btn btn-default btn-sm" id="aws-pj-back">→ مساحة العمل</button>' +
			"</div>" +
			'<div id="aws-pj-body"><div style="color:#64748b;padding:30px">اختر مشروعاً…</div></div>'
		);

		callAPI("frappe.client.get_list", {
			doctype: "Project",
			fields: JSON.stringify(["name", "project_name", "status", "company"]),
			limit_page_length: 500,
			order_by: "modified desc",
		}).then(function (rows) {
			var sel = $("#aws-pj-select");
			sel.empty().append('<option value="">— اختر مشروعاً —</option>');
			(rows || []).forEach(function (r) {
				sel.append('<option value="' + esc(r.name) + '">' + esc(r.project_name || r.name) + " — " + esc(r.name) + "</option>");
			});
			if (projectName) sel.val(projectName);
			sel.on("change", function () {
				projectName = sel.val() || null;
				renderBody();
				if (projectName) {
					try { frappe.set_route("project-dashboard", projectName); } catch (e) {}
				}
			});
		}).catch(function () {});

		$("#aws-pj-open").on("click", function () {
			if (projectName) frappe.set_route("Form", "Project", projectName);
		});
		$("#aws-pj-new").on("click", function () { frappe.set_route("Form", "Project"); });
		$("#aws-pj-wizard").on("click", function () { frappe.set_route("project-wizard"); });
		$("#aws-pj-back").on("click", function () { frappe.set_route("accounting-workspace"); });
	}

	function renderBody() {
		var body = $("#aws-pj-body");
		if (!projectName) {
			body.html('<div style="padding:30px;text-align:center;color:#94a3b8">اختر مشروعاً من القائمة لعرض لوحته</div>');
			return;
		}
		body.html('<div style="color:#64748b;padding:20px">جارٍ تحميل لوحة المشروع…</div>');

		callAPI("frappe.client.get", {
			doctype: "Project",
			name: projectName,
		}).then(function (p) {
			if (!p) { body.html('<div style="color:#991b1b;padding:20px">المشروع غير موجود</div>'); return; }

			var html = '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:20px;margin-bottom:18px">';
			html += '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">';
			html += '<h4 style="margin:0">' + esc(p.project_name || p.name) + ' <small style="color:#94a3b8">' + esc(p.name) + "</small></h4>";
			html += '<span style="padding:4px 12px;border-radius:20px;font-size:12px;font-weight:600;' +
				(p.status === "Active" ? "background:#dcfce7;color:#166534" : "background:#f1f5f9;color:#475569") + '">' + esc(p.status || "—") + "</span></div>";
			var rows = [
				["الكود", p.project_code], ["الشركة", p.company], ["الفرع", p.branch],
				["النشاط", p.activity], ["العميل", p.customer], ["مدير المشروع", p.project_manager],
				["مركز التكلفة", p.cost_center], ["النوع", p.project_type], ["الأولوية", p.priority],
				["البداية", p.start_date], ["النهاية", p.end_date], ["العملة", p.currency],
			];
			html += '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px 20px;font-size:13px">';
			rows.forEach(function (r) {
				html += '<div><span style="color:#94a3b8">' + esc(r[0]) + ':</span> <b>' + esc(r[1] || "—") + "</b></div>";
			});
			html += "</div></div>";

			// related sections
			RELATED.forEach(function (rel) {
				html += '<div class="aws-rel" data-key="' + rel.key + '" style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;margin-bottom:14px;overflow:hidden">';
				html += '<div style="padding:12px 16px;border-bottom:1px solid #f1f5f9;display:flex;justify-content:space-between;align-items:center">';
				html += '<b>' + esc(rel.label) + '</b><span class="aws-rel-count" style="color:#94a3b8;font-size:12px">…</span></div>';
				html += '<div class="aws-rel-body" style="padding:12px 16px;color:#94a3b8;font-size:13px">جارٍ التحميل…</div></div>';
			});

			body.html(html);
			loadRelated(projectName);
		}).catch(function (e) {
			body.html('<div style="color:#991b1b;padding:20px">خطأ: ' + esc(e.message || e) + "</div>");
		});
	}

	function loadRelated(projectName) {
		RELATED.forEach(function (rel) {
			var box = $(".aws-rel[data-key='" + rel.key + "']");
			callAPI("frappe.client.get_list", {
				doctype: rel.doctype,
				fields: JSON.stringify(["name", "modified"].concat(rel.fields)),
				filters: JSON.stringify([[rel.field, "=", projectName]]),
				order_by: "modified desc",
				limit_page_length: 10,
			}).then(function (rows) {
				box.find(".aws-rel-count").text(rows && rows.length ? rows.length + " سجل" : "لا توجد سجلات");
				var inner = box.find(".aws-rel-body");
				if (!rows || !rows.length) {
					inner.text("لا توجد سجلات مرتبطة بهذا المشروع");
					return;
				}
				var html = '<table class="table table-condensed" style="margin:0;font-size:12px">';
				rows.forEach(function (r) {
					html += '<tr class="aws-rel-row" data-name="' + esc(r.name) + '" style="cursor:pointer">';
					html += "<td><b>" + esc(r.name) + "</b></td>";
					rel.fields.forEach(function (f) { html += "<td>" + fmt(r[f]) + "</td>"; });
					html += "</tr>";
				});
				inner.html(html + "</table>");
				inner.find(".aws-rel-row").on("click", function () {
					frappe.set_route("Form", rel.doctype, $(this).attr("data-name"));
				});
			}).catch(function (e) {
				box.find(".aws-rel-body").text("تعذر التحميل: " + (e.message || e));
			});
		});
	}

	renderShell();
	renderBody();

	// re-render body when route changes while page is open
	$(wrapper).on("page-change", function () {
		renderBody();
	});
};
