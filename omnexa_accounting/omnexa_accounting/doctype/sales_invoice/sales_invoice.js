// UI language: Arabic strings are hardcoded sources, so pick by boot lang
// (frappe.boot.lang === "en" -> English, everything else -> Arabic).
var SIS_LANG = (frappe.boot && frappe.boot.lang) === "en" ? "en" : "ar";
function sisT(ar, en) { return SIS_LANG === "en" ? en : ar; }

function resolvePartyScope(frm) {
	if (!frm.doc.company) return;
	frappe.call({
		method: "omnexa_core.omnexa_core.party_scope.resolve_party_doctype",
		args: { company: frm.doc.company },
		callback: (r) => {
			const m = r.message || {};
			if (m.activity && frm.doc.party_activity !== m.activity) {
				frm.set_value("party_activity", m.activity);
			}
			if (m.party_kind && frm.doc.party_kind !== m.party_kind) {
				frm.set_value("party_kind", m.party_kind);
			}
		},
	});
}

// Currency defaults to the company default only when empty; a saved or
// user-picked currency is never overwritten.
function ensureInvoiceCurrency(frm) {
	if (!frm.doc.company) return;
	frappe.db.get_value("Company", frm.doc.company, "default_currency").then((r) => {
		const cur = r.message && r.message.default_currency;
		if (!cur) return;
		if (!frm.doc.currency) {
			frm.set_value("currency", cur);
		} else if (frm.doc.currency === cur && flt(frm.doc.conversion_rate) !== 1) {
			frm.set_value("conversion_rate", 1);
		}
	});
}

// Currency is free to change: same as company -> rate 1; foreign -> auto-fill
// from Currency Exchange Rate, else 0 so the user enters it manually.
function onInvoiceCurrencyChange(frm) {
	const doc = frm.doc;
	if (!doc.company || !doc.currency) return;
	frappe.db.get_value("Company", doc.company, "default_currency").then((r) => {
		const comp = r.message && r.message.default_currency;
		if (!comp) return;
		if (doc.currency === comp) {
			if (flt(doc.conversion_rate) !== 1) frm.set_value("conversion_rate", 1);
			return;
		}
		frappe.call({
			method: "omnexa_accounting.api.get_exchange_rate",
			args: {
				company: doc.company,
				from_currency: doc.currency,
				to_currency: comp,
				exchange_date: doc.posting_date || frappe.datetime.get_today(),
			},
			callback: (res) => {
				const m = res.message || {};
				if (m.exchange_rate !== null && m.exchange_rate !== undefined) {
					frm.set_value("conversion_rate", m.exchange_rate);
				} else {
					frm.set_value("conversion_rate", 0);
					frappe.show_alert({
						message: __("No exchange rate for {0} → {1}; enter Conversion Rate manually", [doc.currency, comp]),
						indicator: "orange",
					});
				}
			},
		});
	});
}

function applyStudioSkin(frm) {
	const scope = frm.layout && frm.layout.wrapper ? frm.layout.wrapper : $(frm.wrapper);
	scope.find(".form-page").addClass("sis-skinned");
	// retry once render settles (covers refresh firing before layout exists)
	setTimeout(() => scope.find(".form-page").addClass("sis-skinned"), 300);
}

// ---------------------------------------------------------------------------
// Live totals — mirrors sales_invoice.py::_set_amounts so the Totals Summary
// card, the 7 summary cards and read-only total fields update while editing,
// before the server-side validate() runs on save.
// ---------------------------------------------------------------------------

var SIS_TAX_RULES = null;

function sisLoadTaxRules(done) {
	if (SIS_TAX_RULES) {
		done();
		return;
	}
	frappe.db
		.get_list("Tax Rule", {
			fields: ["name", "rate", "tax_type", "tax_category", "valid_from", "valid_to"],
			limit_page_length: 0,
		})
		.then((r) => {
			SIS_TAX_RULES = {};
			(r.message || []).forEach((t) => {
				SIS_TAX_RULES[t.name] = t;
			});
			done();
		})
		.catch(() => {
			SIS_TAX_RULES = {};
			done();
		});
}

function sisRuleTax(ruleName, base, breakdown, label) {
	var rule = ruleName && SIS_TAX_RULES && SIS_TAX_RULES[ruleName];
	if (!rule || rule.tax_type !== "standard" || !flt(rule.rate)) return 0;
	var amt = base * flt(rule.rate) / 100;
	var key = (label || rule.tax_category || "Uncategorized") + "|" + flt(rule.rate);
	breakdown[key] = flt(breakdown[key]) + amt;
	return amt;
}

