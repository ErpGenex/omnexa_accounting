frappe.pages["invoice-wizard"].on_page_load = function (wrapper) {
	var page = frappe.ui.make_app_page({
		parent: wrapper,
		title: "معالج فواتير المبيعات والمشتريات",
		single_column: true,
	});

	var API = "omnexa_accounting.utils.invoice_wizard.";
	var state = { step: 1, flow: null, flows: [], preview: null };

	page.main.css({ "max-width": "860px", margin: "0 auto", padding: "20px" });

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

	var CATEGORIES = { sales: "دورة المبيعات", purchase: "دورة المشتريات" };
	var STEPS = ["نوع الفاتورة", "المصدر والمعاينة", "التنفيذ"];

	function render() {
		var html = '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:24px">';
		html += '<div style="display:flex;gap:8px;margin-bottom:20px">';
		STEPS.forEach(function (s, i) {
			var n = i + 1;
			var bg = state.step === n ? "#3b82f6" : state.step > n ? "#22c55e" : "#e2e8f0";
			var fg = state.step === n || state.step > n ? "#fff" : "#64748b";
			html += '<div style="flex:1;text-align:center;padding:8px;border-radius:6px;background:' + bg + ";color:" + fg + ';font-size:12px;font-weight:600">' + esc(s) + "</div>";
		});
		html += "</div><div id='iw-body'></div></div>";
		page.main.html(html);
		renderBody();
	}

	function renderBody() {
		var body = $("#iw-body");
		body.empty();
		if (state.step === 1) {
			callAPI("get_flows").then(function (flows) {
				state.flows = flows;
				var byCat = {};
				flows.forEach(function (f) { (byCat[f.category] = byCat[f.category] || []).push(f); });
				var html = "";
				Object.keys(CATEGORIES).forEach(function (cat) {
					if (!byCat[cat]) return;
					html += '<h5 style="margin:14px 0 8px;color:#334155">' + esc(CATEGORIES[cat]) + "</h5><div class='row'>";
					byCat[cat].forEach(function (f) {
						html += '<div class="col-md-4" style="margin-bottom:8px"><button class="btn btn-default btn-sm btn-block" data-flow="' + esc(f.key) + '" style="text-align:right">' + esc(f.label) + "</button></div>";
					});
					html += "</div>";
				});
				body.html(html);
				body.find("button[data-flow]").on("click", function () {
					state.flow = $(this).data("flow");
					state.step = 2;
					render();
				});
			});
		} else if (state.step === 2) {
			renderStep2(body);
		} else {
			renderStep3(body);
		}
	}

	function currentFlow() {
		return state.flows.filter(function (f) { return f.key === state.flow; })[0];
	}

	function renderStep2(body) {
		var f = currentFlow();
		var html = '<h5>' + esc(f.label) + '</h5><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">';
		html += '<div><label>مستند المصدر (' + esc(f.source) + ')</label><div id="iw-source"></div></div>';
		html += '<div><label>تاريخ الترحيل</label><div id="iw-date"></div></div>';
		html += '<div style="grid-column:1/-1;margin-top:8px"><button class="btn btn-primary" id="iw-preview">معاينة</button> <button class="btn btn-default" id="iw-back">رجوع</button></div></div>';
		body.html(html);

		var srcCtrl = frappe.ui.form.make_control({
			df: { fieldtype: "Link", fieldname: "source", label: "المستند", options: f.source, reqd: 1 },
			parent: $("#iw-source"), render_input: true,
		});
		srcCtrl.refresh();
		var dateCtrl = frappe.ui.form.make_control({
			df: { fieldtype: "Date", fieldname: "posting_date", label: "تاريخ الترحيل", default: frappe.datetime.get_today() },
			parent: $("#iw-date"), render_input: true,
		});
		dateCtrl.refresh();

		$("#iw-back").on("click", function () { state.step = 1; state.flow = null; render(); });
		$("#iw-preview").on("click", function () {
			var source = srcCtrl.get_value();
			if (!source) { frappe.msgprint("اختر مستند المصدر."); return; }
			callAPI("preview_flow", { flow: state.flow, source_name: source }).then(function (res) {
				state.preview = res;
				state.source = source;
				state.posting_date = dateCtrl.get_value();
				state.step = 3;
				render();
			}).catch(function () { frappe.msgprint("تعذرت المعاينة — تأكد أن المستند مرحّل."); });
		});
	}

	function renderStep3(body) {
		var p = state.preview || {};
		var html = '<h5>مراجعة قبل الإنشاء</h5>';
		if (p.kind === "check") {
			var r = p.result || {};
			html += '<div class="alert ' + (r.matched ? "alert-success" : "alert-danger") + '">' +
				(r.matched ? "المطابقة الثلاثية سليمة — لا فروقات." : "فروقات مطابقة!") + "</div>";
			if (r.mismatches && r.mismatches.length) {
				html += '<table class="table table-bordered" style="font-size:13px"><thead><tr><th>الصنف</th><th>الكمية بالفاتورة</th><th>كمية الأمر</th><th>كمية الاستلام</th><th>الملاحظة</th></tr></thead><tbody>';
				r.mismatches.forEach(function (m) {
					html += "<tr><td>" + esc(m.item) + "</td><td>" + esc(m.invoice_qty) + "</td><td>" + esc(m.po_qty) + "</td><td>" + esc(m.receipt_qty) + "</td><td>" + esc(m.issue) + "</td></tr>";
				});
				html += "</tbody></table>";
			}
		} else {
			html += '<table class="table table-bordered" style="font-size:13px"><tbody>' +
				"<tr><th>المستند المصدر</th><td>" + esc(p.source_doctype) + ": " + esc(p.source) + "</td></tr>" +
				"<tr><th>الفاتورة الناتجة</th><td>" + esc(p.target_doctype) + (p.is_return ? " (مرتجع)" : "") + "</td></tr>" +
				"<tr><th>الطرف</th><td>" + esc(p.party) + "</td></tr>" +
				"<tr><th>عدد البنود</th><td>" + esc(p.items) + "</td></tr>" +
				"<tr><th>الإجمالي</th><td>" + Number(p.grand_total || 0).toLocaleString() + "</td></tr>" +
				"</tbody></table>";
		}
		if (p.kind === "invoice") {
			html += '<div class="alert alert-warning" style="font-size:12px">سيتم إنشاء مسودة — راجعها ثم رحّلها يدوياً.</div>' +
				'<button class="btn btn-success" id="iw-exec">إنشاء المسودة</button>';
		}
		html += ' <button class="btn btn-default" id="iw-back2">رجوع</button>';
		body.html(html);
		$("#iw-back2").on("click", function () { state.step = 2; render(); });
		var execBtn = $("#iw-exec");
		if (execBtn.length) {
			execBtn.on("click", function () {
				execBtn.prop("disabled", true).text("جارٍ الإنشاء…");
				callAPI("execute_flow", { flow: state.flow, source_name: state.source, posting_date: state.posting_date }).then(function (res) {
					frappe.show_alert({ message: "تم إنشاء " + res.doctype + " — " + res.name, indicator: "green" });
					state.step = 1; state.flow = null; state.preview = null;
					render();
				}).catch(function () {
					execBtn.prop("disabled", false).text("إنشاء المسودة");
				});
			});
		}
	}

	render();
};
