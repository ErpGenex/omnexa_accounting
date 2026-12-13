/* Document Studio — generic studio renderer for Sales/Purchase cycle doctypes.
 * Same reference design as sales-invoice-studio. Config-driven per doctype. */

// ---------------------------------------------------------------------------
// Per-doctype configuration
// grid col kinds: "item" = item search cell, "ro" = read-only display,
// anything else = editable control bound to the child doctype field.
// ---------------------------------------------------------------------------
var CONFIGS = {
	"Sales Quotation": {
		icon: "fa-file-text-o",
		party: "customer",
		itemRate: "standard_selling_rate",
		details: [
			["transaction_date", "valid_till", "currency", "conversion_rate"],
			["pipeline_opportunity", "default_tax_rule", "reference", "external_reference"],
			["order_status"],
		],
		child: {
			field: "items", doctype: "Sales Quotation Item",
			grid: [
				{ f: "item_code", kind: "item", w: "170px" },
				{ f: "item_name", kind: "ro", w: "150px" },
				{ f: "qty", w: "90px" },
				{ f: "rate", w: "120px" },
				{ f: "tax_rule", w: "150px" },
				{ f: "amount", w: "140px" },
			],
		},
		totals: ["net_total", "tax_total", "grand_total"],
	},
	"Sales Order": {
		icon: "fa-file-text-o",
		party: "customer",
		itemRate: "standard_selling_rate",
		details: [
			["transaction_date", "expected_delivery_date", "currency", "conversion_rate"],
			["sales_quotation", "pipeline_opportunity", "delivery_terms", "default_tax_rule"],
			["reference", "external_reference"],
		],
		child: {
			field: "items", doctype: "Sales Order Item",
			grid: [
				{ f: "item_code", kind: "item", w: "170px" },
				{ f: "item_name", kind: "ro", w: "150px" },
				{ f: "qty", w: "90px" },
				{ f: "rate", w: "120px" },
				{ f: "tax_rule", w: "150px" },
				{ f: "amount", w: "140px" },
			],
		},
		totals: ["net_total", "tax_total", "grand_total"],
	},
	"Delivery Note": {
		icon: "fa-truck",
		party: "customer",
		itemRate: "standard_selling_rate",
		details: [
			["transaction_date", "warehouse"],
			["sales_order", "reference", "external_reference"],
			[],
		],
		child: {
			field: "items", doctype: "Delivery Note Item",
			grid: [
				{ f: "item_code", kind: "item", w: "170px" },
				{ f: "item_name", kind: "ro", w: "150px" },
				{ f: "qty", w: "90px" },
				{ f: "batch_no", w: "130px" },
				{ f: "serial_no", w: "130px" },
				{ f: "rate", w: "120px" },
				{ f: "amount", w: "140px" },
			],
		},
		totals: ["total_qty", "grand_total"],
	},
	"Purchase Order": {
		icon: "fa-shopping-cart",
		party: "supplier",
		itemRate: "standard_buying_rate",
		details: [
			["posting_date", "expected_delivery_date"],
			["purchase_request", "purchase_quotation", "project_contract"],
			["reference", "external_reference", "required_approver_role"],
		],
		child: {
			field: "items", doctype: "Purchase Order Item",
			grid: [
				{ f: "item_code", kind: "item", w: "160px" },
				{ f: "item_name", kind: "ro", w: "140px" },
				{ f: "qty", w: "80px" },
				{ f: "rate", w: "110px" },
				{ f: "discount_percentage", w: "80px" },
				{ f: "warehouse", w: "140px" },
				{ f: "schedule_date", w: "120px" },
				{ f: "tax_rule", w: "140px" },
				{ f: "amount", w: "130px" },
			],
		},
		totals: ["total_qty", "grand_total"],
	},
	"Purchase Receipt": {
		icon: "fa-sign-in",
		party: "supplier",
		itemRate: "standard_buying_rate",
		details: [
			["posting_date"],
			["purchase_order", "reference", "external_reference"],
			[],
		],
		child: {
			field: "items", doctype: "Purchase Receipt Item",
			grid: [
				{ f: "item_code", kind: "item", w: "180px" },
				{ f: "item_name", kind: "ro", w: "150px" },
				{ f: "qty", w: "90px" },
				{ f: "batch_no", w: "130px" },
				{ f: "serial_no", w: "130px" },
				{ f: "rate", w: "120px" },
				{ f: "amount", w: "140px" },
			],
		},
		totals: ["total_qty", "grand_total"],
	},
	"Purchase Invoice": {
		icon: "fa-file-text-o",
		party: "supplier",
		itemRate: "standard_buying_rate",
		details: [
			["posting_date", "due_date", "project", "currency", "conversion_rate"],
			["po_reference", "goods_receipt_reference", "default_tax_rule", "tax_category"],
			["is_return", "return_against", "payment_mode", "update_stock", "set_warehouse"],
		],
		child: {
			field: "items", doctype: "Purchase Invoice Item",
			grid: [
				{ f: "item_code", kind: "item", w: "160px" },
				{ f: "item_name", kind: "ro", w: "140px" },
				{ f: "qty", w: "80px" },
				{ f: "rate", w: "110px" },
				{ f: "landed_cost_amount", w: "120px" },
				{ f: "tax_rule", w: "140px" },
				{ f: "amount", w: "130px" },
			],
		},
		extraTables: [
			{
				field: "payment_schedule", doctype: "Payment Schedule Line",
				grid: [
					{ f: "due_date", w: "150px" },
					{ f: "payment_amount", w: "150px" },
					{ f: "note", w: "220px" },
				],
			},
		],
		totals: ["net_total", "tax_total", "grand_total", "outstanding_amount"],
	},
	"Payment Entry": {
		icon: "fa-money",
		party: null, // Dynamic Link — rendered as normal controls
		details: [
			["party_type", "party", "posting_date", "paid_amount", "mode_of_payment", "bank_account"],
			["project", "payment_purpose", "value_date", "cheque_date", "cheque_no"],
			["remittance_reference", "remittance_date", "remittance_bank_reference"],
		],
		child: {
			field: "references", doctype: "Payment Entry Reference",
			grid: [
				{ f: "reference_doctype", w: "160px" },
				{ f: "reference_name", w: "200px" },
				{ f: "allocated_amount", w: "150px" },
				{ f: "external_reference", w: "160px" },
			],
		},
		totals: [],
	},
};

// field types rendered automatically in the "Additional" tab
var SIMPLE_FIELDTYPES = {
	Link: 1, "Dynamic Link": 1, Select: 1, Date: 1, Datetime: 1, Time: 1,
	Data: 1, "Small Text": 1, Check: 1, Float: 1, Int: 1, Currency: 1,
	Percent: 1, "Read Only": 1,
};
var SKIP_EXTRA = {
	workflow_state: 1, amended_from: 1,
	base_net_total: 1, base_tax_total: 1, base_grand_total: 1,
	outstanding_amount: 1, total_items: 1, items_subtotal: 1,
	tax_breakdown_summary: 1, supporting_attachment: 1,
	posting_journal_entry: 1, posting_stock_entry: 1, shipment_record: 1,
};

