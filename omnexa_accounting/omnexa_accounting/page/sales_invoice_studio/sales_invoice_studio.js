/* Sales Invoice Studio — reference-layout page bound to real Sales Invoice DocType */
frappe.pages["sales-invoice-studio"].on_page_load = function (wrapper) {
	var page = frappe.ui.make_app_page({
		parent: wrapper,
		title: __("Sales Invoice Studio"),
		single_column: true,
	});
	// hide default desk page-head/breadcrumb — the studio renders its own header
	$(wrapper).find(".page-head, .breadcrumb, .page-title").hide();
	$(page.main).closest(".layout-main-section, .page-container").find(".page-head").hide();
	var $page = $(page.body);
	var state = { doc: null, controls: {}, itemControls: [], activeTab: "details", dirty: false };

	var TABS = [
		["details", "تفاصيل الفاتورة", "fa-file-text-o"],
		["financial", "المالية", "fa-money"],
		["shipping", "الشحن والتسليم", "fa-truck"],
		["notes", "الملاحظات والمرفقات", "fa-sticky-note-o"],
		["review", "المراجعة والاعتماد", "fa-check-circle-o"],
	];

	var esc = frappe.utils.escape_html;
	var fmt = function (v) {
		if (v === null || v === undefined || v === "") return "—";
		return esc(String(v));
	};
	var money = function (v) {
		if (v === null || v === undefined || v === "") return "—";
		return esc(frappe.format(v, { fieldtype: "Currency" }));
	};

	function toast(msg, isErr) {
		var t = document.getElementById("sis-toast");
		if (!t) {
			t = document.createElement("div");
			t.id = "sis-toast"; t.className = "sis-toast";
			document.body.appendChild(t);
		}
		t.textContent = msg;
		t.className = "sis-toast" + (isErr ? " err" : "");
		t.style.display = "block";
		clearTimeout(t._h);
		t._h = setTimeout(function () { t.style.display = "none"; }, 3500);
	}

	function setBusy(b) {
		$page.find(".sis-btn").prop("disabled", b);
	}

	// ---------- doc lifecycle ----------
	function loadDoc(name, isNew) {
		setBusy(true);
		var p = isNew
			? Promise.resolve(frappe.model.get_new_doc("Sales Invoice"))
			: frappe.model.with_doc("Sales Invoice", name);
		p.then(function (doc) {
			state.doc = doc;
			state.dirty = false;
			renderAll();
			setBusy(false);
		}).catch(function (e) {
			toast(__("Failed to load document") + ": " + (e.message || e), true);
			setBusy(false);
		});
	}

	function saveDoc(submit) {
		var doc = state.doc;
		if (!doc) return;
		setBusy(true);
		var p = doc.docstatus === 0 || !doc.name
			? frappe.client.insert(doc)
			: frappe.client.save(doc);
		p.then(function (saved) {
			if (submit) {
				return frappe.client.submit("Sales Invoice", saved.message.name || saved.message);
			}
			return saved;
		}).then(function (res) {
			var name = res.message && res.message.name ? res.message.name : (res.message || res.name);
			toast(__("Saved"));
			loadDoc(name, false);
		}).catch(function (e) {
			setBusy(false);
			var msg = (e.messages && e.messages[0]) ? JSON.parse(e.messages[0]).message : (e.message || e);
			toast(msg, true);
		});
	}

	// ---------- controls ----------
	function dfFor(fieldname) {
		return frappe.meta.get_docfield("Sales Invoice", fieldname);
	}

	function makeControl(parent, fieldname, opts) {
		opts = opts || {};
		var df = dfFor(fieldname);
		if (!df) { parent.append('<div class="sis-field"><span class="lbl">' + esc(fieldname) + "</span><div>—</div></div>"); return null; }
		var wrap = $('<div class="sis-field"></div>');
		var label = df.label || fieldname;
		var reqd = df.reqd ? ' <span class="req">*</span>' : "";
		wrap.append('<span class="lbl">' + esc(label) + reqd + "</span>");
		var holder = $('<div class="control"></div>');
		wrap.append(holder);
		parent.append(wrap);
		var ro = opts.editable ? false : (opts.read_only || docRO(df));
		var cdf = $.extend({}, df, { hidden: 0, read_only: ro, label: "" });
		var ctrl = frappe.ui.form.make_control({
			df: cdf,
			parent: holder,
			render_input: true,
			only_input: true,
		});
		ctrl.frm = { doc: state.doc || {}, doctype: "Sales Invoice" };
		ctrl.df.label = label;
		if (opts.onchange) {
			ctrl.$input && ctrl.$input.on("change blur", function () { opts.onchange(ctrl.get_value()); });
		}
		return { wrap: wrap, ctrl: ctrl };
	}

	function docRO(df) {
		var d = state.doc;
		if (!d) return false;
		if (d.docstatus === 1 || d.docstatus === 2) return true;
		return !!df.read_only;
	}

	function getCtrlVal(fieldname) {
		var c = state.controls[fieldname];
		return c && c.ctrl ? c.ctrl.get_value() : null;
	}

	// ---------- render ----------
	function renderAll() {
		$page.empty();
		renderToolbar();
		renderHead();
		renderTabs();
		renderBody();
		renderBottom();
		renderStatusBar();
	}

	function renderToolbar() {
		var d = state.doc || {};
		var canSubmit = d.docstatus === 0 && d.name;
		var $t = $('<div class="sis-toolbar"></div>');
		$t.append('<button class="sis-btn sis-btn-primary" data-act="save"><i class="fa fa-save"></i> ' + esc(__("Save")) + "</button>");
		$t.append('<button class="sis-btn" data-act="preview"><i class="fa fa-eye"></i> ' + esc(__("Preview")) + "</button>");
		$t.append('<button class="sis-btn" data-act="print"><i class="fa fa-print"></i> ' + esc(__("Print")) + "</button>");
		$t.append('<button class="sis-btn" data-act="send"><i class="fa fa-envelope-o"></i> ' + esc(__("Send")) + "</button>");
		$t.append('<span class="spacer"></span>');
		$t.append('<div class="sis-field" style="margin:0;min-width:200px" id="sis-actions"></div>');
		$page.append($t);

		var acts = $('<select class="sis-btn" style="height:44px" id="sis-actions-sel"><option value="">' + esc(__("Actions")) + "</option></select>");
		if (canSubmit) acts.append('<option value="submit">' + esc(__("Submit")) + "</option>");
		if (d.docstatus === 1) acts.append('<option value="cancel">' + esc(__("Cancel")) + "</option>");
		acts.append('<option value="reload">' + esc(__("Reload")) + "</option>");
		acts.append('<option value="openform">' + esc(__("Open Standard Form")) + "</option>");
		if (d.name) acts.append('<option value="delete">' + esc(__("Delete")) + "</option>");
		$page.find("#sis-actions").replaceWith($('<span></span>').append(acts));

		$t.on("click", "button", function () {
			var act = $(this).data("act");
			if (act === "save") saveDoc(false);
			if (act === "preview") previewDoc();
			if (act === "print") printDoc();
			if (act === "send") sendDoc();
		});
		acts.on("change", function () {
			var v = $(this).val(); $(this).val("");
			if (!v) return;
			if (v === "submit") saveDoc(true);
			if (v === "cancel") frappe.call({
				method: "frappe.client.cancel",
				args: { doctype: "Sales Invoice", name: state.doc.name },
			}).then(function () { toast(__("Cancelled")); loadDoc(state.doc.name, false); })
				.catch(function (e) { toast(e.message || e, true); });
			if (v === "reload") loadDoc(state.doc.name, false);
			if (v === "openform") window.location.href = "/app/sales-invoice/" + encodeURIComponent(state.doc.name);
			if (v === "delete") frappe.confirm(__("Delete this draft?"), function () {
				frappe.call({ method: "frappe.client.delete", args: { doctype: "Sales Invoice", name: state.doc.name } })
					.then(function () { window.location.href = "/app/sales-invoice-studio"; })
					.catch(function (e) { toast(e.message || e, true); });
			});
		});
	}

	function renderHead() {
		var d = state.doc || {};
		var $h = $('<div class="sis-head"></div>');
		$h.append('<div class="sis-crumb">' + esc(__("Selling")) + " &gt; " + esc(__("Sales Invoice")) + "</div>");
		var title = d.name || __("New Sales Invoice");
		$h.append('<div class="sis-title"><i class="fa fa-file-text-o"></i> ' + esc(__("فاتورة مبيعات")) + ' <small style="font-size:14px;color:#596575;font-weight:400">' + esc(title) + "</small></div>");
		$page.append($h);
	}

	function renderTabs() {
		var $tabs = $('<div class="sis-tabs"></div>');
		TABS.forEach(function (t) {
			var $tab = $('<div class="sis-tab' + (state.activeTab === t[0] ? " active" : "") + '" data-tab="' + t[0] + '"><i class="fa ' + t[2] + '"></i> ' + esc(t[1]) + "</div>");
			$tabs.append($tab);
		});
		$tabs.on("click", ".sis-tab", function () {
			state.activeTab = $(this).data("tab");
			$tabs.find(".sis-tab").removeClass("active");
			$(this).addClass("active");
			renderBodyOnly();
		});
		$page.append($tabs);
	}

	function renderBodyOnly() {
		$page.find(".sis-body").remove();
		renderBody();
	}

	function bindCtrl(fieldname, parent, opts) {
		var c = makeControl(parent, fieldname, opts);
		if (c) {
			state.controls[fieldname] = c;
			if (state.doc && state.doc[fieldname] !== undefined) {
				try { c.ctrl.set_value(state.doc[fieldname]); } catch (e) {}
			}
		}
		return c;
	}

	function onFieldChange(fieldname) {
		return function (val) {
			if (!state.doc) return;
			state.dirty = true;
			try { frappe.model.set_value(state.doc.doctype, state.doc.name, fieldname, val); } catch (e) {}
			state.doc[fieldname] = val;
		};
	}

	function renderBody() {
		var $b = $('<div class="sis-body"></div>');
		$page.append($b);

		if (state.activeTab === "details") {
			var $cols = $('<div class="sis-cols"></div>');
			// col1 (right in RTL): invoice no, date, customer, currency
			var $g1 = $('<div class="sis-group"><h4>' + esc(__("Invoice")) + "</h4></div>");
			bindCtrl("posting_date", $g1, { onchange: onFieldChange("posting_date") });
			bindCtrl("due_date", $g1, { onchange: onFieldChange("due_date") });
			bindCtrl("customer", $g1, { onchange: onFieldChange("customer") });
			bindCtrl("currency", $g1, { onchange: onFieldChange("currency") });
			// col2: branch, activity, project, warehouse
			var $g2 = $('<div class="sis-group"><h4>' + esc(__("Party & Context")) + "</h4></div>");
			bindCtrl("branch", $g2, { editable: true, onchange: onFieldChange("branch") });
			bindCtrl("activity", $g2, { editable: true, onchange: onFieldChange("activity") });
			bindCtrl("project", $g2, { editable: true, onchange: onFieldChange("project") });
			bindCtrl("set_warehouse", $g2, { onchange: onFieldChange("set_warehouse") });
			// col3: payment method, terms, notes
			var $g3 = $('<div class="sis-group"><h4>' + esc(__("Payment & Notes")) + "</h4></div>");
			bindCtrl("payment_mode", $g3, { onchange: onFieldChange("payment_mode") });
			bindCtrl("payment_terms_text", $g3, { onchange: onFieldChange("payment_terms_text") });
			bindCtrl("general_notes", $g3, { onchange: onFieldChange("general_notes") });
			$cols.append($g1, $g2, $g3);
			$b.append($cols);
			renderItemsGrid($b);
		}

		if (state.activeTab === "financial") {
			$b.append(renderExtraSection("payment_schedule", __("Payment Schedule")));
			$b.append(renderExtraSection("tax_shipping_section", __("Tax & Shipping")));
		}
		if (state.activeTab === "shipping") {
			$b.append(renderExtraSection("pos_section", __("Shipping & POS")));
		}
		if (state.activeTab === "notes") {
			$b.append(renderNotesPanel());
		}
		if (state.activeTab === "review") {
			$b.append(renderReviewPanel());
		}
	}

	function renderExtraSection(sectionField, title) {
		// render all real fields under the named section as a simple group
		var fields = frappe.meta.get_docfield("Sales Invoice", sectionField);
		var $wrap = $('<div class="sis-group" style="margin-bottom:14px"><h4>' + esc(title) + "</h4></div>");
		// fields after this section until next section/tab — use curated lists
		var map = {
			payment_schedule: ["payment_schedule"],
			tax_shipping_section: ["tax_category", "tax_rate", "tax_amount_manual", "shipping_cost", "tax_breakdown_summary"],
			pos_section: ["shipment_record", "shipment_carrier", "posting_stock_entry", "set_warehouse", "update_stock"],
		};
		(map[sectionField] || []).forEach(function (fn) {
			bindCtrl(fn, $wrap, { onchange: onFieldChange(fn) });
		});
		return $wrap;
	}

	function renderNotesPanel() {
		var $w = $('<div class="sis-bottom" style="grid-template-columns:1fr"><div class="sis-notes"><h4>' + esc(__("Notes & Attachments")) + '</h4><textarea id="sis-notes-ta" placeholder="' + esc(__("Notes...")) + '">' + esc((state.doc && state.doc.general_notes) || "") + "</textarea></div></div>");
		$w.find("textarea").on("change blur", function () {
			state.doc.general_notes = $(this).val();
		});
		return $w;
	}

	function renderReviewPanel() {
		var d = state.doc || {};
		var $w = $('<div class="sis-group"><h4>' + esc(__("Review & Approval")) + "</h4>"
			+ '<div class="sis-field"><span class="lbl">' + esc(__("Document")) + "</span><div>" + esc(d.name || "—") + "</div></div>"
			+ '<div class="sis-field"><span class="lbl">' + esc(__("Status")) + "</span><div>" + esc(d.docstatus === 1 ? __("Submitted") : d.docstatus === 2 ? __("Cancelled") : __("Draft")) + "</div></div>"
			+ '<div class="sis-field"><span class="lbl">' + esc(__("Workflow State")) + "</span><div>" + fmt(d.workflow_state) + "</div></div>"
			+ '<div class="sis-field"><span class="lbl">' + esc(__("Outstanding")) + "</span><div>" + money(d.outstanding_amount) + "</div></div></div>");
		return $w;
	}

	// ---------- items grid ----------
	function renderItemsGrid($b) {
		var d = state.doc || {};
		var items = d.items || [];
		var $wrap = $('<div class="sis-grid-wrap"><table class="sis-grid"><thead><tr>'
			+ "<th style='width:40px'>#</th><th>" + esc(__("Item")) + "</th><th>" + esc(__("Description")) + "</th>"
			+ "<th>" + esc(__("Qty")) + "</th><th>" + esc(__("Unit Price")) + "</th><th>" + esc(__("Amount")) + "</th>"
			+ "<th style='width:60px'>" + esc(__("Delete")) + "</th></tr></thead><tbody></tbody></table>"
			+ '<div class="sis-grid-add"><button type="button"><i class="fa fa-plus"></i> ' + esc(__("Add Item")) + "</button></div></div>");
		$b.append($wrap);
		var $tb = $wrap.find("tbody");
		state.itemControls = [];

		items.forEach(function (row, i) {
			$tb.append(buildItemRow(row, i));
		});

		$wrap.find(".sis-grid-add button").on("click", function () {
			if (!state.doc) return;
			var row = frappe.model.add_child(state.doc, "items");
			$tb.append(buildItemRow(row, items.length));
		});
	}

	function buildItemRow(row, idx) {
		var readOnly = state.doc && state.doc.docstatus !== 0;
		var $tr = $('<tr data-idx="' + idx + '"><td class="num">' + (idx + 1) + "</td>"
			+ '<td class="cell-item"></td><td class="cell-desc ro"></td>'
			+ '<td class="cell-qty"></td><td class="cell-rate"></td><td class="cell-amt ro num"></td>'
			+ '<td class="del"><i class="fa fa-trash"></i></td></tr>');

		// item Link control
		var itemDf = frappe.meta.get_docfield("Sales Invoice Item", "item");
		var qtyDf = frappe.meta.get_docfield("Sales Invoice Item", "qty");
		var rateDf = frappe.meta.get_docfield("Sales Invoice Item", "rate");
		var $itemHolder = $tr.find(".cell-item");
		var $qtyHolder = $tr.find(".cell-qty");
		var $rateHolder = $tr.find(".cell-rate");

		function mkCtrl(df, holder, val, onch) {
			var c = frappe.ui.form.make_control({
				df: $.extend({}, df, { hidden: 0, read_only: readOnly, label: "" }),
				parent: holder, render_input: true, only_input: true,
			});
			c.frm = { doc: state.doc || {}, doctype: "Sales Invoice", child_doctype: "Sales Invoice Item" };
			try { c.set_value(val); } catch (e) {}
			if (onch && c.$input) c.$input.on("change blur", function () { onch(c.get_value()); });
			return c;
		}

		function refreshDesc() {
			if (!row.item) { $tr.find(".cell-desc").text(""); return; }
			frappe.db.get_value("Item", row.item, "item_name").then(function (r) {
				if (r && r.message) $tr.find(".cell-desc").text(r.message.item_name || "");
			});
		}
		var itemCtrl = mkCtrl(itemDf, $itemHolder, row.item || row.item_code, function (v) {
			row.item = v; state.dirty = true; refreshDesc(); scheduleSave();
		});
		refreshDesc();
		var qtyCtrl = mkCtrl(qtyDf, $qtyHolder, row.qty, function (v) {
			row.qty = v; state.dirty = true; scheduleSave();
		});
		var rateCtrl = mkCtrl(rateDf, $rateHolder, row.rate, function (v) {
			row.rate = v; state.dirty = true; scheduleSave();
		});
		state.itemControls.push({ row: row, item: itemCtrl, qty: qtyCtrl, rate: rateCtrl });

		$tr.find(".cell-desc").text(row.item_name || row.item_code || "");
		$tr.find(".cell-amt").text(frappe.format(row.amount || 0, { fieldtype: "Currency" }));

		$tr.find(".del").on("click", function () {
			if (readOnly) return;
			frappe.confirm(__("Remove this item?"), function () {
				var arr = state.doc.items || [];
				var i = arr.indexOf(row);
				if (i > -1) arr.splice(i, 1);
				$tr.remove();
				scheduleSave();
			});
		});
		return $tr;
	}

	var _saveT = null;
	function scheduleSave() {
		clearTimeout(_saveT);
		_saveT = setTimeout(function () { saveDoc(false); }, 1200);
	}

	// ---------- bottom panels ----------
	function renderBottom() {
		var d = state.doc || {};
		var disc = (d.items_subtotal || 0) - (d.net_total || 0);
		var $bot = $('<div class="sis-bottom"></div>');
		var $tot = $('<div class="sis-totals"></div>');
		$tot.append('<div class="t-row"><span>' + esc(__("Discount Total")) + '</span><span class="v">' + money(disc) + "</span></div>");
		$tot.append('<div class="t-row"><span>' + esc(__("Subtotal Before Tax")) + '</span><span class="v">' + money(d.net_total) + "</span></div>");
		$tot.append('<div class="t-row"><span>' + esc(__("Tax Amount")) + '</span><span class="v">' + money(d.tax_total) + "</span></div>");
		$tot.append('<div class="t-row t-grand"><span class="lbl">' + esc(__("Grand Total")) + '</span><span class="v">' + money(d.grand_total) + "</span></div>");
		$bot.append($tot);
		var $notes = $('<div class="sis-notes"><h4>' + esc(__("Notes & Details")) + '</h4><textarea readonly>' + esc(d.general_notes || "") + "</textarea></div>");
		$bot.append($notes);
		$page.find(".sis-body").append($bot);
	}

	function renderStatusBar() {
		var d = state.doc || {};
		var dirty = state.dirty;
		var $s = $('<div class="sis-statusbar"><div class="sis-status-right">'
			+ '<span>' + esc(__("Branch")) + ': <b>' + fmt(d.branch) + "</b></span>"
			+ '<span>' + esc(__("Activity")) + ': <b>' + fmt(d.activity) + "</b></span>"
			+ '<span>' + esc(__("Currency")) + ': <b>' + fmt(d.currency) + "</b></span></div>"
			+ '<div class="sis-status-left"><span class="sis-dot"></span><span>' + esc(dirty ? __("Modified") : __("Saved")) + "</span></div></div>");
		$page.append($s);
	}

	// ---------- print / send / preview ----------
	function previewDoc() {
		var d = state.doc || {};
		if (!d.name) { toast(__("Save first"), true); return; }
		window.open("/printview?doctype=" + encodeURIComponent("Sales Invoice") + "&name=" + encodeURIComponent(d.name) + "&format=Standard&_lang=ar", "_blank");
	}
	function printDoc() {
		var d = state.doc || {};
		if (!d.name) { toast(__("Save first"), true); return; }
		frappe.call({
			method: "frappe.utils.print_format.download_pdf",
			args: { doctype: "Sales Invoice", name: d.name, format: "Standard", no_letterhead: 0, _lang: "ar" },
		}).then(function (r) {
			if (r.message && r.message.length) {
				var bytes = new Uint8Array(r.message);
				var blob = new Blob([bytes], { type: "application/pdf" });
				var a = document.createElement("a");
				a.href = URL.createObjectURL(blob); a.download = d.name + ".pdf"; a.click();
			}
		}).catch(function () { previewDoc(); });
	}
	function sendDoc() {
		var d = state.doc || {};
		if (!d.name) { toast(__("Save first"), true); return; }
		frappe.call({
			method: "frappe.core.doctype.communication.email.make",
			args: { doctype: "Sales Invoice", name: d.name },
		}).then(function (r) {
			if (r.message && r.message.name) {
				frappe.set_route("Form", "Communication", r.message.name);
			}
		}).catch(function (e) { toast(e.message || e, true); });
	}

	// ---------- boot ----------
	frappe.model.with_doctype("Sales Invoice", function () {
		var params = new URLSearchParams(window.location.search);
		var name = params.get("name");
		var isNew = params.get("new") === "1" || !name;
		loadDoc(name || null, isNew);
	});
};
