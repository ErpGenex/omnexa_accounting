frappe.pages["project-wizard"].on_page_load = function (wrapper) {
	var page = frappe.ui.make_app_page({
		parent: wrapper,
		title: "معالج إضافة مشروع",
		single_column: true,
	});

	var state = { step: 1, data: {} };

	page.main.css({ "max-width": "860px", margin: "0 auto", padding: "20px" });

	function callAPI(method, args) {
		return new Promise(function (resolve, reject) {
			frappe.call({
				method: method,
				args: args || {},
				callback: function (r) { resolve(r.message); },
				error: function () { reject(new Error("فشل الطلب: " + method)); },
			});
		});
	}

	function esc(s) {
		return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
	}

	var STEPS = ["البيانات الأساسية", "الأبعاد التنظيمية", "المراجعة والاعتماد"];

	function render() {
		var html = '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:24px">';
		html += '<div style="display:flex;gap:8px;margin-bottom:24px">';
		STEPS.forEach(function (s, i) {
			var n = i + 1;
			var active = state.step === n;
			var done = state.step > n;
			var bg = active ? "#3b82f6" : done ? "#22c55e" : "#e2e8f0";
			var fg = active || done ? "#fff" : "#64748b";
			html += '<div style="flex:1;text-align:center;padding:8px;border-radius:6px;background:' + bg + ";color:" + fg + ';font-size:12px;font-weight:600">' + esc(s) + "</div>";
		});
		html += "</div>";

		if (state.step === 1) html += step1();
		else if (state.step === 2) html += step2();
		else html += step3();

		html += '<div style="display:flex;justify-content:space-between;margin-top:24px">';
		html += '<button class="btn btn-default aws-back"' + (state.step === 1 ? " disabled" : "") + ">→ السابق</button>";
		html += '<div>';
		if (state.step < 3) {
			html += '<button class="btn btn-primary aws-next">التالي ←</button>';
		} else {
			html += '<button class="btn btn-success aws-create">إنشاء المشروع</button>';
		}
		html += "</div></div></div>";

		page.main.html(html);
		bind();
	}

	function field(label, id, type, value, attrs) {
		attrs = attrs || "";
		if (type === "select") {
			return '<div style="margin-bottom:14px"><label style="font-size:12px;color:#64748b">' + esc(label) + '</label><select id="' + id + '" class="form-control" ' + attrs + ">" + value + "</select></div>";
		}
		return '<div style="margin-bottom:14px"><label style="font-size:12px;color:#64748b">' + esc(label) + '</label><input id="' + id + '" type="' + (type || "text") + '" class="form-control" value="' + esc(value || "") + '" ' + attrs + "></div>";
	}

	function step1() {
		var d = state.data;
		var html = '<h5>البيانات الأساسية</h5><div style="display:grid;grid-template-columns:1fr 1fr;gap:0 20px">';
		html += field("اسم المشروع *", "f_name", "text", d.project_name, 'required');
		html += field("كود المشروع *", "f_code", "text", d.project_code, 'required placeholder="يُنشأ تلقائياً إن تُرك فارغاً"');
		html += field("الشركة *", "f_company", "text", d.company, 'required list="company-list"');
		html += field("النوع", "f_type", "select",
			'<option value="">—</option>' +
			["Customer", "Construction", "Internal", "Maintenance", "Research", "Grant", "Other"].map(function (t) {
				return '<option value="' + t + '"' + (d.project_type === t ? " selected" : "") + ">" + t + "</option>";
			}).join(""));
		html += field("تاريخ البداية", "f_start", "date", d.start_date);
		html += field("تاريخ النهاية", "f_end", "date", d.end_date);
		html += field("الأولوية", "f_priority", "select",
			'<option value="">—</option>' + ["Low", "Medium", "High", "Critical"].map(function (p) {
				return '<option value="' + p + '"' + (d.priority === p ? " selected" : "") + ">" + p + "</option>";
			}).join(""));
		html += field("الحالة", "f_status", "select",
			["Draft", "Active", "On Hold", "Completed", "Cancelled"].map(function (s) {
				return '<option value="' + s + '"' + ((d.status || "Active") === s ? " selected" : "") + ">" + s + "</option>";
			}).join(""));
		html += "</div>";
		return html;
	}

	function step2() {
		var d = state.data;
		var html = '<h5>الأبعاد التنظيمية</h5><div style="display:grid;grid-template-columns:1fr 1fr;gap:0 20px">';
		html += field("الفرع", "f_branch", "text", d.branch, 'list="branch-list"');
		html += field("النشاط", "f_activity", "text", d.activity, 'list="activity-list"');
		html += field("العميل / الجهة المالكة", "f_customer", "text", d.customer, 'list="customer-list"');
		html += field("مدير المشروع", "f_pm", "text", d.project_manager, 'list="user-list"');
		html += field("مركز التكلفة", "f_cc", "text", d.cost_center, 'list="cc-list"');
		html += field("الحساب الافتراضي للمصروفات", "f_exp", "text", d.default_expense_account, 'list="gl-list"');
		html += field("الحساب الافتراضي للإيرادات", "f_inc", "text", d.default_income_account, 'list="gl-list"');
		html += "</div><p style='font-size:12px;color:#94a3b8'>الحقول الاختيارية — تُملأ لاحقاً من شاشة المشروع إن رغبت.</p>";
		return html;
	}

	function step3() {
		var d = state.data;
		var rows = [
			["اسم المشروع", d.project_name], ["كود المشروع", d.project_code || "(تلقائي)"],
			["الشركة", d.company], ["النوع", d.project_type],
			["البداية", d.start_date], ["النهاية", d.end_date],
			["الأولوية", d.priority], ["الحالة", d.status || "Active"],
			["الفرع", d.branch], ["النشاط", d.activity], ["العميل", d.customer],
			["مدير المشروع", d.project_manager], ["مركز التكلفة", d.cost_center],
		];
		var html = "<h5>مراجعة واعتماد</h5><table class='table table-bordered' style='background:#fff'>";
		rows.forEach(function (r) {
			html += "<tr><td style='width:35%;color:#64748b'>" + esc(r[0]) + "</td><td><b>" + esc(r[1] || "—") + "</b></td></tr>";
		});
		return html + "</table><p style='font-size:12px;color:#94a3b8'>بعد الإنشاء يمكنك فتح لوحة المشروع لمتابعة كل ما يخصه.</p>";
	}

	function collect() {
		return {
			project_name: $("#f_name").val().trim(),
			project_code: $("#f_code").val().trim(),
			company: $("#f_company").val().trim(),
			project_type: $("#f_type").val(),
			start_date: $("#f_start").val(),
			end_date: $("#f_end").val(),
			priority: $("#f_priority").val(),
			status: $("#f_status").val(),
			branch: $("#f_branch").val().trim(),
			activity: $("#f_activity").val().trim(),
			customer: $("#f_customer").val().trim(),
			project_manager: $("#f_pm").val().trim(),
			cost_center: $("#f_cc").val().trim(),
			default_expense_account: $("#f_exp").val().trim(),
			default_income_account: $("#f_inc").val().trim(),
		};
	}

	function bind() {
		page.main.find(".aws-next").on("click", function () {
			if (state.step === 1) {
				var d = collect();
				if (!d.project_name || !d.company) {
					frappe.msgprint("اسم المشروع والشركة حقول إلزامية");
					return;
				}
				state.data = d;
				state.step = 2;
			} else {
				state.data = Object.assign(state.data, collect());
				state.step = 3;
			}
			render();
		});
		page.main.find(".aws-back").on("click", function () {
			if (state.step > 1) { state.step--; render(); }
		});
		page.main.find(".aws-create").on("click", function () {
			var d = state.data;
			var doc = {
				doctype: "Project",
				project_name: d.project_name,
				company: d.company,
				status: d.status || "Active",
			};
			doc.project_code = d.project_code || ("PRJ-" + frappe.utils.get_random(6).toUpperCase());
			["project_type", "start_date", "end_date", "priority", "branch", "activity",
			 "customer", "project_manager", "cost_center", "default_expense_account",
			 "default_income_account"].forEach(function (k) {
				if (d[k]) doc[k] = d[k];
			});
			frappe.call({
				method: "frappe.client.insert",
				args: { doc: JSON.stringify(doc) },
				callback: function (r) {
					var name = r.message && r.message.name;
					frappe.show_alert({ message: "تم إنشاء المشروع: " + name, indicator: "green" });
					frappe.set_route("project-dashboard", name);
				},
				error: function (r) {
					frappe.msgprint((r && r.message) || "فشل إنشاء المشروع");
				},
			});
		});
	}

	// populate link datalists
	["Company", "Branch", "Activity", "Customer", "User", "Cost Center", "GL Account"].forEach(function (dt) {
		callAPI("frappe.client.get_list", {
			doctype: dt,
			fields: JSON.stringify(["name"]),
			limit_page_length: 500,
			order_by: "name asc",
		}).then(function (rows) {
			var dl = document.createElement("datalist");
			dl.id = dt.toLowerCase().replace(/ /g, "-") + "-list";
			(rows || []).forEach(function (r) {
				var o = document.createElement("option");
				o.value = r.name;
				dl.appendChild(o);
			});
			document.body.appendChild(dl);
		}).catch(function () {});
	});

	render();
};