function sisCalcTotals(frm) {
	if (frm._sisCalcing) return;
	var doc = frm.doc;
	if (!doc) return;
	sisLoadTaxRules(function () {
		frm._sisCalcing = true;
		try {
			var itemsNet = 0, net = 0, tax = 0, tqty = 0, titems = 0;
			var breakdown = {};
			(doc.items || []).forEach(function (row) {
				var line = flt(row.qty) * flt(row.rate);
				var dp = flt(row.discount_percentage);
				if (dp) line = line * (1 - dp / 100);
				if (flt(row.amount) !== line) {
					frappe.model.set_value(row.doctype, row.name, "amount", line);
				}
				itemsNet += line;
				net += line;
				tqty += flt(row.qty);
				titems += 1;
				tax += sisRuleTax(row.tax_rule || doc.default_tax_rule, line, breakdown);
			});
			if (!doc.default_tax_rule && flt(doc.tax_rate)) {
				var mt = itemsNet * flt(doc.tax_rate) / 100;
				tax += mt;
				var mk = (doc.tax_category || "Manual") + "|" + flt(doc.tax_rate);
				breakdown[mk] = flt(breakdown[mk]) + mt;
			}
			var shipping = flt(doc.shipping_cost);
			net += shipping;
			var charges = 0;
			(doc.charges || []).forEach(function (c) {
				var amt = flt(c.amount);
				charges += amt;
				if (amt) {
					tax += sisRuleTax(c.tax_rule, amt, breakdown, __("Charge") + ": " + (c.description || ""));
				}
			});
			net += charges;
			var invTax = flt(doc.invoice_tax_amount);
			if (invTax) {
				tax += invTax;
				breakdown[__("Invoice Level Tax") + "|0"] = flt(breakdown[__("Invoice Level Tax") + "|0"]) + invTax;
			}
			var grand = net + tax;
			var oldPaid = Math.max(flt(doc.grand_total) - flt(doc.outstanding_amount), 0);
			var outstanding = frm.is_new() ? grand : Math.max(grand - oldPaid, 0);
			var lines = Object.keys(breakdown)
				.sort()
				.map(function (k) {
					var p = k.split("|");
					var rate = flt(p[1]);
					return rate ? p[0] + " (" + rate + "%)" : p[0];
				});
			var summaryText = lines.length
				? lines.map(function (l, i) {
						var k = Object.keys(breakdown).sort()[i];
						return l + ": " + flt(breakdown[k]).toFixed(2);
					}).join("\n")
				: __("No tax applied");
			var sets = {
				total_items: titems,
				total_qty: tqty,
				items_subtotal: itemsNet,
				charges_total: charges,
				net_total: net,
				tax_total: tax,
				tax_amount_manual: tax,
				tax_breakdown_summary: summaryText,
				grand_total: grand,
				outstanding_amount: outstanding,
			};
			Object.keys(sets).forEach(function (fn) {
				frm.set_value(fn, sets[fn]);
			});
			sisUpdateTotalsStatic(frm);
		} finally {
			frm._sisCalcing = false;
		}
	});
}

frappe.ui.form.on("Sales Invoice", {
	onload(frm) {
		applyStudioSkin(frm);
		applyStudioTabs(frm);
		sisLoadTaxRules(function () {
			sisCalcTotals(frm);
		});
	},
	onload_post_render(frm) {
		applyStudioTabs(frm);
	},
	refresh(frm) {
		applyStudioSkin(frm);
		applyStudioTabs(frm);
		resolvePartyScope(frm);
		ensureInvoiceCurrency(frm);
		sisApplyCurrencySymbols(frm);
	},
	company(frm) {
		resolvePartyScope(frm);
		ensureInvoiceCurrency(frm);
	},
	currency(frm) {
		onInvoiceCurrencyChange(frm);
		sisApplyCurrencySymbols(frm);
	},
	items(frm) {
		sisCalcTotals(frm);
	},
	charges(frm) {
		sisCalcTotals(frm);
	},
	shipping_cost(frm) {
		sisCalcTotals(frm);
	},
	invoice_tax_amount(frm) {
		sisCalcTotals(frm);
	},
	tax_rate(frm) {
		sisCalcTotals(frm);
	},
	default_tax_rule(frm) {
		sisLoadTaxRules(function () {
			sisCalcTotals(frm);
		});
	},
});

// child-table cell edits feed the same totals pipeline
frappe.ui.form.on("Sales Invoice Item", {
	qty(frm, cdt, cdn) {
		sisCalcTotals(frm);
	},
	rate(frm, cdt, cdn) {
		sisCalcTotals(frm);
	},
	discount_percentage(frm, cdt, cdn) {
		sisCalcTotals(frm);
	},
	tax_rule(frm, cdt, cdn) {
		sisLoadTaxRules(function () {
			sisCalcTotals(frm);
		});
	},
});

frappe.ui.form.on("Sales Invoice Charge", {
	amount(frm, cdt, cdn) {
		sisCalcTotals(frm);
	},
	tax_rule(frm, cdt, cdn) {
		sisLoadTaxRules(function () {
			sisCalcTotals(frm);
		});
	},
});