frappe.pages["doc-studio"].on_page_load = function (wrapper) {
	var page = frappe.ui.make_app_page({
		parent: wrapper,
		title: __("Document Studio"),
		single_column: true,
	});
	$(wrapper).find(".page-head, .breadcrumb, .page-title").hide();
	$(page.main).closest(".layout-main-section, .page-container").find(".page-head").hide();
	var $page = $(page.body);
	var state = {
		doc: null, cfg: null, doctype: null, controls: {},
		itemControls: [], chargeControls: [], activeTab: "details",
		dirty: false, allowedActivities: null, companyCurrency: null,
		itemDisplay: {},
	};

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

	function setBusy(b) { $page.find(".sis-btn").prop("disabled", b); }

	// ---------- boot / config ----------
	function boot() {
		var params = new URLSearchParams(window.location.search);
		var dt = params.get("doctype");
		var name = params.get("name");
		var isNew = params.get("new") === "1" || !name;
		if (!dt || !CONFIGS[dt]) {
			if (dt === "Sales Invoice") {
				// dedicated studio exists for Sales Invoice
				var qs = "name=" + encodeURIComponent(name || "");
				if (isNew) qs += "&new=1";
				window.location.replace("/app/sales-invoice-studio?" + qs);
				return;
			}
			$page.html('<div class="sis-body" style="padding:40px"><div class="sis-group"><h4>' +
				esc(__("Unsupported document")) + '</h4><div>' + esc(dt || "") + "</div></div></div>");
			return;
		}
		state.doctype = dt;
		state.cfg = CONFIGS[dt];
		frappe.model.with_doctype(dt, function () { loadDoc(name || null, isNew); });
	}

	// ---------- doc lifecycle ----------
	function loadDoc(name, isNew) {
		setBusy(true);
		var p = isNew
			? Promise.resolve(frappe.model.get_new_doc(state.doctype))
			: frappe.model.with_doc(state.doctype, name);
		return p.then(function (doc) {
			state.doc = doc;
			state.dirty = false;
			state.itemDisplay = {};
			applyContextDefaults(doc).then(function () {
				renderAll();
				setBusy(false);
			});
		}).catch(function (e) {
			toast(__("Failed to load document") + ": " + (e.message || e), true);
			setBusy(false);
		});
	}

	function ctxCompany() {
		var c = (frappe.boot && frappe.boot.omnexa_view_context) || {};
		if (c.company) return c.company;
		try { return frappe.defaults.get_user_default("Company") || ""; } catch (e) { return ""; }
	}

	function applyContextDefaults(doc) {
		var ctx = (frappe.boot && frappe.boot.omnexa_view_context) || {};
		var today = frappe.datetime.get_today();
		var dateField = firstDateField(doc);
		if (dateField && !doc[dateField]) doc[dateField] = today;
		if (doc.meta && doc.meta.has_field && doc.meta.has_field("due_date") && !doc.due_date) doc.due_date = today;
		if (doc.meta && doc.meta.has_field && doc.meta.has_field("expected_delivery_date") && !doc.expected_delivery_date)
			doc.expected_delivery_date = frappe.datetime.add_days(today, 7);
		var comp = ctxCompany();
		if (comp && hasF("company") && (!doc.company || isNewDoc(doc))) doc.company = comp;
		if (ctx.branch && hasF("branch")) doc.branch = ctx.branch;
		if (ctx.selected_activity && hasF("activity")) doc.activity = ctx.selected_activity;
		return loadAllowedActivities(doc.branch || null, doc.company || ctx.company || null)
			.then(function () {
				var allowed = state.allowedActivities;
				var isValid = function (a) {
					return !!a && (!allowed || allowed.indexOf(a) >= 0);
				};
				if (hasF("activity") && !isValid(doc.activity)) {
					doc.activity = isValid(ctx.selected_activity)
						? ctx.selected_activity
						: (allowed && allowed.length ? allowed[0] : null);
				}
				return ensureCurrency(doc).then(function () {
					return ensureWarehouseDefaults(doc);
				});
			});
	}

	function isNewDoc(doc) {
		return !doc.name || String(doc.name).indexOf("new-") === 0 || doc.__islocal;
	}

	function defaultWarehouse(company) {
		if (!company) return Promise.resolve(null);
		return frappe.xcall("omnexa_accounting.utils.party_search.get_default_warehouse", { company: company })
			.then(function (r) { return (r && r.message) || null; })
			.catch(function () { return null; });
	}

	function ctrlFor(fieldname) {
		var c = state.controls[fieldname];
		return c && c.ctrl ? c.ctrl : null;
	}

	// New stock-moving docs get the company default warehouse up-front.
	function ensureWarehouseDefaults(doc) {
		if (!isNewDoc(doc)) return Promise.resolve();
		var whField = hasF("warehouse") ? "warehouse" : (hasF("set_warehouse") ? "set_warehouse" : null);
		if (!whField || doc[whField]) return Promise.resolve();
		var company = doc.company || ctxCompany();
		if (!company) return Promise.resolve();
		return defaultWarehouse(company).then(function (wh) {
			if (wh) doc[whField] = wh;
		});
	}

	// Automatic stock flow: a stock item + warehouse + Update Stock capable
	// doc → fill warehouse (default if empty) and enable Update Stock.
	function autoStockFlow() {
		var doc = state.doc;
		if (!doc || !hasF("update_stock") || !hasF("set_warehouse")) return;
		var items = doc[cfgChildField()] || [];
		var hasStock = items.some(function (r) { return r.is_stock_item; });
		if (!hasStock || doc.is_return) return;
		var company = doc.company || ctxCompany();
		if (!doc.set_warehouse) {
			defaultWarehouse(company).then(function (wh) {
				if (!wh || !state.doc) return;
				state.doc.set_warehouse = wh;
				var c = ctrlFor("set_warehouse");
				if (c) { try { c.set_value(wh); } catch (e) {} }
				autoStockFlow();
			});
			return;
		}
		if (!doc.update_stock) {
			doc.update_stock = 1;
			var c = ctrlFor("update_stock");
			if (c) { try { c.set_value(1); } catch (e) {} }
			state.dirty = true;
		}
	}

	function cfgChildField() {
		return state.cfg && state.cfg.child ? state.cfg.child.field : "items";
	}

	function firstDateField(doc) {
		var cands = ["posting_date", "transaction_date"];
		for (var i = 0; i < cands.length; i++) {
			if (doc.meta && doc.meta.has_field && doc.meta.has_field(cands[i])) return cands[i];
		}
		return null;
	}

	function hasF(fieldname, dt) {
		dt = dt || state.doctype;
		return !!(frappe.meta.get_docfield(dt, fieldname));
	}

	function loadAllowedActivities(branch, company) {
		var filters = { status: "Active" };
		if (branch) filters.branch = branch;
		else if (company) filters.company = company;
		else { state.allowedActivities = null; return Promise.resolve(); }
		return frappe.db.get_list("Branch Activity", {
			filters: filters, fields: ["activity"], limit_page_length: 500,
		}).then(function (rows) {
			var list = [];
			(rows || []).forEach(function (r) {
				if (r.activity && list.indexOf(r.activity) < 0) list.push(r.activity);
			});
			return frappe.db.get_list("Activity", {
				filters: { name: ["in", list.length ? list : ["__none__"]], is_system: 0, status: "Active" },
				fields: ["name"], limit_page_length: 500,
			}).then(function (acts) {
				state.allowedActivities = (acts || []).map(function (a) { return a.name; });
			});
		}).catch(function () { state.allowedActivities = null; });
	}

	// ---------- currency ----------
	function ensureCurrency(doc) {
		if (!hasF("currency")) return Promise.resolve();
		var company = doc.company || ctxCompany();
		if (!company) return Promise.resolve();
		var cacheCompany = function () {
			if (state.companyCurrency) return Promise.resolve();
			return frappe.db.get_value("Company", company, "default_currency").then(function (r) {
				state.companyCurrency = r && r.message ? r.message.default_currency : null;
			}).catch(function () {});
		};
		if (doc.currency) return cacheCompany();
		return frappe.db.get_value("Company", company, "default_currency").then(function (r) {
			if (r && r.message && r.message.default_currency) {
				state.companyCurrency = r.message.default_currency;
				doc.currency = r.message.default_currency;
			}
		}).catch(function () {});
	}

	function companyCurrencyP(company) {
		if (state.companyCurrency) return Promise.resolve(state.companyCurrency);
		return frappe.db.get_value("Company", company, "default_currency").then(function (r) {
			state.companyCurrency = r && r.message ? r.message.default_currency : null;
			return state.companyCurrency;
		}).catch(function () { return null; });
	}

	function onCurrencyChange(val) {
		onFieldChange("currency")(val);
		var doc = state.doc;
		if (!doc) return;
		var company = doc.company || ctxCompany();
		if (!company) return;
		companyCurrencyP(company).then(function (compCurr) {
			var setRate = function (rate) {
				doc.conversion_rate = rate;
				var c = state.controls.conversion_rate;
				if (c && c.ctrl) { try { c.ctrl.set_value(rate); } catch (e) {} }
				state.dirty = true;
			};
			if (!val || val === compCurr) { setRate(1); return; }
			frappe.xcall("omnexa_accounting.api.get_exchange_rate", {
				company: company,
				from_currency: val,
				to_currency: compCurr || "",
				exchange_date: doc.posting_date || doc.transaction_date || frappe.datetime.get_today(),
			}).then(function (r) {
				var rate = r && r.message ? r.message.exchange_rate : null;
				setRate((rate === null || rate === undefined) ? 0 : rate);
				if (rate === null || rate === undefined) {
					toast(__("No exchange rate for {0} → {1}; enter Conversion Rate manually", [val, compCurr || "company currency"]), true);
				}
			}).catch(function () {});
		});
	}

	// ---------- save ----------
	var _saving = false, _saveQueued = false, _queuedSubmit = false;
	function saveDoc(submit) {
		var doc = state.doc;
		if (!doc) { toast(__("No document"), true); return; }
		if (doc.docstatus === 1 || doc.docstatus === 2) return;
		if (_saving) { _saveQueued = true; _queuedSubmit = _queuedSubmit || !!submit; return; }
		_saving = true;
		setBusy(true);
		var isNew = !doc.name || String(doc.name).indexOf("new-") === 0 || doc.__islocal;
		var call = isNew
			? frappe.xcall("frappe.client.insert", { doc: doc })
			: frappe.xcall("frappe.client.save", { doc: doc });
		call.then(function (savedDoc) {
			if (submit && savedDoc && typeof savedDoc === "object") {
				return frappe.xcall("frappe.client.submit", { doc: savedDoc });
			}
			return savedDoc;
		}).then(function (savedDoc) {
			if (savedDoc && savedDoc.modified && state.doc) {
				state.doc.modified = savedDoc.modified;
				if (savedDoc.docstatus !== undefined) state.doc.docstatus = savedDoc.docstatus;
			}
			var savedName = savedDoc && savedDoc.name ? savedDoc.name : doc.name;
			if (!savedName) { _saving = false; setBusy(false); return null; }
			toast(submit ? __("Submitted") : __("Saved"));
			state.dirty = false;
			return loadDoc(savedName, false);
		}).then(function () {
			_saving = false;
			setBusy(false);
			if (_saveQueued) {
				var qs = _queuedSubmit; _saveQueued = false; _queuedSubmit = false;
				if (state.doc && state.doc.docstatus === 0) saveDoc(qs);
			}
		}).catch(function (e) {
			_saving = false;
			setBusy(false);
			var msg = (e && e.message) ? e.message : __("Save failed");
			try {
				var raw = null;
				if (e && e._server_messages) raw = JSON.parse(e._server_messages);
				else if (e && e.messages && e.messages[0]) raw = JSON.parse(e.messages[0]);
				if (raw && raw.length) {
					var first = JSON.parse(raw[0]);
					if (first && first.message) msg = first.message;
				}
			} catch (_) {}
			toast(msg, true);
		});
	}

	// ---------- render ----------
	function renderAll() {
		$page.empty();
		renderToolbar();
		renderHead();
		renderTabs();
		var $work = $('<div class="sis-work"></div>');
		$page.append($work);
		state.$work = $work;
		renderBody($work);
		renderBottom();
		renderStatusBar();
	}

	function doctypeSlug() {
		return state.doctype.toLowerCase().replace(/\s+/g, "-");
	}

	function renderToolbar() {
		var d = state.doc || {};
		var canSubmit = d.docstatus === 0 && d.name;
		var $t = $('<div class="sis-toolbar"></div>');
		$t.append('<button class="sis-btn sis-btn-primary" data-act="save"><i class="fa fa-save"></i> ' + esc(__("Save")) + "</button>");
		$t.append('<button class="sis-btn" data-act="preview"><i class="fa fa-eye"></i> ' + esc(__("Preview")) + "</button>");
		$t.append('<button class="sis-btn" data-act="print"><i class="fa fa-print"></i> ' + esc(__("Print")) + "</button>");
		$t.append('<button class="sis-btn" data-act="send"><i class="fa fa-envelope-o"></i> ' + esc(__("Send")) + "</button>");
		var ds = d.docstatus === 1 ? __("Submitted") : d.docstatus === 2 ? __("Cancelled") : __("Draft");
		var dsCls = d.docstatus === 1 ? "sis-ds-submitted" : d.docstatus === 2 ? "sis-ds-cancelled" : "sis-ds-draft";
		$t.append('<span class="sis-ds ' + dsCls + '">' + esc(ds) + "</span>");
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
				args: { doctype: state.doctype, name: state.doc.name },
			}).then(function () { toast(__("Cancelled")); loadDoc(state.doc.name, false); })
				.catch(function (e) { toast(e.message || e, true); });
			if (v === "reload") loadDoc(state.doc.name, false);
			if (v === "openform") window.location.href = "/app/" + doctypeSlug() + "/" + encodeURIComponent(state.doc.name);
			if (v === "delete") frappe.confirm(__("Delete this draft?"), function () {
				frappe.call({ method: "frappe.client.delete", args: { doctype: state.doctype, name: state.doc.name } })
					.then(function () { window.location.href = "/app/doc-studio?doctype=" + encodeURIComponent(state.doctype); })
					.catch(function (e) { toast(e.message || e, true); });
			});
		});
	}

	function renderHead() {
		var d = state.doc || {};
		var $h = $('<div class="sis-head"></div>');
		$h.append('<div class="sis-crumb">' + esc(__("Omnexa")) + " &gt; " + esc(state.doctype) + "</div>");
		var title = d.name || __("New {0}", [state.doctype]);
		$h.append('<div class="sis-title"><i class="fa ' + (state.cfg.icon || "fa-file-text-o") + '"></i> ' + esc(state.doctype) + ' <small style="font-size:14px;color:#596575;font-weight:400">' + esc(title) + "</small></div>");
		$page.append($h);
	}

	function renderTabs() {
		var tabs = [["details", __("Details"), "fa-file-text-o"]];
		if (extraFields().length) tabs.push(["extra", __("Additional"), "fa-list-alt"]);
		tabs.push(["notes", __("Notes & Attachments"), "fa-sticky-note-o"]);
		tabs.push(["review", __("Review & Approval"), "fa-check-circle-o"]);
		state.tabs = tabs;
		if (state.activeTab === "extra" && !extraFields().length) state.activeTab = "details";
		var $tabs = $('<div class="sis-tabs"></div>');
		tabs.forEach(function (t) {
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
		$page.find(".sis-bottom").remove();
		renderBody(state.$work);
		renderBottom();
	}

	// ---------- field helpers ----------
	function placedFields() {
		if (state._placed) return state._placed;
		var s = {};
		(state.cfg.details || []).forEach(function (g) { g.forEach(function (f) { s[f] = 1; }); });
		if (state.cfg.party) s[state.cfg.party] = 1;
		if (state.cfg.child) { s[state.cfg.child.field] = 1; }
		(state.cfg.extraTables || []).forEach(function (t) { s[t.field] = 1; });
		(state.cfg.totals || []).forEach(function (f) { s[f] = 1; });
		["company", "branch", "activity"].forEach(function (f) { s[f] = 1; });
		state._placed = s;
		return s;
	}

	function extraFields() {
		if (state._extra) return state._extra;
		var placed = placedFields();
		var out = [];
		(frappe.meta.get_docfields(state.doctype) || []).forEach(function (df) {
			if (!df.fieldname || placed[df.fieldname]) return;
			if (df.fieldtype === "Table" || df.fieldtype === "Section Break" || df.fieldtype === "Column Break" ||
				df.fieldtype === "Tab Break" || df.fieldtype === "HTML" || df.fieldtype === "Button" ||
				df.fieldtype === "Image" || df.fieldtype === "Attach" || df.fieldtype === "Password" ||
				df.fieldtype === "Code" || df.fieldtype === "Text Editor" || df.fieldtype === "JSON" ||
				df.fieldtype === "Geolocation" || df.fieldtype === "Barcode") return;
			if (!SIMPLE_FIELDTYPES[df.fieldtype]) return;
			if (SKIP_EXTRA[df.fieldname]) return;
			if (df.hidden) return;
			out.push(df.fieldname);
		});
		state._extra = out;
		return out;
	}

	function docRO(df) {
		var d = state.doc;
		if (!d) return false;
		if (d.docstatus === 1 || d.docstatus === 2) return true;
		return !!df.read_only;
	}

	function makeControl(parent, fieldname, dt, opts) {
		opts = opts || {};
		dt = dt || state.doctype;
		var df = frappe.meta.get_docfield(dt, fieldname);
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
		ctrl.frm = { doc: state.doc || {}, doctype: state.doctype };
		ctrl.df.label = label;
		if (ctrl.$input) ctrl.$input.attr("placeholder", label + (df.reqd ? " *" : ""));
		if (ctrl.awesomplete && ctrl.awesomplete.input) ctrl.awesomplete.input.setAttribute("placeholder", label + (df.reqd ? " *" : ""));
		if (opts.query) ctrl.get_query = opts.query;
		if (opts.onchange) {
			ctrl.$input && ctrl.$input.on("change blur", function () { opts.onchange(ctrl.get_value()); });
		}
		return { wrap: wrap, ctrl: ctrl };
	}

	function bindCtrl(fieldname, parent, dt, opts) {
		var c = makeControl(parent, fieldname, dt, opts);
		if (c) {
			state.controls[fieldname] = c;
			if (!dt && state.doc && state.doc[fieldname] !== undefined) {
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

	function fieldOnchange(fieldname) {
		if (fieldname === "currency") return onCurrencyChange;
		return onFieldChange(fieldname);
	}

	// ---------- party picker ----------
	function bindPartyField(parent) {
		var kind = state.cfg.party;
		if (!kind) return;
		var field = kind; // customer / supplier
		var doctype = kind === "customer" ? "Customer" : "Supplier";
		var searchMethod = kind === "customer"
			? "omnexa_accounting.utils.party_search.search_customers"
			: "omnexa_accounting.utils.party_search.search_suppliers";
		var nameField = kind === "customer" ? "customer_name" : "supplier_name";
		var typeField = kind === "customer" ? "customer_type" : "supplier_group";

		var wrap = $('<div class="sis-field"></div>');
		var $inp = $('<input type="text" class="sis-cust-input" placeholder="' + esc(__(kind === "customer" ? "Customer" : "Supplier")) + ' *"' +
			((state.doc && state.doc.docstatus !== 0) ? " readonly" : "") + ">");
		wrap.append($inp); parent.append(wrap);
		state.controls[field] = {
			get_value: function () { return state.doc ? state.doc[field] : null; },
			set_label: function (t) { $inp.val(t || ""); },
		};
		if (state.doc && state.doc[field]) {
			frappe.db.get_value(doctype, state.doc[field], nameField).then(function (r) {
				$inp.val((r && r.message && r.message[nameField]) || state.doc[field]);
			});
		}

		var $dd = $('<div class="sis-item-dd sis-cust-dd"></div>').hide().appendTo(document.body);
		var tm = null, selIdx = -1, lastRows = [];
		function place() {
			var r = $inp[0].getBoundingClientRect();
			$dd.css({ top: (r.bottom + 2) + "px", left: r.left + "px", width: Math.max(r.width, 320) + "px" });
		}
		function hide() { $dd.hide(); selIdx = -1; }
		$(window).one("scroll.siscd resize.siscd", hide);
		$inp.closest(".sis-field").one("remove", function () { $dd.remove(); $(window).off(".siscd"); });

		function pick(row) {
			hide();
			if (!state.doc) return;
			state.doc[field] = row.name;
			state.dirty = true;
			$inp.val(row[nameField] || row.name);
			onFieldChange(field)(row.name);
			toast((kind === "customer" ? __("Customer") : __("Supplier")) + ": " + (row[nameField] || row.name));
		}

		function render(rows) {
			$dd.empty(); selIdx = -1; lastRows = rows || [];
			if (!lastRows.length) {
				$dd.append('<div class="sis-item-none">' + esc(__("No matching records")) + "</div>");
			} else {
				lastRows.forEach(function (c) {
					$('<div class="sis-item-opt"></div>')
						.text((c[nameField] || c.name) + " — " + c.name + (c[typeField] ? " · " + c[typeField] : ""))
						.data("cust", c).appendTo($dd);
				});
			}
			$dd.find(".sis-item-opt").on("mousedown", function (e) {
				e.preventDefault(); pick($(this).data("cust"));
			});
			markSel(); place(); $dd.show();
		}
		function markSel() {
			var $o = $dd.find(".sis-item-opt");
			$o.removeClass("sel");
			if (selIdx >= 0 && selIdx < $o.length) $o.eq(selIdx).addClass("sel")[0].scrollIntoView({ block: "nearest" });
		}
		function load(q) {
			frappe.xcall(searchMethod, { company: ctxCompany(), txt: q || "", page_length: 20 })
				.then(render).catch(function () { hide(); });
		}
		$inp.on("focus click", function () { if (!$dd.is(":visible")) load($.trim($inp.val())); });
		$inp.on("input", function () { clearTimeout(tm); tm = setTimeout(function () { load($.trim($inp.val())); }, 250); });
		$inp.on("blur", function () { setTimeout(hide, 200); });
		$inp.on("keydown", function (e) {
			var n = $dd.find(".sis-item-opt").length;
			if (e.key === "ArrowDown") { e.preventDefault(); if (n) { selIdx = Math.min(selIdx + 1, n - 1); markSel(); } }
			else if (e.key === "ArrowUp") { e.preventDefault(); if (n) { selIdx = Math.max(selIdx - 1, 0); markSel(); } }
			else if (e.key === "Enter") {
				e.preventDefault();
				if (selIdx >= 0 && selIdx < lastRows.length) pick(lastRows[selIdx]);
				else if (lastRows.length === 1) pick(lastRows[0]);
				else hide();
			}
			else if (e.key === "Escape") hide();
		});
	}

	// ---------- render body ----------
	function renderBody($parent) {
		var $b = $('<div class="sis-body"></div>');
		($parent || $page).append($b);

		if (state.activeTab === "details") {
			var $cols = $('<div class="sis-cols"></div>');
			(state.cfg.details || [[], [], []]).forEach(function (group, gi) {
				var hasParty = gi === 0 && state.cfg.party;
				if (!group || (!group.length && !hasParty)) return;
				var $g = $('<div class="sis-group"><h4>' + esc(groupTitle(gi)) + "</h4></div>");
				if (hasParty) bindPartyField($g);
				(group || []).forEach(function (fn) {
					bindCtrl(fn, $g, null, { onchange: fieldOnchange(fn) });
				});
				$cols.append($g);
			});
			$b.append($cols);
			renderChildGrids($b);
		}

		if (state.activeTab === "extra") {
			var fields = extraFields();
			var chunks = [[], [], []];
			fields.forEach(function (f, i) { chunks[i % 3].push(f); });
			var $cols = $('<div class="sis-cols"></div>');
			chunks.forEach(function (g, gi) {
				if (!g.length) return;
				var $grp = $('<div class="sis-group"><h4>' + esc(gi === 0 ? __("References & Links") : gi === 1 ? __("Amounts & Dates") : __("Other")) + "</h4></div>");
				g.forEach(function (fn) {
					bindCtrl(fn, $grp, null, { onchange: fieldOnchange(fn) });
				});
				$cols.append($grp);
			});
			$b.append($cols);
		}

		if (state.activeTab === "notes") {
			$b.append(renderNotesPanel());
		}
		if (state.activeTab === "review") {
			$b.append(renderReviewPanel());
		}
	}

	function groupTitle(i) {
		return [__("Main"), __("References"), __("Options")][i] || __("Details");
	}

	function renderChildGrids($b) {
		if (state.cfg.child) renderChildGrid($b, state.cfg.child.field, state.cfg.child.doctype, state.cfg.child.grid, true);
		(state.cfg.extraTables || []).forEach(function (t) {
			renderChildGrid($b, t.field, t.doctype, t.grid, false);
		});
	}

	function renderChildGrid($b, childField, childDoctype, grid, isPrimary) {
		var d = state.doc || {};
		var rows = d[childField] || [];
		var headers = grid.map(function (c) {
			var df = frappe.meta.get_docfield(childDoctype, c.f);
			var label = c.label || (df ? df.label : c.f);
			return "<th" + (c.w ? " style='width:" + c.w + ";min-width:" + c.w + "'" : "") + ">" + esc(label) + "</th>";
		});
		var title = isPrimary ? __("Items") : ((frappe.meta.get_docfield(state.doctype, childField) || {}).label || childField);
		var $wrap = $('<div class="sis-grid-wrap" style="margin-bottom:14px"><div class="sis-grid-scroll"><table class="sis-grid"><thead><tr>'
			+ "<th style='width:36px'>#</th>" + headers.join("")
			+ "<th style='width:56px'>" + esc(__("Delete")) + "</th></tr></thead><tbody></tbody></table></div>"
			+ '<div class="sis-grid-add"><button type="button"><i class="fa fa-plus"></i> ' + esc(__("Add Row")) + "</button></div></div>");
		if (!isPrimary) {
			$wrap.find(".sis-grid-add button").text(__("Add Row"));
		}
		$b.append($wrap);
		var $tb = $wrap.find("tbody");
		var ctrls = [];
		rows.forEach(function (row, i) { $tb.append(buildChildRow(row, i, childField, childDoctype, grid, ctrls)); });
		$wrap.find(".sis-grid-add button").on("click", function () {
			if (!state.doc) return;
			if (!state.doc[childField]) state.doc[childField] = [];
			var row = frappe.model.add_child(state.doc, childField);
			$tb.append(buildChildRow(row, rows.length, childField, childDoctype, grid, ctrls));
			updateTotals();
		});
		state._gridCtrlMap = state._gridCtrlMap || {};
		state._gridCtrlMap[childField] = ctrls;
	}

	function buildChildRow(row, idx, childField, childDoctype, grid, ctrls) {
		var readOnly = state.doc && state.doc.docstatus !== 0;
		var $tr = $('<tr data-idx="' + idx + '"><td class="num">' + (idx + 1) + "</td>"
			+ grid.map(function () { return "<td></td>"; }).join("")
			+ '<td class="del"><i class="fa fa-trash"></i></td></tr>');
		var cells = $tr.children("td");
		var rowCtrls = {};

		grid.forEach(function (col, ci) {
			var td = cells.eq(ci + 1);
			if (col.kind === "item") {
				attachItemSearch(td, row, $tr, childDoctype, rowCtrls);
				return;
			}
			if (col.kind === "ro") {
				td.html('<span class="ro">' + esc(displayItemName(row)) + "</span>");
				return;
			}
			var df = frappe.meta.get_docfield(childDoctype, col.f);
			if (!df) { td.html("—"); return; }
			var c = frappe.ui.form.make_control({
				df: $.extend({}, df, { hidden: 0, read_only: readOnly || col.ro, label: "" }),
				parent: td, render_input: true, only_input: true,
			});
			c.frm = {
				doc: df.fieldtype === "Dynamic Link" ? row : state.doc,
				doctype: state.doctype,
				child_doctype: childDoctype,
			};
			try { c.set_value(row[col.f]); } catch (e) {}
			if (c.$input) c.$input.on("change blur", function () {
				var v = c.get_value();
				row[col.f] = v;
				state.dirty = true;
				afterRowEdit(row, childDoctype, rowCtrls);
				updateTotals();
			});
			rowCtrls[col.f] = c;
		});

		$tr.find(".del").on("click", function () {
			if (readOnly) return;
			frappe.confirm(__("Remove this row?"), function () {
				var arr = state.doc[childField] || [];
				var i = arr.indexOf(row);
				if (i > -1) arr.splice(i, 1);
				$tr.remove(); state.dirty = true; updateTotals();
			});
		});
		ctrls.push({ row: row, ctrls: rowCtrls, doctype: childDoctype });
		return $tr;
	}

	function displayItemName(row) {
		if (row.item_name) return row.item_name;
		return state.itemDisplay[row.item_code] || row.item_code || "";
	}

	function afterRowEdit(row, childDoctype, ctrls) {
		// auto amount = qty * rate * (1 - discount%) when fields exist
		var has = function (f) { return !!frappe.meta.get_docfield(childDoctype, f); };
		if (has("amount") && has("qty") && has("rate")) {
			var q = parseFloat(row.qty) || 0, r = parseFloat(row.rate) || 0;
			var d = has("discount_percentage") ? (parseFloat(row.discount_percentage) || 0) : 0;
			var amt = Math.round(q * r * (1 - d / 100) * 100) / 100;
			if (Math.abs((parseFloat(row.amount) || 0) - amt) > 0.004) {
				row.amount = amt;
				if (ctrls && ctrls.amount) {
					try { ctrls.amount.set_value(amt); } catch (e) {}
				}
			}
		}
	}

	// ---------- item search ----------
	function attachItemSearch($td, row, $tr, childDoctype, rowCtrls) {
		var readOnly = state.doc && state.doc.docstatus !== 0;
		var $inp = $('<input type="text" class="sis-code-input" placeholder="' + esc(__("Item Code")) + '"'
			+ (readOnly ? " readonly" : "") + ' value="' + esc(row.item_code || "") + '">');
		$td.append($inp);
		if (readOnly) return;

		var hasItemField = !!frappe.meta.get_docfield(childDoctype, "item");
		var $dd = $('<div class="sis-item-dd"></div>').hide().appendTo(document.body);
		var tm = null, selIdx = -1, lastItems = [];

		function place() {
			var r = $inp[0].getBoundingClientRect();
			$dd.css({ top: (r.bottom + 2) + "px", left: r.left + "px", width: Math.max(r.width, 300) + "px" });
		}
		function hide() { $dd.hide(); selIdx = -1; }
		$(window).one("scroll.sisdd resize.sisdd", hide);
		$tr.one("remove", function () { $dd.remove(); $(window).off(".sisdd"); });

		function markSel() {
			var $opts = $dd.find(".sis-item-opt");
			$opts.removeClass("sel");
			if (selIdx >= 0 && selIdx < $opts.length) $opts.eq(selIdx).addClass("sel")[0].scrollIntoView({ block: "nearest" });
		}

		function render(rows, q) {
			$dd.empty(); selIdx = -1; lastItems = rows || [];
			if (!lastItems.length) {
				$dd.append('<div class="sis-item-none">' + esc(__("No matching items")) + "</div>");
			} else {
				lastItems.forEach(function (it) {
					var label = it.item_code + (it.item_name ? " — " + it.item_name : "") + (it.barcode ? " · " + it.barcode : "");
					$('<div class="sis-item-opt"></div>').text(label).data("item", it).appendTo($dd);
				});
			}
			$dd.find(".sis-item-opt").on("mousedown", function (e) {
				e.preventDefault(); hide(); applyItem(row, $tr, childDoctype, rowCtrls, $(this).data("item"));
			});
			place(); $dd.show();
		}

		function loadItems(q) {
			var args = {
				fields: ["name", "item_code", "item_name", "barcode", "stock_uom", "sales_uom",
					"standard_selling_rate", "standard_buying_rate", "description",
					"has_serial_no", "has_batch_no", "default_tax_rule", "is_stock_item"],
				limit_page_length: 20, order_by: "item_code",
			};
			if (q && q.length) {
				args.or_filters = [
					["item_code", "like", "%" + q + "%"],
					["barcode", "like", "%" + q + "%"],
					["name", "like", "%" + q + "%"],
				];
			}
			frappe.db.get_list("Item", args).then(function (rows) { render(rows || [], q); }).catch(function () { hide(); });
		}

		function resolveTyped() {
			var q = $.trim($inp.val());
			if (!q) return;
			frappe.db.get_list("Item", {
				or_filters: [["item_code", "=", q], ["barcode", "=", q], ["name", "=", q]],
				fields: ["name"], limit_page_length: 1,
			}).then(function (rows) {
				if (rows && rows.length) applyItem(row, $tr, childDoctype, rowCtrls, { name: rows[0].name });
				else toast(__("Item not found") + ": " + q, true);
			}).catch(function () {});
		}

		$inp.on("focus click", function () { if (!$dd.is(":visible")) loadItems($.trim($inp.val())); });
		$inp.on("input", function () { clearTimeout(tm); tm = setTimeout(function () { loadItems($.trim($inp.val())); }, 250); });
		$inp.on("blur", function () { setTimeout(hide, 200); });
		$inp.on("keydown", function (e) {
			var n = $dd.find(".sis-item-opt").length;
			if (e.key === "ArrowDown") { e.preventDefault(); if (n) { selIdx = Math.min(selIdx + 1, n - 1); markSel(); } }
			else if (e.key === "ArrowUp") { e.preventDefault(); if (n) { selIdx = Math.max(selIdx - 1, 0); markSel(); } }
			else if (e.key === "Enter") {
				e.preventDefault();
				if (selIdx >= 0 && selIdx < lastItems.length) { hide(); applyItem(row, $tr, childDoctype, rowCtrls, lastItems[selIdx]); }
				else { hide(); resolveTyped(); }
			}
			else if (e.key === "Escape") hide();
		});
	}

	function applyItem(row, $tr, childDoctype, rowCtrls, it) {
		var has = function (f) { return !!frappe.meta.get_docfield(childDoctype, f); };
		// fetch full item meta (typed resolve passes only name)
		var finish = function (m) {
			if (!m) return;
			if (has("item")) row.item = m.name;
			if (has("item_code")) row.item_code = m.item_code || row.item_code;
			if (has("item_name")) row.item_name = m.item_name || "";
			state.itemDisplay[row.item_code || (m.item_code)] = m.item_name || "";
			if (has("description") && m.description) row.description = m.description;
			if (has("uom")) {
				var u = m.sales_uom || m.stock_uom;
				if (u) { row.uom = u; if (rowCtrls.uom) { try { rowCtrls.uom.set_value(u); } catch (e) {} } }
			}
			var rateField = (state.cfg && state.cfg.itemRate) || "standard_selling_rate";
			var rate = m[rateField] || m.standard_selling_rate || m.standard_buying_rate;
			if (has("rate") && rate) {
				row.rate = rate;
				if (rowCtrls.rate) { try { rowCtrls.rate.set_value(rate); } catch (e) {} }
			}
			if (has("tax_rule") && !row.tax_rule && m.default_tax_rule) {
				row.tax_rule = m.default_tax_rule;
				if (rowCtrls.tax_rule) { try { rowCtrls.tax_rule.set_value(m.default_tax_rule); } catch (e) {} }
			}
			row.is_stock_item = m.is_stock_item ? 1 : 0;
			autoStockFlow();
			afterRowEdit(row, childDoctype, rowCtrls);
			state.dirty = true; updateTotals();
			// refresh read-only name cell
			$tr.find("td .ro").each(function () { $(this).text(displayItemName(row)); });
		};
		if (it.item_code) { finish(it); return; }
		frappe.db.get_list("Item", {
			filters: { name: it.name },
			fields: ["name", "item_code", "item_name", "stock_uom", "sales_uom",
				"standard_selling_rate", "standard_buying_rate", "description",
				"has_serial_no", "has_batch_no", "default_tax_rule", "is_stock_item"],
			limit_page_length: 1,
		}).then(function (rows) { finish(rows && rows[0]); }).catch(function () {});
	}

	// ---------- totals ----------
	function updateTotals() {
		var d = state.doc || {};
		var $tot = $page.find(".sis-totals");
		if (!$tot.length) return;
		var cfg = state.cfg || {};
		var totals = cfg.totals || [];
		// live items sum for net-like totals
		var itemsSum = 0, hasAmount = false;
		if (cfg.child) {
			var cd = cfg.child.doctype;
			if (frappe.meta.get_docfield(cd, "amount")) {
				hasAmount = true;
				(d[cfg.child.field] || []).forEach(function (r) { itemsSum += parseFloat(r.amount) || 0; });
			}
		}
		$tot.find(".t-row").each(function () {
			var fn = $(this).data("f");
			var v;
			if (fn === "net_total" && hasAmount) v = Math.round(itemsSum * 100) / 100;
			else v = d[fn];
			$(this).find(".v").html(money(v));
		});
	}

	// ---------- notes ----------
	function renderNotesPanel() {
		var d = state.doc || {};
		var isSaved = d.name && String(d.name).indexOf("new-") !== 0;
		var hasNotes = hasF("general_notes") || hasF("remarks") || true;
		var $w = $('<div class="sis-bottom" style="grid-template-columns:1fr"><div class="sis-notes"><h4>' + esc(__("Notes & Attachments")) + '</h4>');
		if (hasF("general_notes")) {
			$w.append('<textarea id="sis-notes-ta" placeholder="' + esc(__("Notes...")) + '">' + esc(d.general_notes || "") + "</textarea>");
		} else {
			$w.append('<div style="color:#596575;font-size:13px;padding:8px 0">' + esc(__("This document has no notes field.")) + "</div>");
		}
		$w.append('<div class="sis-attach"><div class="sis-attach-head"><span>' + esc(__("Attachments")) + '</span>'
			+ '<button type="button" class="sis-btn" id="sis-upload-btn"' + (isSaved ? "" : " disabled") + ' style="height:34px;padding:0 12px;font-size:12px"><i class="fa fa-upload"></i> ' + esc(__("Upload")) + "</button></div>"
			+ '<div class="sis-attach-list" id="sis-attach-list"></div></div></div></div>');
		var $ta = $w.find("textarea");
		if ($ta.length) {
			$ta.on("change blur", function () {
				state.doc.general_notes = $(this).val();
				state.dirty = true;
			});
		}
		var $fi = $('<input type="file" id="sis-file-input" style="display:none">');
		$w.append($fi);
		$fi.on("change", function () {
			var f = this.files && this.files[0];
			this.value = "";
			if (f) uploadAttachment(f);
		});
		$w.find("#sis-upload-btn").on("click", function () { $fi.trigger("click"); });
		loadAttachments($w.find("#sis-attach-list"));
		return $w;
	}

	function loadAttachments($list) {
		var d = state.doc || {};
		if (!d.name || String(d.name).indexOf("new-") === 0) {
			$list.html('<span style="color:#596575;font-size:12px">' + esc(__("Save first")) + "</span>");
			return;
		}
		frappe.db.get_list("File", {
			filters: { attached_to_doctype: state.doctype, attached_to_name: d.name },
			fields: ["name", "file_name", "file_url"], limit_page_length: 100,
		}).then(function (rows) {
			$list.empty();
			if (!rows || !rows.length) {
				$list.append('<span style="color:#596575;font-size:12px">' + esc(__("No attachments")) + "</span>");
				return;
			}
			rows.forEach(function (r) {
				$list.append('<a class="sis-attach-item" href="' + esc(r.file_url) + '" target="_blank"><i class="fa fa-paperclip"></i> ' + esc(r.file_name || r.name) + "</a>");
			});
		}).catch(function () {});
	}

	function uploadAttachment(file) {
		var d = state.doc || {};
		if (!d.name || String(d.name).indexOf("new-") === 0) { toast(__("Save first"), true); return; }
		var fd = new FormData();
		fd.append("file", file, file.name);
		fd.append("doctype", state.doctype);
		fd.append("docname", d.name);
		fd.append("is_private", "0");
		fd.append("folder", "Home");
		fetch("/api/method/frappe.handler.upload_file", {
			method: "POST", credentials: "same-origin",
			headers: { "X-Frappe-CSRF-Token": frappe.csrf_token || "" },
			body: fd,
		}).then(function (r) { return r.json(); }).then(function (res) {
			if (res && res.exc) { toast(__("Upload failed"), true); return; }
			toast(__("Uploaded"));
			loadAttachments($("#sis-attach-list"));
		}).catch(function () { toast(__("Upload failed"), true); });
	}

	// ---------- review ----------
	function renderReviewPanel() {
		var d = state.doc || {};
		var $w = $('<div class="sis-group"><h4>' + esc(__("Review & Approval")) + "</h4>"
			+ '<div class="sis-field"><span class="lbl">' + esc(__("Document")) + "</span><div>" + esc(d.name || "—") + "</div></div>"
			+ '<div class="sis-field"><span class="lbl">' + esc(__("Status")) + "</span><div>" + esc(d.docstatus === 1 ? __("Submitted") : d.docstatus === 2 ? __("Cancelled") : __("Draft")) + "</div></div>");
		if (hasF("workflow_state")) {
			$w.append('<div class="sis-field"><span class="lbl">' + esc(__("Workflow State")) + "</span><div>" + fmt(d.workflow_state) + "</div></div>");
		}
		if (hasF("outstanding_amount")) {
			$w.append('<div class="sis-field"><span class="lbl">' + esc(__("Outstanding")) + "</span><div>" + money(d.outstanding_amount) + "</div></div>");
		}
		if (hasF("amended_from") && d.amended_from) {
			$w.append('<div class="sis-field"><span class="lbl">' + esc(__("Amended From")) + "</span><div>" + fmt(d.amended_from) + "</div></div>");
		}
		if (hasF("base_grand_total") && d.base_grand_total) {
			$w.append('<div class="sis-field"><span class="lbl">' + esc(__("Grand Total (company currency)")) + "</span><div>" + money(d.base_grand_total) + "</div></div>");
		}
		$w.append("</div>");
		return $w;
	}

	// ---------- bottom / status ----------
	function renderBottom() {
		var d = state.doc || {};
		var cfg = state.cfg || {};
		var $bot = $('<div class="sis-bottom"></div>');
		var $tot = $('<div class="sis-totals"></div>');
		(cfg.totals || []).forEach(function (fn) {
			var df = frappe.meta.get_docfield(state.doctype, fn);
			var label = df ? df.label : fn;
			$tot.append('<div class="t-row' + (fn === (cfg.totals[cfg.totals.length - 1]) ? " t-grand" : "") + '" data-f="' + esc(fn) + '"><span>' + esc(label) + '</span><span class="v">' + money(d[fn]) + "</span></div>");
		});
		$bot.append($tot);
		var $notes = $('<div class="sis-notes"><h4>' + esc(__("Notes & Details")) + '</h4><textarea readonly>' + esc(d.general_notes || "") + "</textarea></div>");
		$bot.append($notes);
		$page.find(".sis-body").append($bot);
		updateTotals();
	}

	function renderStatusBar() {
		var d = state.doc || {};
		var dirty = state.dirty;
		var $s = $('<div class="sis-statusbar"><div class="sis-status-right">'
			+ '<span>' + esc(__("Company")) + ': <b>' + fmt(d.company) + "</b></span>"
			+ '<span>' + esc(__("Branch")) + ': <b>' + fmt(d.branch) + "</b></span>"
			+ '<span>' + esc(__("Activity")) + ': <b>' + fmt(d.activity) + "</b></span>"
			+ '<span>' + esc(__("Currency")) + ': <b>' + fmt(d.currency) + "</b></span></div>"
			+ '<div class="sis-status-left"><span class="sis-dot"></span><span>' + esc(dirty ? __("Modified") : __("Saved")) + "</span></div></div>");
		$page.append($s);
	}

	// ---------- print / send / preview ----------
	// Approved print format per doctype: "ERPGENEX Default - X" → "Omnexa
	// Universal - X" → "Standard". Resolved server-side, cached.
	var _pfCache = {};
	function printFormat() {
		var dt = state.doctype;
		if (!_pfCache[dt]) {
			_pfCache[dt] = frappe.xcall(
				"omnexa_accounting.utils.party_search.get_print_format", { doctype: dt }
			).then(function (r) { return (r && r.message) || "Standard"; })
			.catch(function () { return "Standard"; });
		}
		return _pfCache[dt];
	}
	function previewDoc() {
		var d = state.doc || {};
		if (!d.name) { toast(__("Save first"), true); return; }
		printFormat().then(function (fmt) {
			window.open("/printview?doctype=" + encodeURIComponent(state.doctype) + "&name=" + encodeURIComponent(d.name) + "&format=" + encodeURIComponent(fmt) + "&_lang=ar", "_blank");
		});
	}
	function printDoc() {
		var d = state.doc || {};
		if (!d.name) { toast(__("Save first"), true); return; }
		printFormat().then(function (fmt) {
			window.open("/api/method/frappe.utils.print_format.download_pdf?doctype="
				+ encodeURIComponent(state.doctype) + "&name=" + encodeURIComponent(d.name)
				+ "&format=" + encodeURIComponent(fmt) + "&no_letterhead=0&_lang=ar", "_blank");
		});
	}
	function sendDoc() {
		var d = state.doc || {};
		if (!d.name) { toast(__("Save first"), true); return; }
		frappe.xcall("frappe.core.doctype.communication.email.make", {
			doctype: state.doctype, name: d.name,
			subject: state.doctype + " " + d.name,
			content: "",
		}).then(function (r) {
			if (r && r.name) {
				toast(__("Email draft opened"));
				frappe.set_route("Form", "Communication", r.name);
			} else {
				toast(__("Email created"));
			}
		}).catch(function (e) {
			var msg = (e && e.message) ? e.message : __("Send failed");
			try {
				if (e && e._server_messages) {
					var raw = JSON.parse(e._server_messages);
					if (raw && raw.length) msg = JSON.parse(raw[0]).message || msg;
				}
			} catch (_) {}
			toast(msg, true);
		});
	}

	boot();
};
