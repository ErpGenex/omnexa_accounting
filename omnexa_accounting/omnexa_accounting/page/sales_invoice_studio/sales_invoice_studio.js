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
		var t = frappe.format(v, { fieldtype: "Currency" });
		return esc(frappe.utils.strip_html ? frappe.utils.strip_html(t) : String(t).replace(/<[^>]*>/g, ""));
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
		if (ctrl.$input) ctrl.$input.attr("placeholder", label + (df.reqd ? " *" : ""));
		if (ctrl.awesomplete && ctrl.awesomplete.input) ctrl.awesomplete.input.setAttribute("placeholder", label + (df.reqd ? " *" : ""));
		if (opts.query) ctrl.get_query = opts.query;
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

	function bindSelect(parent, fieldname, label, doctype, onChange) {
		var wrap = $('<div class="sis-field"></div>');
		var sel = $('<select class="sis-sel"><option value="">' + esc(label) + '</option></select>');
		wrap.append(sel); parent.append(wrap);
		state.controls[fieldname] = { get_value: function(){ return sel.val() || null; } };
		frappe.db.get_list(doctype, { fields: ["name"], limit_page_length: 500, order_by: "name" })
			.then(function (r) {
				(r || []).forEach(function (x) { sel.append('<option value="' + esc(x.name) + '">' + esc(x.name) + "</option>"); });
				if (state.doc && state.doc[fieldname]) sel.val(state.doc[fieldname]);
			});
		sel.on("change", function () { onChange(sel.val() || null); });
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
			bindSelect($g2, "branch", __("Branch"), "Branch", onFieldChange("branch"));
			bindCtrl("activity", $g2, { editable: true, query: function(){ return { filters: { is_system: 0 } }; }, onchange: onFieldChange("activity") });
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
	var ITEM_COLS = [
		["item", __("Item")], ["item_code", __("Item Code")], ["item_name", __("Description")],
		["uom", __("UOM")], ["rate", __("Unit Price")], ["discount_percentage", __("Disc %")],
		["qty", __("Qty")], ["amount", __("Amount")], ["serial", __("Serial")], ["warranty", __("Warranty")],
	];

	function renderItemsGrid($b) {
		var d = state.doc || {};
		var items = d.items || [];
		var $wrap = $('<div class="sis-grid-wrap"><div class="sis-grid-scroll"><table class="sis-grid"><thead><tr>'
			+ "<th style='width:36px'>#</th>"
			+ ITEM_COLS.map(function(c){ return "<th>" + esc(c[1]) + "</th>"; }).join("")
			+ "<th style='width:56px'>" + esc(__("Delete")) + "</th></tr></thead><tbody></tbody></table></div>"
			+ '<div class="sis-grid-add"><button type="button"><i class="fa fa-plus"></i> ' + esc(__("Add Item")) + "</button></div></div>");
		$b.append($wrap);
		var $tb = $wrap.find("tbody");
		state.itemControls = [];
		items.forEach(function (row, i) { $tb.append(buildItemRow(row, i)); });
		$wrap.find(".sis-grid-add button").on("click", function () {
			if (!state.doc) return;
			var row = frappe.model.add_child(state.doc, "items");
			$tb.append(buildItemRow(row, items.length));
		});
	}

	function buildItemRow(row, idx) {
		var readOnly = state.doc && state.doc.docstatus !== 0;
		var $tr = $('<tr data-idx="' + idx + '"><td class="num">' + (idx + 1) + "</td>"
			+ ITEM_COLS.map(function(){ return "<td></td>"; }).join("")
			+ '<td class="del"><i class="fa fa-trash"></i></td></tr>');
		var cells = $tr.children("td");

		function cellCtrl(dfname, i, val, onch, extra) {
			var df = frappe.meta.get_docfield("Sales Invoice Item", dfname);
			var c = frappe.ui.form.make_control({
				df: $.extend({}, df, { hidden: 0, read_only: readOnly || (extra && extra.ro), label: "" }),
				parent: cells.eq(i + 1), render_input: true, only_input: true,
			});
			c.frm = { doc: state.doc || {}, doctype: "Sales Invoice", child_doctype: "Sales Invoice Item" };
			try { c.set_value(val); } catch (e) {}
			if (onch && c.$input) c.$input.on("change blur", function () { onch(c.get_value()); });
			return c;
		}
		function cellText(i, txt, cls) {
			cells.eq(i + 1).html('<span class="' + (cls || "ro") + '">' + esc(txt || "") + "</span>");
		}

		// 0 item (Link), 1 item_code, 2 desc, 3 uom, 4 rate, 5 disc, 6 qty, 7 amount, 8 serial, 9 warranty
		var itemCtrl = cellCtrl("item", 0, row.item, function (v) {
			row.item = v; state.dirty = true; loadItemMeta(row, $tr); scheduleSave();
		});
		var codeCtrl = cellCtrl("item_code", 1, row.item_code, function (v) { row.item_code = v; state.dirty = true; scheduleSave(); });
		var uomCtrl  = cellCtrl("uom", 3, row.uom, function (v) { row.uom = v; state.dirty = true; scheduleSave(); });
		var rateCtrl = cellCtrl("rate", 4, row.rate, function (v) { row.rate = v; state.dirty = true; scheduleSave(); });
		var discCtrl = cellCtrl("discount_percentage", 5, row.discount_percentage, function (v) { row.discount_percentage = v; state.dirty = true; scheduleSave(); });
		var qtyCtrl  = cellCtrl("qty", 6, row.qty, function (v) { row.qty = v; state.dirty = true; scheduleSave(); });
		var amtCtrl  = cellCtrl("amount", 7, row.amount, null, { ro: true });
		var serCtrl  = cellCtrl("serial_no", 8, row.serial_no, function (v) { row.serial_no = v; state.dirty = true; scheduleSave(); });
		var warCtrl  = cellCtrl("warranty", 9, row.warranty, function (v) { row.warranty = v; state.dirty = true; scheduleSave(); });
		state.itemControls.push({ row: row });

		// serial toggle: has_serial checkbox in col 8 header area — put checkbox inside serial cell prefix
		var $serCell = cells.eq(9);
		var hasSer = !!row.has_serial;
		var serLabel = '<label class="sis-serial-toggle" style="display:flex;align-items:center;gap:4px;font-size:12px"><input type="checkbox" class="sis-has-serial"' + (hasSer ? " checked" : "") + "> " + esc(__("Serialized Item")) + "</label>";
		$serCell.find(".control-input").before(serLabel);
		function toggleSerialExtra() {
			$serCell.find(".control-input").toggle(!!row.has_serial);
			cells.eq(10).find(".control-input").toggle(!!row.has_serial);
		}
		$serCell.find(".sis-has-serial").on("change", function () {
			row.has_serial = $(this).is(":checked") ? 1 : 0;
			toggleSerialExtra();
			state.dirty = true; scheduleSave();
		});
		toggleSerialExtra();

		cellText(2, row.item_name || "");
		loadItemMeta(row, $tr);

		$tr.find(".del").on("click", function () {
			if (readOnly) return;
			frappe.confirm(__("Remove this item?"), function () {
				var arr = state.doc.items || [];
				var i = arr.indexOf(row);
				if (i > -1) arr.splice(i, 1);
				$tr.remove(); scheduleSave();
			});
		});
		return $tr;
	}

	function loadItemMeta(row, $tr) {
		if (!row.item) return;
		frappe.db.get_value("Item", row.item, ["item_name", "item_code", "stock_uom", "has_serial_no", "has_batch_no"])
			.then(function (r) {
				if (!r || !r.message) return;
				var m = r.message;
				if (!row.item_name && m.item_name) { row.item_name = m.item_name; }
				if (!row.item_code && m.item_code) { row.item_code = m.item_code; }
				if (!row.uom && m.stock_uom) { row.uom = m.stock_uom; }
				$tr.find("td").eq(3).find(".ro, .control-input").first().text(m.item_name || "");
				// auto-enable serial & warranty when the item is serialized/batched
				var isSerialized = !!(m.has_serial_no || m.has_batch_no);
				if (isSerialized && !row.has_serial) {
					row.has_serial = 1;
					$tr.find(".sis-has-serial").prop("checked", true);
					$tr.find("td").eq(9).find(".control-input").show();
					$tr.find("td").eq(10).find(".control-input").show();
					state.dirty = true;
				}
			});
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
		$tot.append('<div class="t-row"><span>' + esc(__("Net Total")) + '</span><span class="v">' + money(d.net_total) + "</span></div>");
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