// ---------------------------------------------------------------------------
// Studio tabs — vertical right-side navigation grouping the existing sections.
// Reparents the real .form-section / .frappe-control DOM nodes, so every field
// binding, validation and event keeps working untouched.
// ---------------------------------------------------------------------------

var SIS_TAB_DEFS = [
	{
		key: "header", label: sisT("رأس الفاتورة", "Invoice Header"), icon: "file-text",
		sections: ["eta_section", "items_section", "base_totals_section", "charges_section", "business_context_section"],
		moveOut: {
			is_pos: "shipping", pos_profile: "shipping",
			payment_mode: "accounting",
			default_tax_rule: "accounting", tax_category: "accounting",
		},
	},
	{
		key: "accounting", label: sisT("الحسابات والأبعاد", "Accounting & Dimensions"), icon: "calculator",
		sections: ["payment_section"],
		moveIn: ["payment_mode", "default_tax_rule", "tax_category"],
	},
	{
		key: "shipping", label: sisT("الشحن والتوصيل", "Shipping & Delivery"), icon: "truck",
		sections: ["pos_section"],
		moveOut: { posting_stock_entry: "accounting" },
		moveIn: ["is_pos", "pos_profile", "set_warehouse", "shipping_cost"],
	},
	{
		key: "notes", label: sisT("الملاحظات والمرفقات", "Notes & Attachments"), icon: "paperclip",
		sections: ["sec_attachments", "attachments_section", "totals_section"], moveOut: {},
		moveIn: ["supporting_attachment"],
	},
];

// Sales Representative is inside the 4-col Customer grid — no special handling needed

// nothing stays outside the tabs — totals live inside the notes tab,
// the 7 summary cards remain pinned at the bottom of the form
var SIS_ALWAYS_SECTIONS = [];

function sisTabForSection(dfname) {
	for (var i = 0; i < SIS_TAB_DEFS.length; i++) {
		if (SIS_TAB_DEFS[i].sections.indexOf(dfname) !== -1) return SIS_TAB_DEFS[i].key;
	}
	return null;
}

function sisDistributeChildren(page, panels, always) {
	page.children().each(function () {
		var el = $(this);
		if (el.is(".sis-tab-shell")) return;
		var dfname = el.attr("data-fieldname");
		if (el.hasClass("form-dashboard-section") || SIS_ALWAYS_SECTIONS.indexOf(dfname) !== -1) {
			always.append(el);
			return;
		}
		if (el.hasClass("form-section")) {
			var key = sisTabForSection(dfname);
			if (key) {
				panels[key].append(el);
			} else {
				panels.notes.append(el); // no orphaned sections
			}
			return;
		}
		always.append(el);
	});
}

function sisBuildTabShell(page) {
	var shell = $('<div class="sis-tab-shell"></div>');
	var content = $('<div class="sis-tab-content"></div>').appendTo(shell);
	var nav = $('<div class="sis-tabnav" role="tablist"></div>').appendTo(shell);

	var panels = {};
	SIS_TAB_DEFS.forEach(function (t) {
		panels[t.key] = $('<div class="sis-tab-panel" data-tab="' + t.key + '"></div>').appendTo(content);
		var iconHtml = t.icon ? frappe.utils.icon(t.icon, "sm") : "";
		$('<button type="button" class="sis-tab-btn" data-tab="' + t.key + '">' +
			'<span class="sis-tab-ico">' + iconHtml + "</span><span>" + t.label + "</span></button>")
			.appendTo(nav);
	});
	var always = $('<div class="sis-always"></div>').appendTo(content);

	sisDistributeChildren(page, panels, always);

	nav.on("click", ".sis-tab-btn", function () {
		var key = $(this).attr("data-tab");
		shell.data("sis-active", key);
		sisActivateTab(shell, key);
	});

	page.append(shell);
	page.data("sis-shell", shell);
	page.data("sis-panels", panels);
	var initial = page.data("sis-active-tab") || "header";
	shell.data("sis-active", initial);
	sisActivateTab(shell, initial);
}

function sisActivateTab(shell, key) {
	shell.find(".sis-tab-btn").removeClass("sis-active").filter('[data-tab="' + key + '"]').addClass("sis-active");
	shell.find(".sis-tab-panel").removeClass("sis-active").filter('[data-tab="' + key + '"]').addClass("sis-active");
}

function sisExtraWrap(panel, key) {
	var wrap = panel.find('.sis-extra[data-tab="' + key + '"]');
	if (!wrap.length) {
		wrap = $('<div class="sis-extra" data-tab="' + key + '"></div>').appendTo(panel);
	}
	return wrap;
}

