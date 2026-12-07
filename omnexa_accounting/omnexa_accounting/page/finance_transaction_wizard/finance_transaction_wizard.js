frappe.pages["finance-transaction-wizard"].on_page_load = function (wrapper) {
	var page = frappe.ui.make_app_page({
		parent: wrapper,
		title: "معالج المعاملات المالية",
		single_column: true,
	});

	var API = "omnexa_accounting.utils.finance_wizard.";
	var state = { step: 1, company: null, operation: null, schema: null, controls: {} };

	page.main.css({ "max-width": "900px", margin: "0 auto", padding: "20px" });

	function callAPI(method, args) {
		return new Promise(function (resolve, reject) {
			frappe.call({
				method: API + method,
				args: args || {},
				callback: function (r) { resolve(r.message); },
				error: function (e) { reject(e); },
			});
		});
	}

	function esc(s) {
		return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
	}

	var CATEGORIES = {
		treasury: "الخزينة والتحويلات",
		money: "التحصيل والصرف",
		financing: "القروض والتمويل",
		adjustments: "التسويات والإقفالات",
		custody: "العهدة",
	};

	var STEPS = ["نوع العملية", "البيانات", "المراجعة والتنفيذ"];

	function render() {
		var html = '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:24px">';
		html += '<div style="display:flex;gap:8px;margin-bottom:20px">';
		STEPS.forEach(function (s, i) {
			var n = i + 1;
			var bg = state.step === n ? "#3b82f6" : state.step > n ? "#22c55e" : "#e2e8f0";
			var fg = state.step === n || state.step > n ? "#fff" : "#64748b";
			html += '<div style="flex:1;text-align:center;padding:8px;border-radius:6px;background:' + bg + ";color:" + fg + ';font-size:12px;font-weight:600">' + esc(s) + "</div>";
		});
		html += "</div>";

		html += '<div class="row" style="margin-bottom:16px"><div class="col-md-4"><label>الشركة</label><div id="ftw-company"></div></div>';
		html += '<div class="col-md-8" style="font-size:12px;color:#64748b;padding-top:22px">كل عملية تُنشئ مستنداً حقيقياً (سند دفع أو قيد يومية) وتخضع لصلاحيات الترحيل.</div></div>';
		html += '<div id="ftw-body"></div></div>';
		page.main.html(html);

		makeCompanyControl();
		renderBody();
	}

	function makeCompanyControl() {
		var ctrl = frappe.ui.form.make_control({
			df: { fieldtype: "Link", fieldname: "company", label: "الشركة", options: "Company", reqd: 1, default: state.company || (window.omnexa_core && omnexa_core.view_scope ? omnexa_core.view_scope.get().company : "") || frappe.defaults.get_default("company") },
			parent: $("#ftw-company"),
			render_input: true,
		});
		ctrl.refresh();
		ctrl.$input.on("change", function () {
			state.company = ctrl.get_value();
			if (state.step === 2 && state.operation) loadSchema();
		});
		state.controls.company = ctrl;
	}

	function renderBody() {
		var body = $("#ftw-body");
		body.empty();
		if (state.step === 1) return renderStep1(body);
		if (state.step === 2) return renderStep2(body);
		return renderStep3(body);
	}

	function renderStep1(body) {
		if (!state.company) {
			body.html('<div class="alert alert-warning">اختر الشركة أولاً.</div>');
			return;
		}
		callAPI("get_operations").then(function (ops) {
			var byCat = {};
			ops.forEach(function (op) { (byCat[op.category] = byCat[op.category] || []).push(op); });
			var html = "";
			Object.keys(CATEGORIES).forEach(function (cat) {
				if (!byCat[cat]) return;
				html += '<h5 style="margin:14px 0 8px;color:#334155">' + esc(CATEGORIES[cat]) + "</h5><div class='row'>";
				byCat[cat].forEach(function (op) {
					html += '<div class="col-md-4" style="margin-bottom:8px"><button class="btn btn-default btn-sm btn-block" data-op="' + esc(op.key) + '" style="text-align:right">' + esc(op.label) + "</button></div>";
				});
				html += "</div>";
			});
			body.html(html || '<div class="text-muted">لا توجد عمليات.</div>');
			body.find("button[data-op]").on("click", function () {
				state.operation = $(this).data("op");
				state.step = 2;
				loadSchema();
			});
		});
	}

	function loadSchema() {
		var body = $("#ftw-body");
		body.html('<div class="text-muted">جارٍ تحميل الحقول…</div>');
		callAPI("get_operation_schema", { operation: state.operation, company: state.company }).then(function (schema) {
			state.schema = schema;
			state.controls = {};
			render();
		});
	}

	function renderStep2(body) {
		if (!state.company) { state.step = 1; return render(); }
		var html = '<h5>' + esc(state.schema.label) + '</h5><div class="form-group" style="display:grid;grid-template-columns:1fr 1fr;gap:12px">';
		html += '<div id="ftw-fields"></div>';
		html += '<div style="margin-top:12px"><button class="btn btn-primary" id="ftw-preview">معاينة</button> <button class="btn btn-default" id="ftw-back1">رجوع</button></div></div>';
		body.html(html);

		var wrap = $("#ftw-fields");
		state.schema.fields.forEach(function (f) {
			var df = {
				fieldtype: f.type === "currency" ? "Currency" : f.type === "date" ? "Date" : f.type === "data" ? "Data" : f.type === "select" ? "Select" : "Link",
				fieldname: f.key,
				label: f.label,
				options: f.doctype || f.options || "",
				reqd: f.reqd ? 1 : 0,
			};
			if (f.value) df.default = f.value;
			if (df.fieldtype === "Link" && f.doctype === "GL Account") {
				df.get_query = function () {
					return { filters: { company: state.company, is_group: 0 } };
				};
			}
			if (df.fieldtype === "Link" && f.doctype === "Branch") {
				df.get_query = function () {
					return { filters: { company: state.company } };
				};
			}
			var ctrl = frappe.ui.form.make_control({ df: df, parent: wrap, render_input: true });
			ctrl.refresh();
			state.controls[f.key] = ctrl;
		});

		$("#ftw-back1").on("click", function () { state.step = 1; state.operation = null; render(); });
		$("#ftw-preview").on("click", function () { collectValues(function (values) { doPreview(values); }); });
	}

	function collectValues(cb) {
		var values = {};
		Object.keys(state.controls).forEach(function (k) {
			var v = state.controls[k].get_value();
			if (v !== undefined && v !== null && v !== "") values[k] = v;
		});
		cb(values);
	}

	function payload(values) {
		return { operation: state.operation, company: state.company, values: values };
	}

	function doPreview(values) {
		callAPI("preview_operation", payload(values)).then(function (res) {
			state.preview = res;
			state.values = values;
			state.step = 3;
			render();
		}).catch(function () { frappe.msgprint("تعذر إنشاء المعاينة — راجع الحقول المطلوبة."); });
	}

	function renderStep3(body) {
		var html = '<h5>مراجعة قبل التنفيذ</h5>';
		var p = state.preview || {};
		if (p.kind === "journal_entry" && p.lines) {
			html += '<table class="table table-bordered" style="font-size:13px"><thead><tr><th>الحساب</th><th>مدين</th><th>دائن</th></tr></thead><tbody>';
			p.lines.forEach(function (l) {
				html += "<tr><td>" + esc(l.account) + "</td><td>" + flt(l.debit) + "</td><td>" + flt(l.credit) + "</td></tr>";
			});
			html += "</tbody></table>";
		} else {
			html += '<div class="alert alert-info">' + esc(p.summary || "") + "</div>";
		}
		html += '<button class="btn btn-success" id="ftw-exec">تنفيذ وترحيل</button> <button class="btn btn-default" id="ftw-back2">رجوع</button>';
		body.html(html);
		$("#ftw-back2").on("click", function () { state.step = 2; render(); });
		$("#ftw-exec").on("click", function () {
			var btn = $(this).prop("disabled", true).text("جارٍ التنفيذ…");
			callAPI("execute_operation", payload(state.values)).then(function (res) {
				frappe.show_alert({ message: "تم إنشاء " + (res.name || res.journal_entry), indicator: "green" });
				state.step = 1; state.operation = null; state.preview = null;
				render();
			}).catch(function () {
				btn.prop("disabled", false).text("تنفيذ وترحيل");
			});
		});
	}

	function flt(v) { return v ? Number(v).toLocaleString() : ""; }

	render();
};
