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
	var state = { doc: null, controls: {}, itemControls: [], activeTab: "details", dirty: false, allowedActivities: null, userDisabledStock: false };

	var TABS = [
		["details", __("Invoice Details"), "fa-file-text-o"],
		["financial", __("Financial"), "fa-money"],
		["shipping", __("Shipping & Delivery"), "fa-truck"],
		["notes", __("Notes & Attachments"), "fa-sticky-note-o"],
		["review", __("Review & Approval"), "fa-check-circle-o"],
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
		return p.then(function (doc) {
			state.doc = doc;
			state.dirty = false;
			state.userDisabledStock = false;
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

	// Top-bar context: company -> branch -> activity (via Branch Activity),
	// currency defaults to the company default currency.
	function applyContextDefaults(doc) {
		var ctx = (frappe.boot && frappe.boot.omnexa_view_context) || {};
		var today = frappe.datetime.get_today();
		if (!doc.posting_date) doc.posting_date = today;
		if (!doc.due_date) doc.due_date = today;
		// context fields are always pinned to the top-bar selection
		var comp = ctxCompany();
		if (comp && (!doc.company || isNewDoc(doc))) doc.company = comp;
		if (ctx.branch) doc.branch = ctx.branch;
		if (ctx.selected_activity) doc.activity = ctx.selected_activity;
		return loadAllowedActivities(doc.branch || null, doc.company || ctx.company || null)
			.then(function () {
				var allowed = state.allowedActivities;
				var isValid = function (a) {
					return !!a && (!allowed || allowed.indexOf(a) >= 0);
				};
				if (!isValid(doc.activity)) {
					doc.activity = isValid(ctx.selected_activity)
						? ctx.selected_activity
						: (allowed && allowed.length ? allowed[0] : null);
				}
				return ensureCurrency(doc, false).then(function () {
					return ensureDefaultWarehouse(doc);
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

	// New invoices get the company default warehouse up-front so Update Stock
	// can be enabled automatically as soon as a stock item is added.
	function ensureDefaultWarehouse(doc) {
		if (doc.set_warehouse || !isNewDoc(doc)) return Promise.resolve();
		var company = doc.company || ctxCompany();
		if (!company) return Promise.resolve();
		return defaultWarehouse(company).then(function (wh) {
			if (wh) doc.set_warehouse = wh;
		});
	}

	// Automatic stock flow: stock item + warehouse + no DN/POS/return →
	// Update Stock on, so submit posts the Stock Entry without manual steps.
	function autoStockFlow() {
		var doc = state.doc;
		if (!doc || state.userDisabledStock) return;
		var items = doc.items || [];
		var hasStock = items.some(function (r) { return r.is_stock_item || r.has_serial; });
		if (!hasStock || doc.delivery_note || doc.is_pos || doc.is_return) return;
		var company = doc.company || ctxCompany();
		if (!doc.set_warehouse) {
			defaultWarehouse(company).then(function (wh) {
				if (!wh || !state.doc) return;
				state.doc.set_warehouse = wh;
				setCtrlVal(state.controls.set_warehouse && state.controls.set_warehouse.ctrl, wh);
				autoStockFlow();
			});
			return;
		}
		if (!doc.update_stock) {
			doc.update_stock = 1;
			var c = state.controls.update_stock;
			if (c && c.ctrl) { try { c.ctrl.set_value(1); } catch (e) {} }
			state.dirty = true;
		}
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

	// Currency defaults to the company default ONLY when empty — a saved or
	// user-picked currency is never overwritten. companyCurrency is cached for
	// the currency-change handler.
	function ensureCurrency(doc, force) {
		var company = doc.company || ctxCompany();
		if (!company) return Promise.resolve();
		var cacheCompany = function () {
			if (state.companyCurrency) return Promise.resolve();
			return frappe.db.get_value("Company", company, "default_currency").then(function (r) {
				state.companyCurrency = r && r.message ? r.message.default_currency : null;
			}).catch(function () {});
		};
		if (!force && doc.currency) return cacheCompany();
		return frappe.db.get_value("Company", company, "default_currency").then(function (r) {
			if (r && r.message && r.message.default_currency) {
				state.companyCurrency = r.message.default_currency;
				if (!doc.currency || force) doc.currency = r.message.default_currency;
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

	// Currency is free to change: same as company -> rate 1; foreign -> auto-fill
	// from Currency Exchange Rate, else 0 so the user enters it manually.
	function onCurrencyChange(val) {
		onFieldChange("currency")(val);
		var doc = state.doc;
		if (!doc) return;
		var company = doc.company || ctxCompany();
		if (!company) return;
		companyCurrencyP(company).then(function (compCurr) {
			if (!val || val === compCurr) {
				doc.conversion_rate = 1;
				var c = state.controls.conversion_rate;
				if (c && c.ctrl) { try { c.ctrl.set_value(1); } catch (e) {} }
				state.dirty = true;
				return;
			}
			frappe.xcall("omnexa_accounting.api.get_exchange_rate", {
				company: company,
				from_currency: val,
				to_currency: compCurr || "",
				exchange_date: doc.posting_date || frappe.datetime.get_today(),
			}).then(function (r) {
				var rate = r && r.message ? r.message.exchange_rate : null;
				doc.conversion_rate = (rate === null || rate === undefined) ? 0 : rate;
				var c = state.controls.conversion_rate;
				if (c && c.ctrl) { try { c.ctrl.set_value(doc.conversion_rate); } catch (e) {} }
				state.dirty = true;
				if (rate === null || rate === undefined) {
					toast(__("No exchange rate for {0} → {1}; enter Conversion Rate manually", [val, compCurr || "company currency"]), true);
				}
			}).catch(function () {});
		});
	}

	function refreshActivitiesForBranch(branch) {
		var company = (state.doc && state.doc.company) || ctxCompany();
		loadAllowedActivities(branch || null, company).then(function () {
			if (state.doc && state.doc.activity && state.allowedActivities
				&& state.allowedActivities.indexOf(state.doc.activity) < 0) {
				state.doc.activity = null;
				var c = state.controls.activity;
				if (c && c.ctrl && c.ctrl.set_value) { try { c.ctrl.set_value(""); } catch (e) {} }
				toast(__("Activity is not assigned to the selected Branch"), true);
			}
		});
	}

	function activityQuery() {
		if (state.allowedActivities) {
			return { filters: { name: ["in", state.allowedActivities.length ? state.allowedActivities : ["__none__"]], is_system: 0 } };
		}
		return { filters: { is_system: 0 } };
	}

	function projectQuery() {
		// Projects are scope-filtered: company + branch + activity (+customer).
		var f = {};
		if (state.doc) {
			if (state.doc.customer) f.customer = state.doc.customer;
			if (state.doc.company) f.company = state.doc.company;
			if (state.doc.branch) f.branch = state.doc.branch;
			if (state.doc.activity) f.activity = state.doc.activity;
		}
		return { filters: f };
	}

	function warehouseQuery() {
		var f = { is_group: 0 };
		if (state.doc && state.doc.company) f.company = state.doc.company;
		return { filters: f };
	}

	function validateProject(v) {
		if (!v || !state.doc) return;
		frappe.db.get_value("Project", v, ["customer", "company"]).then(function (r) {
			if (!r || !r.message) return;
			var m = r.message, bad = false;
			if (state.doc.customer && m.customer && m.customer !== state.doc.customer) bad = true;
			if (state.doc.company && m.company && m.company !== state.doc.company) bad = true;
			if (bad) {
				toast(__("Project does not belong to the selected Customer/Company"), true);
				state.doc.project = null;
				var c = state.controls.project;
				if (c && c.ctrl && c.ctrl.set_value) { try { c.ctrl.set_value(""); } catch (e) {} }
			}
		}).catch(function () {});
	}

	function validateWarehouse(v) {
		if (!v || !state.doc) return;
		frappe.db.get_value("Warehouse", v, ["company", "branch", "is_group"]).then(function (r) {
			if (!r || !r.message) return;
			var m = r.message, bad = !!m.is_group;
			if (state.doc.company && m.company && m.company !== state.doc.company) bad = true;
			if (state.doc.branch && m.branch && m.branch !== state.doc.branch) bad = true;
			if (bad) {
				toast(__("Warehouse is not valid for the selected Company/Branch"), true);
				state.doc.set_warehouse = null;
				var c = state.controls.set_warehouse;
				if (c && c.ctrl && c.ctrl.set_value) { try { c.ctrl.set_value(""); } catch (e) {} }
			}
		}).catch(function () {});
	}

	var _saving = false, _saveQueued = false, _queuedSubmit = false;
	function saveDoc(submit) {
		var doc = state.doc;
		if (!doc) { toast(__("No document"), true); return; }
		if (doc.docstatus === 1 || doc.docstatus === 2) return;
		// autosave/manual save overlap -> queue instead of racing on `modified`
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
			// refresh the concurrency timestamp immediately so any queued
			// autosave sends the latest `modified`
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
		var $work = $('<div class="sis-work"></div>');
		$page.append($work);
		state.$work = $work;
		renderBody($work);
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
		$h.append('<div class="sis-title"><i class="fa fa-file-text-o"></i> ' + esc(__("Sales Invoice")) + ' <small style="font-size:14px;color:#596575;font-weight:400">' + esc(title) + "</small></div>");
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
		renderBody(state.$work);
		renderBottom();
	}

	function bindSelect(parent, fieldname, label, doctype, onChange, filters) {
		var wrap = $('<div class="sis-field"></div>');
		var sel = $('<select class="sis-sel"><option value="">' + esc(label) + '</option></select>');
		wrap.append(sel); parent.append(wrap);
		state.controls[fieldname] = { get_value: function(){ return sel.val() || null; } };
		var q = { fields: ["name", "branch_name"], limit_page_length: 500, order_by: "name" };
		if (doctype !== "Branch") delete q.fields[1];
		if (filters) q.filters = filters;
		frappe.db.get_list(doctype, q)
			.then(function (r) {
				(r || []).forEach(function (x) {
					var txt = (doctype === "Branch" && x.branch_name) ? x.branch_name + " (" + x.name + ")" : x.name;
					sel.append('<option value="' + esc(x.name) + '">' + esc(txt) + "</option>");
				});
				if (state.doc && state.doc[fieldname] && !sel.find('option[value="' + state.doc[fieldname] + '"]').length) {
					sel.append('<option value="' + esc(state.doc[fieldname]) + '">' + esc(state.doc[fieldname]) + "</option>");
				}
				if (state.doc && state.doc[fieldname]) sel.val(state.doc[fieldname]);
			});
		sel.on("change", function () { onChange(sel.val() || null); });
	}

	var PAYMENT_TERMS = [
		"Due on Receipt", "Cash on Delivery", "Net 7", "Net 15", "Net 30",
		"Net 45", "Net 60", "Net 90", "50% Advance", "Monthly Installments",
	];

	function bindTermsSelect(parent) {
		var wrap = $('<div class="sis-field"></div>');
		var sel = $('<select class="sis-sel"><option value="">' + esc(__("Payment Terms")) + '</option></select>');
		PAYMENT_TERMS.forEach(function (t) {
			sel.append('<option value="' + esc(t) + '">' + esc(t) + "</option>");
		});
		wrap.append(sel); parent.append(wrap);
		state.controls.payment_terms_text = { get_value: function () { return sel.val() || null; } };
		if (state.doc && state.doc.payment_terms_text) {
			if (!sel.find('option[value="' + state.doc.payment_terms_text + '"]').length) {
				sel.append('<option value="' + esc(state.doc.payment_terms_text) + '">' + esc(state.doc.payment_terms_text) + "</option>");
			}
			sel.val(state.doc.payment_terms_text);
		}
		sel.on("change", function () { onFieldChange("payment_terms_text")(sel.val() || null); });
	}

	// Customers are company-wide: the picker searches across ALL branches and
	// activities of the company (only Projects are branch/activity-scoped).
	function bindCustomerField(parent) {
		var wrap = $('<div class="sis-field"></div>');
		var $inp = $('<input type="text" class="sis-cust-input" placeholder="' + esc(__("Customer")) + ' *"' +
			((state.doc && state.doc.docstatus !== 0) ? " readonly" : "") + ">");
		wrap.append($inp); parent.append(wrap);
		state.controls.customer = {
			get_value: function () { return state.doc ? state.doc.customer : null; },
			set_label: function (t) { $inp.val(t || ""); },
		};
		if (state.doc && state.doc.customer) {
			frappe.db.get_value("Customer", state.doc.customer, "customer_name").then(function (r) {
				$inp.val((r && r.message && r.message.customer_name) || state.doc.customer);
			});
		}

		var $dd = $('<div class="sis-item-dd sis-cust-dd"></div>').hide().appendTo(document.body);
		var tm = null, selIdx = -1, lastRows = [];
		function company() { return (state.doc && state.doc.company) || ctxCompany() || ""; }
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
			state.doc.customer = row.name;
			state.dirty = true;
			$inp.val(row.customer_name || row.name);
			onFieldChange("customer")(row.name);
			if (state.doc.project) validateProject(state.doc.project);
			toast(__("Customer") + ": " + (row.customer_name || row.name));
		}

		function render(rows) {
			$dd.empty(); selIdx = -1; lastRows = rows || [];
			if (!lastRows.length) {
				$dd.append('<div class="sis-item-none">' + esc(__("No matching customers")) + "</div>");
			} else {
				lastRows.forEach(function (c) {
					$('<div class="sis-item-opt"></div>')
						.text((c.customer_name || c.name) + " — " + c.name + (c.customer_type ? " · " + c.customer_type : ""))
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
			if (!company()) { $dd.hide(); return; }
			frappe.xcall("omnexa_accounting.utils.party_search.search_customers", {
				company: company(), txt: q || "", page_length: 20,
			}).then(render).catch(function () { hide(); });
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

	function renderBody($parent) {
		var $b = $('<div class="sis-body"></div>');
		($parent || $page).append($b);

		if (state.activeTab === "details") {
			var $cols = $('<div class="sis-cols"></div>');
			// col1 (right in RTL): invoice no, date, customer, currency
			var $g1 = $('<div class="sis-group"><h4>' + esc(__("Invoice")) + "</h4></div>");
			bindCtrl("posting_date", $g1, { onchange: onFieldChange("posting_date") });
			bindCtrl("due_date", $g1, { onchange: onFieldChange("due_date") });
			bindCustomerField($g1);
			bindCtrl("currency", $g1, { onchange: onCurrencyChange });
			bindCtrl("conversion_rate", $g1, { onchange: onFieldChange("conversion_rate") });
			// col2: project, warehouse, stock flow (branch/activity auto-fixed)
			var $g2 = $('<div class="sis-group"><h4>' + esc(__("Project, Warehouse & Stock")) + "</h4></div>");
			bindCtrl("project", $g2, { editable: true, query: projectQuery, onchange: function (v) { onFieldChange("project")(v); validateProject(v); } });
			bindCtrl("set_warehouse", $g2, { query: warehouseQuery, onchange: function (v) { onFieldChange("set_warehouse")(v); validateWarehouse(v); autoStockFlow(); } });
			bindCtrl("update_stock", $g2, { onchange: function (v) { if (!v) state.userDisabledStock = true; onFieldChange("update_stock")(v); } });
			bindCtrl("delivery_note", $g2, { onchange: function (v) { if (v) state.userDisabledStock = true; onFieldChange("delivery_note")(v); autoStockFlow(); } });
			bindCtrl("is_pos", $g2, { onchange: function (v) { if (v) state.userDisabledStock = true; onFieldChange("is_pos")(v); autoStockFlow(); } });
			// col3: payment method, terms, notes
			var $g3 = $('<div class="sis-group"><h4>' + esc(__("Payment & Notes")) + "</h4></div>");
			bindCtrl("payment_mode", $g3, { onchange: onFieldChange("payment_mode") });
			bindTermsSelect($g3);
			bindCtrl("general_notes", $g3, { onchange: onFieldChange("general_notes") });
			$cols.append($g1, $g2, $g3);
			$b.append($cols);
			renderItemsGrid($b);
			renderChargesGrid($b);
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
		var TOTAL_AFFECTING = { tax_rate: 1, invoice_tax_amount: 1, shipping_cost: 1, default_tax_rule: 1 };
		var map = {
			payment_schedule: ["payment_schedule"],
			tax_shipping_section: ["default_tax_rule", "tax_category", "tax_rate", "tax_amount_manual", "invoice_tax_amount", "shipping_cost", "tax_breakdown_summary"],
			pos_section: ["shipment_record", "shipment_carrier", "posting_stock_entry"],
		};
		(map[sectionField] || []).forEach(function (fn) {
			bindCtrl(fn, $wrap, {
				onchange: function (v) {
					onFieldChange(fn)(v);
					if (TOTAL_AFFECTING[fn]) updateTotals();
				},
			});
		});
		return $wrap;
	}

	function renderNotesPanel() {
		var d = state.doc || {};
		var isSaved = d.name && String(d.name).indexOf("new-") !== 0;
		var $w = $('<div class="sis-bottom" style="grid-template-columns:1fr"><div class="sis-notes"><h4>' + esc(__("Notes & Attachments")) + '</h4><textarea id="sis-notes-ta" placeholder="' + esc(__("Notes...")) + '">' + esc(d.general_notes || "") + "</textarea>"
			+ '<div class="sis-attach"><div class="sis-attach-head"><span>' + esc(__("Attachments")) + '</span>'
			+ '<button type="button" class="sis-btn" id="sis-upload-btn"' + (isSaved ? "" : " disabled") + ' style="height:34px;padding:0 12px;font-size:12px"><i class="fa fa-upload"></i> ' + esc(__("Upload")) + "</button></div>"
			+ '<div class="sis-attach-list" id="sis-attach-list"></div></div></div></div>');
		$w.find("textarea").on("change blur", function () {
			state.doc.general_notes = $(this).val();
			state.dirty = true; scheduleSave();
		});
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
			filters: { attached_to_doctype: "Sales Invoice", attached_to_name: d.name },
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
		fd.append("doctype", "Sales Invoice");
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

	function renderReviewPanel() {
		var d = state.doc || {};
		var $w = $('<div class="sis-group"><h4>' + esc(__("Review & Approval")) + "</h4>"
			+ '<div class="sis-field"><span class="lbl">' + esc(__("Document")) + "</span><div>" + esc(d.name || "—") + "</div></div>"
			+ '<div class="sis-field"><span class="lbl">' + esc(__("Status")) + "</span><div>" + esc(d.docstatus === 1 ? __("Submitted") : d.docstatus === 2 ? __("Cancelled") : __("Draft")) + "</div></div>"
			+ '<div class="sis-field"><span class="lbl">' + esc(__("Workflow State")) + "</span><div>" + fmt(d.workflow_state) + "</div></div>"
			+ '<div class="sis-field"><span class="lbl">' + esc(__("Outstanding")) + "</span><div>" + money(d.outstanding_amount) + "</div></div></div>");
		var stockItems = (d.items || []).filter(function (r) { return r.is_stock_item || r.has_serial; });
		if (stockItems.length && !d.update_stock && !d.delivery_note && !d.is_pos) {
			$w.append('<div class="sis-field" style="border:1px solid #e0a800;background:#fff8e6;padding:8px 10px;border-radius:6px">'
				+ '<i class="fa fa-exclamation-triangle" style="color:#b8860b"></i> '
				+ esc(__("Stock items detected: enable Update Stock + Set Warehouse (Details tab), link a Delivery Note, or mark Is POS — otherwise submit will fail the IFRS 15 control."))
				+ "</div>");
		}
		if (stockItems.length && d.update_stock && !d.set_warehouse) {
			$w.append('<div class="sis-field" style="border:1px solid #c0392b;background:#fdecea;padding:8px 10px;border-radius:6px">'
				+ '<i class="fa fa-exclamation-circle" style="color:#c0392b"></i> '
				+ esc(__("Update Stock is enabled but Set Warehouse is empty — stock will NOT move. Pick a warehouse in the Details tab."))
				+ "</div>");
		}
		return $w;
	}

	// ---------- items grid ----------
	// column order: # | Item Code | Item | Description | UOM | Unit Price | Disc % | Qty | Tax | Amount | Serial & Warranty | Delete
	var ITEM_HEADERS = [
		[__("Item Code"), ""], [__("Item"), ""], [__("Description"), ""], [__("UOM"), "110px"],
		[__("Unit Price"), "120px"], [__("Disc %"), "90px"], [__("Qty"), "90px"], [__("Tax"), "110px"],
		[__("Amount"), "160px"], [__("Serial & Warranty"), "80px"],
	];

	function renderItemsGrid($b) {
		var d = state.doc || {};
		var items = d.items || [];
		var $wrap = $('<div class="sis-grid-wrap"><div class="sis-grid-scroll"><table class="sis-grid"><thead><tr>'
			+ "<th style='width:36px'>#</th>"
			+ ITEM_HEADERS.map(function (h) { return "<th" + (h[1] ? " style='width:" + h[1] + ";min-width:" + h[1] + "'" : "") + ">" + esc(h[0]) + "</th>"; }).join("")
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
			updateTotals();
		});
		// warm the tax-rule cache, then refresh per-row tax badges + totals
		taxRulesCache().then(function () {
			state.itemControls.forEach(function (ic) { refreshRowTax(ic.row, ic.ctrls); });
			updateTotals();
		});
	}

	function buildItemRow(row, idx) {
		var readOnly = state.doc && state.doc.docstatus !== 0;
		var $tr = $('<tr data-idx="' + idx + '"><td class="num">' + (idx + 1) + "</td>"
			+ "<td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td>"
			+ '<td class="del"><i class="fa fa-trash"></i></td></tr>');
		var cells = $tr.children("td");
		var ctrls = {};

		function cellCtrl(dfname, tdIdx, val, onch, extra) {
			var df = frappe.meta.get_docfield("Sales Invoice Item", dfname);
			var c = frappe.ui.form.make_control({
				df: $.extend({}, df, { hidden: 0, read_only: readOnly || (extra && extra.ro), label: "" }),
				parent: cells.eq(tdIdx), render_input: true, only_input: true,
			});
			c.frm = { doc: state.doc || {}, doctype: "Sales Invoice", child_doctype: "Sales Invoice Item" };
			try { c.set_value(val); } catch (e) {}
			if (onch && c.$input) c.$input.on("change blur", function () { onch(c.get_value()); });
			return c;
		}

		// --- col 1: item code with search (code / barcode / name) ---
		var $codeCell = cells.eq(1);
		var $codeInp = $('<input type="text" class="sis-code-input" placeholder="' + esc(__("Item Code")) + '"' + (readOnly ? " readonly" : "") + ' value="' + esc(row.item_code || "") + '">');
		$codeCell.append($codeInp);
		attachItemSearch($codeInp, row, $tr, ctrls);

		// --- col 2: item name (display) ---
		var $nameCell = cells.eq(2);
		$nameCell.html('<span class="ro">' + esc(row.item_name || "") + "</span>");

		// --- col 3: description (editable) ---
		var $descInp = $('<input type="text" class="sis-desc-input" placeholder="' + esc(__("Description")) + '"' + (readOnly ? " readonly" : "") + ' value="' + esc(row.description || "") + '">');
		cells.eq(3).append($descInp);
		$descInp.on("change blur", function () {
			row.description = $descInp.val();
			state.dirty = true; scheduleSave();
		});

		// --- cols 4-9: uom, rate, disc, qty, tax rule, amount ---
		ctrls.uom  = cellCtrl("uom", 4, row.uom, function (v) { row.uom = v; state.dirty = true; scheduleSave(); });
		var $uomTd = cells.eq(4);
		$uomTd.addClass("has-clear");
		var $uomX = $('<span class="sis-clear-x" title="' + esc(__("Clear")) + '">×</span>');
		$uomTd.append($uomX);
		$uomX.on("click", function () {
			row.uom = null;
			try { ctrls.uom.set_value(""); } catch (e) {}
			if (ctrls.uom.$input) ctrls.uom.$input.val("");
			state.dirty = true; scheduleSave(); updateTotals();
		});
		ctrls.rate = cellCtrl("rate", 5, row.rate, function (v) { row.rate = v; recalcAmount(row, ctrls); state.dirty = true; scheduleSave(); });
		ctrls.disc = cellCtrl("discount_percentage", 6, row.discount_percentage, function (v) { row.discount_percentage = v; recalcAmount(row, ctrls); state.dirty = true; scheduleSave(); });
		ctrls.qty  = cellCtrl("qty", 7, row.qty, function (v) { row.qty = v; recalcAmount(row, ctrls); state.dirty = true; scheduleSave(); });
		ctrls.tax  = cellCtrl("tax_rule", 8, row.tax_rule, function (v) {
			row.tax_rule = v; refreshRowTax(row, ctrls); state.dirty = true; scheduleSave(); updateTotals();
		});
		ctrls.amt  = cellCtrl("amount", 9, row.amount, null, { ro: true });
		// per-row tax badge under the amount
		cells.eq(9).append('<div class="sis-row-tax" style="display:none"></div>');
		refreshRowTax(row, ctrls);

		// --- col 9: serial & warranty icon (serialized items only) ---
		state.itemControls.push({ row: row, ctrls: ctrls });
		renderSerialCell(row, $tr);

		loadItemMeta(row, $tr, ctrls);

		$tr.find(".del").on("click", function () {
			if (readOnly) return;
			frappe.confirm(__("Remove this item?"), function () {
				var arr = state.doc.items || [];
				var i = arr.indexOf(row);
				if (i > -1) arr.splice(i, 1);
				$tr.remove(); scheduleSave(); updateTotals();
			});
		});
		return $tr;
	}

	function setCtrlVal(ctrl, val) {
		if (!ctrl) return;
		try { ctrl.set_value(val); } catch (e) {}
		if (ctrl.$input && val !== null && val !== undefined && val !== "") {
			var disp = val;
			try {
				var f = frappe.format(val, { fieldtype: "Currency" });
				disp = frappe.utils.strip_html ? frappe.utils.strip_html(f) : String(f).replace(/<[^>]*>/g, "");
			} catch (e) {}
			ctrl.$input.val(disp);
		}
	}

	// ---------- tax estimation (live, mirrors server _set_amounts) ----------
	function taxRulesCache() {
		if (state.taxRules) return Promise.resolve(state.taxRules);
		if (state._taxRulesP) return state._taxRulesP;
		state._taxRulesP = frappe.db.get_list("Tax Rule", {
			fields: ["name", "rate", "tax_type"], limit_page_length: 200,
		}).then(function (rows) {
			var m = {};
			(rows || []).forEach(function (r) { m[r.name] = r; });
			state.taxRules = m;
			return m;
		}).catch(function () { state.taxRules = {}; return {}; });
		return state._taxRulesP;
	}

	function rowLineNet(row) {
		var q = parseFloat(row.qty) || 0, rate = parseFloat(row.rate) || 0, d = parseFloat(row.discount_percentage) || 0;
		return q * rate * (1 - d / 100);
	}

	function ruleRate(ruleName) {
		var r = state.taxRules && state.taxRules[ruleName];
		return r && r.tax_type === "standard" ? (parseFloat(r.rate) || 0) : 0;
	}

	// row.tax_rule wins; otherwise the invoice default_tax_rule applies (server logic)
	function rowTaxRuleName(row) {
		return (row && row.tax_rule) || (state.doc && state.doc.default_tax_rule) || null;
	}

	function itemTaxEst(row) {
		var rule = rowTaxRuleName(row);
		return rule ? rowLineNet(row) * ruleRate(rule) / 100 : 0;
	}

	function chargeTaxEst(c) {
		return c && c.tax_rule ? (parseFloat(c.amount) || 0) * ruleRate(c.tax_rule) / 100 : 0;
	}

	function rowTaxBadge(ctrls) {
		return ctrls && ctrls.amt && ctrls.amt.$wrapper
			? ctrls.amt.$wrapper.closest("td").find(".sis-row-tax") : $(".sis-row-tax-none");
	}

	function refreshRowTax(row, ctrls) {
		var $b = rowTaxBadge(ctrls);
		if (!$b || !$b.length) return;
		var amt = itemTaxEst(row);
		if (amt > 0.004) {
			$b.text("+" + money(amt)).show();
		} else {
			$b.hide();
		}
	}

	function recalcAmount(row, ctrls) {
		var qty = parseFloat(row.qty) || 0;
		var rate = parseFloat(row.rate) || 0;
		var disc = parseFloat(row.discount_percentage) || 0;
		var amt = Math.round(qty * rate * (1 - disc / 100) * 100) / 100;
		row.amount = amt;
		setCtrlVal(ctrls && ctrls.amt, amt);
		refreshRowTax(row, ctrls);
		updateTotals();
	}

	// live totals panel — computes from item/charge rows without waiting for save
	function updateTotals() {
		var items = (state.doc && state.doc.items) || [];
		var charges = (state.doc && state.doc.charges) || [];
		var disc = 0, itemsNet = 0, tax = 0;
		items.forEach(function (r) {
			var line = (parseFloat(r.qty) || 0) * (parseFloat(r.rate) || 0);
			var d = parseFloat(r.discount_percentage) || 0;
			disc += line * d / 100;
			itemsNet += rowLineNet(r);
			tax += itemTaxEst(r);
		});
		var chargesNet = 0;
		charges.forEach(function (c) {
			chargesNet += parseFloat(c.amount) || 0;
			tax += chargeTaxEst(c);
		});
		var d = state.doc || {};
		var shipping = parseFloat(d.shipping_cost) || 0;
		var invoiceTax = parseFloat(d.invoice_tax_amount) || 0;
		tax += invoiceTax;
		// manual percent tax — server applies it on items net only, and only
		// when no default_tax_rule is set
		if (!d.default_tax_rule && parseFloat(d.tax_rate)) {
			tax += itemsNet * parseFloat(d.tax_rate) / 100;
		}
		var net = itemsNet + chargesNet + shipping;
		var rnd = function (v) { return Math.round(v * 100) / 100; };
		disc = rnd(disc); net = rnd(net); tax = rnd(tax);
		var grand = rnd(net + tax);
		var $tot = $page.find(".sis-totals");
		if (!$tot.length) return;
		$tot.find('[data-t="discount"] .v').html(money(disc));
		$tot.find('[data-t="charges"] .v').html(money(rnd(chargesNet)));
		$tot.find('[data-t="net"] .v').html(money(net));
		$tot.find('[data-t="tax"] .v').html(money(tax));
		$tot.find('[data-t="grand"] .v').html(money(grand));
	}

	// item code cell: full dropdown — browse, live search (code/barcode/name),
	// keyboard nav, and quick-create new Item
	function attachItemSearch($inp, row, $tr, ctrls) {
		if (state.doc && state.doc.docstatus !== 0) return;
		var $dd = $('<div class="sis-item-dd"></div>').hide().appendTo(document.body);
		var tm = null, selIdx = -1, lastItems = [];

		function place() {
			var r = $inp[0].getBoundingClientRect();
			$dd.css({ top: (r.bottom + 2) + "px", left: r.left + "px", width: Math.max(r.width, 300) + "px" });
		}
		function hide() { $dd.hide(); selIdx = -1; }
		$(window).one("scroll.sisdd resize.sisdd", hide);
		$inp.closest("tr").one("remove", function () { $dd.remove(); $(window).off(".sisdd"); });

		function markSel() {
			var $opts = $dd.find(".sis-item-opt");
			$opts.removeClass("sel");
			if (selIdx >= 0 && selIdx < $opts.length) {
				$opts.eq(selIdx).addClass("sel")[0].scrollIntoView({ block: "nearest" });
			}
		}

		function openNewItem(q) {
			frappe.ui.form.make_quick_entry("Item", function (doc) {
				if (doc && doc.name) fetchItemAndApply(row, $tr, ctrls, doc.name);
			});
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
			var $new = $('<div class="sis-item-new"><i class="fa fa-plus"></i> ' + esc(__("New Item")) + (q ? " — " + esc(q) : "") + "</div>");
			$new.on("mousedown", function (e) { e.preventDefault(); hide(); openNewItem(q); });
			$dd.append($new);
			$dd.find(".sis-item-opt").on("mousedown", function (e) {
				e.preventDefault();
				hide();
				fetchItemAndApply(row, $tr, ctrls, $(this).data("item").name);
			});
			place();
			$dd.show();
		}

		function loadItems(q) {
			var args = {
				fields: ["name", "item_code", "item_name", "barcode"],
				limit_page_length: 20, order_by: "item_code",
			};
			if (q && q.length) {
				args.or_filters = [
					["item_code", "like", "%" + q + "%"],
					["barcode", "like", "%" + q + "%"],
					["name", "like", "%" + q + "%"],
				];
			}
			frappe.db.get_list("Item", args).then(function (rows) {
				render(rows || [], q);
			}).catch(function () { hide(); });
		}

		function resolveTyped(notify) {
			var q = $.trim($inp.val());
			if (!q) return;
			frappe.db.get_list("Item", {
				or_filters: [
					["item_code", "=", q],
					["barcode", "=", q],
					["name", "=", q],
				],
				fields: ["name"], limit_page_length: 1,
			}).then(function (rows) {
				if (rows && rows.length) fetchItemAndApply(row, $tr, ctrls, rows[0].name);
				else if (notify) toast(__("Item not found") + ": " + q, true);
			}).catch(function () {});
		}

		$inp.on("focus click", function () {
			if (!$dd.is(":visible")) loadItems($.trim($inp.val()));
		});
		$inp.on("input", function () {
			clearTimeout(tm);
			tm = setTimeout(function () { loadItems($.trim($inp.val())); }, 250);
		});
		$inp.on("blur", function () { setTimeout(hide, 200); });
		$inp.on("keydown", function (e) {
			var n = $dd.find(".sis-item-opt").length;
			if (e.key === "ArrowDown") { e.preventDefault(); if (n) { selIdx = Math.min(selIdx + 1, n - 1); markSel(); } }
			else if (e.key === "ArrowUp") { e.preventDefault(); if (n) { selIdx = Math.max(selIdx - 1, 0); markSel(); } }
			else if (e.key === "Enter") {
				e.preventDefault();
				if (selIdx >= 0 && selIdx < lastItems.length) {
					hide();
					fetchItemAndApply(row, $tr, ctrls, lastItems[selIdx].name);
				} else { hide(); resolveTyped(true); }
			}
			else if (e.key === "Escape") { hide(); }
		});
	}

	function fetchItemAndApply(row, $tr, ctrls, itemName) {
		frappe.db.get_list("Item", {
			filters: { name: itemName },
			fields: ["name", "item_code", "item_name", "stock_uom", "sales_uom", "standard_selling_rate", "description", "has_serial_no", "has_batch_no", "default_tax_rule", "is_stock_item"],
			limit_page_length: 1,
		}).then(function (rows) {
			if (rows && rows.length) applyItem(row, $tr, ctrls, rows[0]);
		}).catch(function () {});
	}

	function applyItem(row, $tr, ctrls, it) {
		row.item = it.name;
		row.item_code = it.item_code || row.item_code;
		row.item_name = it.item_name || "";
		if (it.description) row.description = it.description;
		else if (!row.description) row.description = it.item_name || "";
		var uom = it.sales_uom || it.stock_uom;
		if (uom) {
			row.uom = uom;
			setCtrlVal(ctrls.uom, uom);
		}
		if (it.standard_selling_rate) {
			row.rate = it.standard_selling_rate;
			setCtrlVal(ctrls.rate, it.standard_selling_rate);
		}
		$tr.find("td").eq(1).find("input").val(row.item_code || "");
		$tr.find("td").eq(2).find(".ro").text(row.item_name || "");
		var $di = $tr.find("td").eq(3).find("input");
		if ($di.length) $di.val(row.description || "");
		row.has_serial = (it.has_serial_no || it.has_batch_no) ? 1 : 0;
		row.is_stock_item = it.is_stock_item ? 1 : 0;
		renderSerialCell(row, $tr);
		if (!row.tax_rule && it.default_tax_rule) {
			row.tax_rule = it.default_tax_rule;
			setCtrlVal(ctrls.tax, it.default_tax_rule);
		}
		recalcAmount(row, ctrls);
		autoStockFlow();
		state.dirty = true; scheduleSave();
	}

	function loadItemMeta(row, $tr, ctrls) {
		if (!row.item) return;
		frappe.db.get_list("Item", {
			filters: { name: row.item },
			fields: ["item_name", "item_code", "stock_uom", "sales_uom", "description", "has_serial_no", "has_batch_no", "default_tax_rule", "is_stock_item"],
			limit_page_length: 1,
		}).then(function (rows) {
			var m = rows && rows[0];
			if (!m) return;
			if (!row.item_name) row.item_name = m.item_name;
			if (!row.item_code) row.item_code = m.item_code;
			if (!row.description) row.description = m.description || "";
			if (!row.uom) {
				var u = m.sales_uom || m.stock_uom;
				if (u) { row.uom = u; setCtrlVal(ctrls.uom, u); }
			}
			$tr.find("td").eq(2).find(".ro").text(row.item_name || "");
			var $di = $tr.find("td").eq(3).find("input");
			if ($di.length && !$di.val()) $di.val(row.description || "");
			row.has_serial = (m.has_serial_no || m.has_batch_no) ? 1 : 0;
			row.is_stock_item = m.is_stock_item ? 1 : 0;
			renderSerialCell(row, $tr);
			if (!row.tax_rule && m.default_tax_rule) {
				row.tax_rule = m.default_tax_rule;
				setCtrlVal(ctrls.tax, m.default_tax_rule);
			}
			refreshRowTax(row, ctrls);
			autoStockFlow();
		}).catch(function () {});
	}

	// ---------- expenses & charges grid ----------
	var CHARGE_HEADERS = [
		[__("Description"), ""], [__("Tax Rule"), "150px"], [__("Amount"), "150px"],
	];

	function renderChargesGrid($b) {
		var d = state.doc || {};
		var charges = d.charges || [];
		var $wrap = $('<div class="sis-grid-wrap sis-charges-wrap"><div class="sis-grid-scroll"><table class="sis-grid"><thead><tr>'
			+ "<th style='width:36px'>#</th>"
			+ CHARGE_HEADERS.map(function (h) { return "<th" + (h[1] ? " style='width:" + h[1] + ";min-width:" + h[1] + "'" : "") + ">" + esc(h[0]) + "</th>"; }).join("")
			+ "<th style='width:56px'>" + esc(__("Delete")) + "</th></tr></thead><tbody></tbody></table></div>"
			+ '<div class="sis-grid-add"><button type="button"><i class="fa fa-plus"></i> ' + esc(__("Add Charge")) + "</button></div></div>");
		$b.append($wrap);
		var $tb = $wrap.find("tbody");
		state.chargeControls = [];
		charges.forEach(function (row, i) { $tb.append(buildChargeRow(row, i)); });
		$wrap.find(".sis-grid-add button").on("click", function () {
			if (!state.doc) return;
			if (!state.doc.charges) state.doc.charges = [];
			var row = frappe.model.add_child(state.doc, "charges");
			$tb.append(buildChargeRow(row, charges.length));
			updateTotals();
		});
	}

	function chargeCellCtrl(row, dfname, tdIdx, cells, val, onch) {
		var df = frappe.meta.get_docfield("Sales Invoice Charge", dfname);
		var readOnly = state.doc && state.doc.docstatus !== 0;
		var c = frappe.ui.form.make_control({
			df: $.extend({}, df, { hidden: 0, read_only: readOnly, label: "" }),
			parent: cells.eq(tdIdx), render_input: true, only_input: true,
		});
		c.frm = { doc: state.doc || {}, doctype: "Sales Invoice" };
		try { c.set_value(val); } catch (e) {}
		if (onch && c.$input) c.$input.on("change blur", function () { onch(c.get_value()); });
		return c;
	}

	function buildChargeRow(row, idx) {
		var readOnly = state.doc && state.doc.docstatus !== 0;
		var $tr = $('<tr data-idx="' + idx + '"><td class="num">' + (idx + 1) + "</td>"
			+ "<td></td><td></td><td></td>"
			+ '<td class="del"><i class="fa fa-trash"></i></td></tr>');
		var cells = $tr.children("td");

		var $desc = $('<input type="text" class="sis-desc-input" placeholder="' + esc(__("Description")) + '"'
			+ (readOnly ? " readonly" : "") + ' value="' + esc(row.description || "") + '">');
		cells.eq(1).append($desc);
		$desc.on("change blur", function () {
			row.description = $desc.val();
			state.dirty = true; scheduleSave(); updateTotals();
		});

		chargeCellCtrl(row, "tax_rule", 2, cells, row.tax_rule, function (v) {
			row.tax_rule = v; state.dirty = true; scheduleSave(); updateTotals();
		});
		chargeCellCtrl(row, "amount", 3, cells, row.amount, function (v) {
			row.amount = v; state.dirty = true; scheduleSave(); updateTotals();
		});

		state.chargeControls.push({ row: row });
		$tr.find(".del").on("click", function () {
			if (readOnly) return;
			frappe.confirm(__("Remove this charge?"), function () {
				var arr = state.doc.charges || [];
				var i = arr.indexOf(row);
				if (i > -1) arr.splice(i, 1);
				$tr.remove(); scheduleSave(); updateTotals();
			});
		});
		return $tr;
	}

	// ---------- serial & warranty popup ----------
	function serialCount(row) {
		return (row.serial_no || "").split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(Boolean).length;
	}

	function renderSerialCell(row, $tr) {
		var $cell = $tr.find("td").eq(10);
		$cell.empty();
		if (!row.has_serial) {
			$cell.html('<span class="ro" style="color:#B8C2CE">—</span>');
			return;
		}
		var n = serialCount(row);
		var $btn = $('<button type="button" class="sis-serial-btn' + (n ? " has" : "") + '" title="' + esc(__("Serial & Warranty")) + '">'
			+ '<i class="fa fa-barcode"></i>' + (n ? '<span class="sis-serial-count">' + n + "</span>" : "") + "</button>");
		$cell.append($btn);
		$btn.on("click", function () {
			if (state.doc && state.doc.docstatus === 0) openSerialPopup(row, $tr);
		});
	}

	function openSerialPopup(row, $tr) {
		var readOnly = state.doc && state.doc.docstatus !== 0;
		var qty = Math.max(1, parseInt(row.qty, 10) || 1);
		var existing = (row.serial_no || "").split(/[\n,]+/).map(function (s) { return s.trim(); });
		var itemLabel = (row.item_code || "") + (row.item_name ? " — " + row.item_name : "");

		var $ov = $('<div class="sis-modal-ov"><div class="sis-modal">'
			+ '<div class="sis-modal-head"><span class="sis-modal-ico"><i class="fa fa-barcode"></i></span>'
			+ '<div class="sis-modal-title"><b>' + esc(__("Serial & Warranty")) + '</b><small>' + esc(itemLabel || "—") + "</small></div>"
			+ '<button type="button" class="sis-modal-x"><i class="fa fa-times"></i></button></div>'
			+ '<div class="sis-modal-body">'
			+ '<div class="sis-modal-qty">' + esc(__("Quantity")) + ': <b>' + qty + '</b> — ' + esc(__("enter one serial per unit")) + "</div>"
			+ '<div class="sis-serial-rows"></div>'
			+ '<div class="sis-modal-field"><label>' + esc(__("Warranty")) + '</label>'
			+ '<input type="text" class="sis-warranty-in" placeholder="' + esc(__("Warranty period / terms")) + '" value="' + esc(row.warranty || "") + '"' + (readOnly ? " readonly" : "") + "></div>"
			+ "</div>"
			+ '<div class="sis-modal-foot">'
			+ (readOnly ? "" : '<button type="button" class="sis-btn sis-btn-primary" id="sis-ser-save">' + esc(__("Save")) + "</button>")
			+ '<button type="button" class="sis-btn" id="sis-ser-cancel">' + esc(__("Cancel")) + "</button>"
			+ "</div></div></div>");

		var $rows = $ov.find(".sis-serial-rows");
		for (var i = 0; i < qty; i++) {
			$rows.append('<div class="sis-serial-row"><span class="sis-serial-num">' + (i + 1) + '</span>'
				+ '<input type="text" class="sis-serial-in" placeholder="' + esc(__("Serial")) + " #" + (i + 1) + '" value="' + esc(existing[i] || "") + '"' + (readOnly ? " readonly" : "") + "></div>");
		}
		$("body").append($ov);

		function close() { $ov.remove(); }
		$ov.find(".sis-modal-x, #sis-ser-cancel").on("click", close);
		$ov.on("mousedown", function (e) { if (e.target === $ov[0]) close(); });
		$(document).on("keydown.sissmodal", function (e) { if (e.key === "Escape") { close(); $(document).off("keydown.sissmodal"); } });
		var _origRemove = close;
		close = function () { $(document).off("keydown.sissmodal"); _origRemove(); };

		$ov.find("#sis-ser-save").on("click", function () {
			var serials = [];
			$ov.find(".sis-serial-in").each(function () {
				var v = $.trim($(this).val());
				if (v) serials.push(v);
			});
			row.serial_no = serials.join("\n");
			row.warranty = $ov.find(".sis-warranty-in").val();
			state.dirty = true; scheduleSave();
			renderSerialCell(row, $tr);
			close();
			toast(__("Saved"));
		});
		setTimeout(function () { $ov.find(".sis-serial-in").first().focus(); }, 50);
	}

	// No autosave — documents are saved only via the Save / Submit buttons.
	function scheduleSave() {}

	// ---------- bottom panels ----------
	function renderBottom() {
		var d = state.doc || {};
		var chargesNet = ((d.charges) || []).reduce(function (s, c) { return s + (parseFloat(c.amount) || 0); }, 0);
		var $bot = $('<div class="sis-bottom"></div>');
		var $tot = $('<div class="sis-totals"></div>');
		$tot.append('<div class="t-row" data-t="discount"><span>' + esc(__("Discount Total")) + '</span><span class="v">' + money(0) + "</span></div>");
		$tot.append('<div class="t-row" data-t="charges"><span>' + esc(__("Charges Total")) + '</span><span class="v">' + money(chargesNet) + "</span></div>");
		$tot.append('<div class="t-row" data-t="net"><span>' + esc(__("Net Total")) + '</span><span class="v">' + money(d.net_total) + "</span></div>");
		$tot.append('<div class="t-row" data-t="tax"><span>' + esc(__("Tax Amount")) + '</span><span class="v">' + money(d.tax_total) + "</span></div>");
		$tot.append('<div class="t-row t-grand" data-t="grand"><span class="lbl">' + esc(__("Grand Total")) + '</span><span class="v">' + money(d.grand_total) + "</span></div>");
		$bot.append($tot);
		var $notes = $('<div class="sis-notes"><h4>' + esc(__("Notes & Details")) + '</h4><textarea readonly>' + esc(d.general_notes || "") + "</textarea></div>");
		$bot.append($notes);
		$page.find(".sis-body").append($bot);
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
	// Universal - X" → "Standard". Resolved server-side, cached per session.
	var _pfCache = {};
	function printFormat() {
		if (!_pfCache[state.doctype || "Sales Invoice"]) {
			_pfCache[state.doctype || "Sales Invoice"] = frappe.xcall(
				"omnexa_accounting.utils.party_search.get_print_format",
				{ doctype: state.doctype || "Sales Invoice" }
			).then(function (r) { return (r && r.message) || "Standard"; })
			.catch(function () { return "Standard"; });
		}
		return _pfCache[state.doctype || "Sales Invoice"];
	}
	function previewDoc() {
		var d = state.doc || {};
		if (!d.name) { toast(__("Save first"), true); return; }
		printFormat().then(function (fmt) {
			window.open("/printview?doctype=" + encodeURIComponent("Sales Invoice") + "&name=" + encodeURIComponent(d.name) + "&format=" + encodeURIComponent(fmt) + "&_lang=ar", "_blank");
		});
	}
	function printDoc() {
		var d = state.doc || {};
		if (!d.name) { toast(__("Save first"), true); return; }
		// download_pdf streams a file response — open it directly, not via frappe.call
		printFormat().then(function (fmt) {
			window.open("/api/method/frappe.utils.print_format.download_pdf?doctype="
				+ encodeURIComponent("Sales Invoice") + "&name=" + encodeURIComponent(d.name)
				+ "&format=" + encodeURIComponent(fmt) + "&no_letterhead=0&_lang=ar", "_blank");
		});
	}
	function sendDoc() {
		var d = state.doc || {};
		if (!d.name) { toast(__("Save first"), true); return; }
		frappe.xcall("frappe.core.doctype.communication.email.make", {
			doctype: "Sales Invoice", name: d.name,
			subject: __("Sales Invoice") + " " + d.name,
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

	// ---------- boot ----------
	frappe.model.with_doctype("Sales Invoice", function () {
		var params = new URLSearchParams(window.location.search);
		var name = params.get("name");
		var isNew = params.get("new") === "1" || !name;
		loadDoc(name || null, isNew);
	});
};