function sisPlaceOverrideFields(page) {
	var panels = page.data("sis-panels");
	if (!panels) return;
	SIS_TAB_DEFS.forEach(function (t) {
		var panel = panels[t.key];
		Object.keys(t.moveOut || {}).forEach(function (fn) {
			var target = t.moveOut[fn];
			var ctrl = page.find('.frappe-control[data-fieldname="' + fn + '"]');
			if (!ctrl.length) return;
			var tp = panels[target];
			if (!tp || ctrl.closest(".sis-tab-panel").attr("data-tab") === target) return;
			ctrl.appendTo(sisExtraWrap(tp, target));
		});
		(t.moveIn || []).forEach(function (fn) {
			var ctrl = page.find('.frappe-control[data-fieldname="' + fn + '"]');
			if (!ctrl.length) return;
			if (ctrl.closest(".sis-tab-panel").attr("data-tab") === t.key) return;
			ctrl.appendTo(sisExtraWrap(panel, t.key));
		});
	});
	// hide columns left empty by moved controls
	page.find(".form-column").each(function () {
		var col = $(this);
		if (!col.find(".frappe-control:visible, .frappe-control").length) {
			col.addClass("sis-empty-col");
		} else {
			col.removeClass("sis-empty-col");
		}
	});
}

// Frappe can render a control into the wrong .form-section body (render
// race) — e.g. Shipping fields landed inside the Items section while their
// layout section stayed pos_section. Walk every control and move it back
// into the section body that owns it, unless it was intentionally relocated
// (.sis-moved tag or .sis-extra override area).
function sisHealSectionPlacement(frm, page) {
	if (!frm.fields_dict) return;
	page.find(".sis-tab-panel .section-body .frappe-control, .sis-always .section-body .frappe-control")
		.each(function () {
			var ctrl = $(this);
			if (ctrl.hasClass("sis-moved") || ctrl.closest(".sis-extra").length) return;
			if (ctrl.closest(".grid-body, .grid-form, .form-in-grid, .grid-static, .sis-item-suggest").length) return;
			var fn = ctrl.attr("data-fieldname");
			var f = fn && frm.fields_dict[fn];
			var secDf = f && f.section && f.section.df && f.section.df.fieldname;
			if (!secDf) return;
			var body = ctrl.closest(".section-body");
			var owner = page.find('.form-section[data-fieldname="' + secDf + '"] > .section-body').first();
			if (!owner.length || (body.length && body.get(0) === owner.get(0))) return;
			var node = ctrl.parent("form").length ? ctrl.parent("form") : ctrl;
			var col = owner.find(".form-column").first();
			(col.length ? col : owner).append(node);
			if (!f.df.hidden && !f.df.depends_on) ctrl.removeClass("hide-control");
		});
	// re-sweep columns/sections emptied or filled by the moves above
	page.find(".form-column").each(function () {
		var col = $(this);
		col.toggleClass("sis-empty-col", !col.find(".frappe-control").length);
	});
	page.find(".sis-tab-shell .form-section, .sis-always .form-section").each(function () {
		var sec = $(this);
		sec.toggleClass("sis-empty-section",
			sec.find(".section-body .frappe-control").length === 0);
	});
}

// Update Stock checkbox lives as the first line of the Totals Summary card
function sisPlaceUpdateStock(page) {
	var totalsBody = page.find('.form-section[data-fieldname="totals_section"] .section-body');
	var usNode = page.find('.frappe-control[data-fieldname="update_stock"]');
	if (!totalsBody.length || !usNode.length) return;
	if (usNode.closest('.form-section').is('[data-fieldname="totals_section"]')) return;
	var moveNode = usNode.parent("form").length ? usNode.parent("form") : usNode;
	usNode.addClass("sis-moved");
	totalsBody.prepend(moveNode);
}

// every tab section gets a click-to-collapse head (chevron indicator).
// Frappe's own collapsible toggle is neutralized so only .sis-collapsed counts.
function sisEnhanceSections(page) {
	page.find(".sis-tab-panel .form-section, .sis-always .form-section").each(function () {
		var sec = $(this);
		if (sec.data("sis-collapse-bound")) return;
		sec.data("sis-collapse-bound", true);
		var head = sec.children(".section-head");
		if (!head.length) return;
		head.css("cursor", "pointer");
		if (!head.find(".sis-chev").length) {
			head.append('<span class="sis-chev"></span>');
		}
		head.on("click", function () {
			sec.toggleClass("sis-collapsed");
			sec.find(".section-body").removeClass("hide");
			head.removeClass("collapsed");
		});
	});
}

// 7-card financial summary (reference design) — reads existing doc totals only,
// derives paid/discount by subtraction for display; no calculation logic changed.
var SIS_SUM_CARDS = [
	{ key: "items", label: sisT("إجمالي الأصناف", "Items Total"), cls: "sis-card-blue", icon: "☷", fn: function (d) { return d.items_subtotal; } },
	{ key: "discounts", label: sisT("إجمالي الخصومات", "Total Discounts"), cls: "sis-card-neutral", icon: "％", fn: function (d) { return flt(d.items_subtotal) - flt(d.net_total); } },
	{ key: "taxes", label: sisT("إجمالي الضرائب", "Total Taxes"), cls: "sis-card-blue", icon: "％", fn: function (d) { return d.tax_total; } },
	{ key: "charges", label: sisT("مصاريف إضافية", "Extra Charges"), cls: "sis-card-neutral", icon: "＋", fn: function (d) { return d.charges_total; } },
	{ key: "net", label: sisT("صافي الفاتورة", "Invoice Net"), cls: "sis-card-net", icon: "▤", fn: function (d) { return d.grand_total; } },
	{ key: "paid", label: sisT("إجمالي المدفوع", "Total Paid"), cls: "sis-card-paid", icon: "●", fn: function (d) { return flt(d.grand_total) - flt(d.outstanding_amount); } },
	{ key: "remaining", label: sisT("المتبقي", "Remaining"), cls: "sis-card-remaining", icon: "◷", fn: function (d) { return d.outstanding_amount; } },
];

function sisMoney(v) {
	return frappe.format(v || 0, { fieldtype: "Currency" });
}

// Currency symbol chip inside money inputs of the Totals Summary card —
// renders values like "ج.م 1,260.00" per the reference design.
function sisCurrencySymbol(cur) {
	try {
		var parts = new Intl.NumberFormat(undefined, {
			style: "currency",
			currency: cur || "EGP",
			currencyDisplay: "narrowSymbol",
		}).formatToParts(1);
		var p = parts.filter(function (x) { return x.type === "currency"; })[0];
		return p ? p.value : cur || "";
	} catch (e) {
		return cur || "";
	}
}

function sisApplyCurrencySymbols(frm) {
	var cur = (frm.doc && frm.doc.currency) || frappe.boot.sysdefaults.currency || "EGP";
	var sym = sisCurrencySymbol(cur);
	var scope = frm.layout && frm.layout.wrapper ? frm.layout.wrapper : $(frm.wrapper);
	scope.find('.sis-bottom-totals .frappe-control[data-fieldtype="Currency"] .control-input').each(function () {
		var wrap = $(this);
		var ro = wrap.find(".control-value").first();
		if (ro.length && ro.is(":visible")) {
			// read-only currency already renders "£ or ج.م 1,260.00" — no chip needed
			wrap.find(".sis-cur-sym").remove();
			return;
		}
		var input = wrap.find("input").first();
		if (!input.length) return;
		if (!wrap.find(".sis-cur-sym").length) {
			input.before('<span class="sis-cur-sym"></span>');
		}
		wrap.find(".sis-cur-sym").text(sym);
	});
}

// ---------------------------------------------------------------------------
// Customer card — spec rows: row 1 gives Customer the widest track, rows
// 2-3 are four equal fields, row 4 holds the return/credit-note fields.
// Real controls are reparented into row wrappers (bindings untouched).
// ---------------------------------------------------------------------------
// Customer card — template grid: three rows of four equal columns.
// Real controls are reparented into row wrappers (bindings untouched).
var SIS_ETA_ROWS = [
	["eta_billing_type", "posting_date", "due_date", "customer"],
	["sales_representative", "activity", "project", "reference"],
	["external_reference", "sales_quotation", "sales_order", "delivery_note"],
	["set_warehouse", "workflow_state"],
];

function sisLayoutCustomerCard(frm, page) {
	var sec = page.find('.form-section[data-fieldname="eta_section"]').first();
	if (!sec.length) return;
	var body = sec.children(".section-body");
	if (!body.length) return;
	body.removeClass("hide");
	if (!body.find(".sis-eta-rows").length) {
		body.append('<div class="sis-eta-rows"></div>');
	}
	var wrap = body.find(".sis-eta-rows");
	SIS_ETA_ROWS.forEach(function (fields, idx) {
		var row = wrap.find('.sis-eta-row[data-row="' + idx + '"]');
		if (!row.length) {
			row = $('<div class="sis-eta-row" data-row="' + idx + '"></div>');
			wrap.append(row);
		}
		fields.forEach(function (fn) {
			var ctrl = body.find('.frappe-control[data-fieldname="' + fn + '"]').first();
			if (ctrl.length) row.append(ctrl);
		});
	});
	// unmapped controls stay visible in the last row
	var lastRow = wrap.find('.sis-eta-row').last();
	body.find(".frappe-control").each(function () {
		var ctrl = $(this);
		if (ctrl.closest(".sis-eta-rows").length) return;
		lastRow.append(ctrl);
	});
	body.find(".form-column").each(function () {
		var col = $(this);
		col.toggleClass("sis-empty-col", !col.find(".frappe-control").length);
	});
}

// ---------------------------------------------------------------------------
// Totals card — two inner columns per spec: calculation details on one side,
// final values & balance on the other. Real DocType controls are reparented
// (bindings untouched); Total Discounts / Total Paid / Remaining are display
// rows derived with the same formulas as the 7 summary cards.
// ---------------------------------------------------------------------------
// Totals card — reference template: a single column of label|value lines
// (Update Stock → Shipment Reference), a light-blue Tax Breakdown box
// (Tax Amount / Tax Rate / breakdown text), then the dark Grand Total bar.
// Fields the template doesn't show stay in the DOM but hidden — the 7
// summary cards below already surface their values.
var SIS_TOTALS_COL1 = [
	"update_stock", "total_items", "total_qty", "items_subtotal",
	"payment_mode", "invoice_tax_amount",
	"shipment_carrier", "shipment_reference",
];
var SIS_TOTALS_TAX = ["tax_amount_manual", "tax_rate", "tax_breakdown_summary"];
var SIS_TOTALS_REMOVE = [
	"net_total", "tax_total", "outstanding_amount",
	"base_net_total", "base_tax_total", "base_grand_total",
	"posting_journal_entry", "payment_terms_text",
	"project_task_reference", "project_reference",
];

function sisLayoutTotalsCard(frm, page) {
	var sec = page.find('.sis-bottom-totals .form-section[data-fieldname="totals_section"]');
	if (!sec.length) sec = page.find('.form-section[data-fieldname="totals_section"]');
	if (!sec.length) return;
	var body = sec.children(".section-body");
	if (!body.length) return;
	body.removeClass("hide");
	if (!body.find(".sis-totals-cols").length) {
		body.append('<div class="sis-totals-cols">' +
			'<div class="sis-tcol" data-col="1"></div>' +
			'<div class="sis-tcol" data-col="2"></div></div>');
	}
	var col1 = body.find('.sis-tcol[data-col="1"]');
	var col2 = body.find('.sis-tcol[data-col="2"]');
	col2.find(".frappe-control").appendTo(col1);
	col2.addClass("sis-empty-col");
	// pull payment_mode from accounting tab into totals (reference template)
	var paymentMode = page.find('.frappe-control[data-fieldname="payment_mode"]');
	if (paymentMode.length && !paymentMode.closest('.sis-bottom-totals').length) {
		paymentMode.addClass("sis-moved");
		col1.append(paymentMode);
	}
	SIS_TOTALS_COL1.forEach(function (fn) {
		var ctrl = body.find('.frappe-control[data-fieldname="' + fn + '"]').first();
		if (!ctrl.length) ctrl = page.find('.frappe-control[data-fieldname="' + fn + '"]').first();
		if (ctrl.length) col1.append(ctrl);
	});
	// anything not mapped stays visible at the end of column 1
	body.find(".frappe-control").each(function () {
		var ctrl = $(this);
		if (ctrl.closest(".sis-totals-cols").length) return;
		if (ctrl.hasClass("sis-totals-static")) return;
		col1.append(ctrl);
	});
	col1.find('.sis-totals-static').remove();
	// explicitly reorder payment_mode to come after items_subtotal (template order)
	var pm = col1.find('.frappe-control[data-fieldname="payment_mode"]');
	var is = col1.find('.frappe-control[data-fieldname="items_subtotal"]');
	if (pm.length && is.length) pm.insertAfter(is);
	// relabel payment_mode as "Payment Terms" (template uses this label)
	pm.find('.control-label, .label-text').text(sisT("شروط الدفع", "Payment Terms"));
	// Tax Breakdown box — template's light-blue sub-panel before Grand Total
	var taxBox = col1.find(".sis-tax-box").first();
	if (!taxBox.length) {
		taxBox = $('<div class="sis-tax-box">' +
			'<div class="sis-tax-head"><span>' + sisT("التفاصيل الضريبية", "Tax Breakdown") + '</span><b>›</b></div>' +
			'</div>');
	}
	SIS_TOTALS_TAX.forEach(function (fn) {
		var ctrl = col1.find('.frappe-control[data-fieldname="' + fn + '"]').first();
		if (ctrl.length) taxBox.append(ctrl);
	});
	var shipRef = col1.find('.frappe-control[data-fieldname="shipment_reference"]');
	if (shipRef.length) shipRef.after(taxBox); else col1.append(taxBox);
	// Tax Breakdown header toggles the box open/closed (template behaviour)
	taxBox.find(".sis-tax-head").off("click.sisTax").on("click.sisTax", function () {
		taxBox.toggleClass("sis-tax-collapsed");
		taxBox.find(".sis-tax-head b").text(taxBox.hasClass("sis-tax-collapsed") ? "‹" : "›");
	});
	// Grand Total closes the card as the dark bar
	var grand = col1.find('.frappe-control[data-fieldname="grand_total"]').first();
	if (grand.length) col1.append(grand);
	// fields the template doesn't render — remove them from the totals body
	SIS_TOTALS_REMOVE.forEach(function (fn) {
		var ctrl = col1.find('.frappe-control[data-fieldname="' + fn + '"]').first();
		if (ctrl.length) ctrl.remove();
	});
	// emptied native columns collapse away
	body.find(".form-column").each(function () {
		var col = $(this);
		col.toggleClass("sis-empty-col", !col.find(".frappe-control").length);
	});
}

function sisUpdateTotalsStatic(frm) {
	var doc = frm.doc || {};
	var disc = 0;
	(doc.items || []).forEach(function (r) {
		disc += flt(r.qty) * flt(r.rate) * flt(r.discount_percentage) / 100;
	});
	var grand = flt(doc.grand_total);
	var out = flt(doc.outstanding_amount);
	var vals = {
		sis_total_discounts: disc,
		sis_total_paid: Math.max(grand - out, 0),
		sis_total_remaining: out,
	};
	var scope = frm.layout && frm.layout.wrapper ? frm.layout.wrapper : $(frm.wrapper);
	scope.find(".sis-totals-static").each(function () {
		var key = $(this).attr("data-fieldname");
		// frappe.format(Currency) already returns "£ or ج.م 1,260.00" markup
		$(this).find(".sis-static-val").html(sisMoney(vals[key] || 0));
	});
}

function sisUpdateSummaryCards(frm, page) {
	var always = page.find(".sis-always");
	if (!always.length) return;
	var cards = always.find(".sis-summary-cards");
	if (!cards.length) {
		cards = $('<div class="sis-summary-cards"></div>');
		var totalsSec = always.find('.form-section[data-fieldname="totals_section"]');
		if (totalsSec.length) totalsSec.before(cards); else always.append(cards);
	}
	cards.empty();
	SIS_SUM_CARDS.forEach(function (c) {
		var val = 0;
		try { val = c.fn(frm.doc || {}); } catch (e) { val = 0; }
		cards.append(
			'<div class="sis-sum-card ' + c.cls + '">' +
			'<span class="sis-sum-ico">' + c.icon + '</span>' +
			'<div>' +
			'<span class="sis-sum-label">' + c.label + "</span>" +
			'<strong class="sis-sum-value">' + sisMoney(val) + "</strong>" +
			"</div>" +
			"</div>"
		);
	});
}

function applyStudioTabs(frm) {
	var scope = frm.layout && frm.layout.wrapper ? frm.layout.wrapper : $(frm.wrapper);
	var page = scope.find(".form-page");
	if (!page.length) {
		setTimeout(function () { applyStudioTabs(frm); }, 300);
		return;
	}
	applyStudioSkin(frm);
	page.addClass("sis-tabbed");
	if (!page.find(".sis-tab-shell").length) {
		if (!page.find(".form-section").length) {
			setTimeout(function () { applyStudioTabs(frm); }, 300);
			return;
		}
		sisBuildTabShell(page);
	} else {
		// adopt sections rendered after the shell was built
		var panels = page.data("sis-panels");
		var always = page.find(".sis-tab-shell .sis-always");
		if (panels && always.length && page.children(".form-section, .form-dashboard-section").length) {
			sisDistributeChildren(page, panels, always);
		}
	}
	sisPlaceOverrideFields(page);
	sisHealSectionPlacement(frm, page);
	sisEnhanceSections(page);
	// strip verbose helper/description texts for a compact layout
	page.find(".form-section-description").remove();
	page.find(".help, .help-box").filter(function () {
		return /ETA submission|propagates to Journal Entry/i.test($(this).text());
	}).remove();
	// explicit section order inside the header tab:
	// invoice fields → items → currency/price list → charges → References & Chain last
	var hdrPanel = page.find('.sis-tab-panel[data-tab="header"]');
	["eta_section", "items_section", "base_totals_section", "charges_section", "business_context_section"]
		.forEach(function (df) {
			// .children() only: sections parked inside .sis-bottom-grid cells
			// must not be yanked back to panel level on re-renders
			var sec = hdrPanel.children('.form-section[data-fieldname="' + df + '"]');
			if (sec.length) hdrPanel.append(sec);
		});
	// accounting tab: taxes & payments sections first (prepend in reverse),
	// moved-in accounting fields stay in .sis-extra at the end
	var acctPanel = page.find('.sis-tab-panel[data-tab="accounting"]');
	["payment_section"].forEach(function (df) {
		var sec = acctPanel.find('.form-section[data-fieldname="' + df + '"]');
		if (sec.length) acctPanel.prepend(sec);
	});
	// spec bottom band: right after the items grid — Totals Summary (43%)
	// beside Additional Information (57%). Sections keep their real DOM so
	// every binding/validation stays intact; the band is pure layout.
	var itemsSecH = hdrPanel.find('.form-section[data-fieldname="items_section"]');
	var totalsSecH = page.find('.sis-tab-panel[data-tab="notes"] .form-section[data-fieldname="totals_section"]');
	var notesSecH = page.find('.sis-tab-panel[data-tab="notes"] .form-section[data-fieldname="attachments_section"]');
	if (itemsSecH.length && totalsSecH.length && !hdrPanel.find(".sis-bottom-grid").length) {
		var bottomGrid = $('<div class="sis-bottom-grid">' +
			'<div class="sis-bottom-totals"></div>' +
			'<div class="sis-bottom-additional"></div></div>');
		bottomGrid.find(".sis-bottom-totals").append(totalsSecH);
		// pull General Notes from notes tab into Additional (reference template)
		var notesWrap = null;
		if (notesSecH.length) {
			var genNotes = notesSecH.find('.frappe-control[data-fieldname="general_notes"]');
			if (genNotes.length) {
				notesWrap = $('<div class="sis-notes-wrapper"></div>');
				notesWrap.append(genNotes);
			}
		}
		bottomGrid.find(".sis-bottom-additional").append(
			hdrPanel.find('.form-section[data-fieldname="base_totals_section"]'),
			hdrPanel.find('.form-section[data-fieldname="charges_section"]'),
			hdrPanel.find('.form-section[data-fieldname="business_context_section"]')
		);
		// General Notes goes last (template order)
		if (notesWrap) bottomGrid.find(".sis-bottom-additional").append(notesWrap);
		itemsSecH.after(bottomGrid);
	}
	// the section-order pass above re-appends eta/items to the panel end on
	// every run — pin the bottom band back directly under the items grid
	var bottomGridEl = hdrPanel.find(".sis-bottom-grid");
	if (bottomGridEl.length && itemsSecH.length) {
		bottomGridEl.insertAfter(itemsSecH);
	}
	// unified "Additional Information" panel head (reference template) —
	// click collapses every sub-section body inside the cell
	var addCell = hdrPanel.find(".sis-bottom-additional");
	if (addCell.length && !addCell.find(".sis-additional-head").length) {
		addCell.prepend(
			'<div class="sis-additional-head">' +
			'<span>' + sisT("معلومات إضافية", "Additional Information") + '</span>' +
			'<span class="sis-chev sis-add-chev"></span></div>'
		);
		addCell.find(".sis-additional-head").on("click", function () {
			addCell.toggleClass("sis-additional-collapsed");
		});
	}
	// "Currency and Price List" section only ships readonly base totals —
	// pull the real currency fields into it so the section isn't empty
	var btSec = hdrPanel.find('.form-section[data-fieldname="base_totals_section"]');
	if (btSec.length) {
		var btBody = btSec.children(".section-body");
		["conversion_rate", "currency", "price_list"].forEach(function (fn) { // prepend order → currency first
			var ctrl = page.find('.frappe-control[data-fieldname="' + fn + '"]');
			if (ctrl.length && !ctrl.closest(".form-section").is(btSec)) {
				ctrl.addClass("sis-moved");
				btBody.prepend(ctrl);
			}
		});
	}
	sisPlaceUpdateStock(page);
	// hide section cards left empty (e.g. all fields moved to other tabs)
	page.find(".sis-tab-shell .form-section, .sis-always .form-section").each(function () {
		var sec = $(this);
		var hasControls = sec.find(".section-body .frappe-control").length > 0;
		sec.toggleClass("sis-empty-section", !hasControls);
	});
	page.find(".sis-tab-shell .sis-extra").each(function () {
		$(this).toggleClass("sis-empty-section", $(this).find(".frappe-control").length === 0);
	});
	sisUpdateSummaryCards(frm, page);
	sisLayoutCustomerCard(frm, page);
	sisLayoutTotalsCard(frm, page);
	sisUpdateTotalsStatic(frm);
	sisApplyCurrencySymbols(frm);
	// field controls can be (re)placed into the wrong section body late in
	// the render cycle — heal on every completed render + once DOM settles
	if (!page.data("sis-heal-bound")) {
		page.data("sis-heal-bound", true);
		$(frm.wrapper).on("render_complete", function () {
			sisHealSectionPlacement(frm, page);
			sisPlaceUpdateStock(page);
			sisLayoutCustomerCard(frm, page);
			sisLayoutTotalsCard(frm, page);
			sisUpdateTotalsStatic(frm);
			sisApplyCurrencySymbols(frm);
		});
	}
	setTimeout(function () {
		if (page.data("sis-shell")) {
			sisHealSectionPlacement(frm, page);
			sisPlaceUpdateStock(page);
			sisLayoutCustomerCard(frm, page);
			sisLayoutTotalsCard(frm, page);
			sisUpdateTotalsStatic(frm);
			sisApplyCurrencySymbols(frm);
		}
	}, 700);
	setTimeout(function () {
		if (page.data("sis-shell")) {
			sisHealSectionPlacement(frm, page);
			sisPlaceUpdateStock(page);
			sisLayoutCustomerCard(frm, page);
			sisLayoutTotalsCard(frm, page);
			sisUpdateTotalsStatic(frm);
			sisApplyCurrencySymbols(frm);
		}
	}, 2500);
	var shell = page.data("sis-shell");
	if (shell) {
		var active = shell.data("sis-active") || "header";
		page.data("sis-active-tab", active);
		sisActivateTab(shell, active);
	}
}
