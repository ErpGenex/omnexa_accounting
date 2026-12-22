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

frappe.ui.form.on("Sales Invoice", {
	onload(frm) {
		applyStudioSkin(frm);
		applyStudioTabs(frm);
	},
	onload_post_render(frm) {
		applyStudioTabs(frm);
	},
	refresh(frm) {
		applyStudioSkin(frm);
		applyStudioTabs(frm);
		resolvePartyScope(frm);
		ensureInvoiceCurrency(frm);
	},
	company(frm) {
		resolvePartyScope(frm);
		ensureInvoiceCurrency(frm);
	},
	currency(frm) {
		onInvoiceCurrencyChange(frm);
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
		sections: ["tax_shipping_section", "payment_section"],
		moveOut: { shipping_cost: "shipping" },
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

// Update Stock checkbox sits directly under the items grid
function sisPlaceUpdateStock(page) {
	var hdrPanel = page.find('.sis-tab-panel[data-tab="header"]');
	var itemsSec = hdrPanel.find('.form-section[data-fieldname="items_section"]');
	var usNode = page.find('.frappe-control[data-fieldname="update_stock"]');
	if (!itemsSec.length || !usNode.length) return;
	if (usNode.closest(".form-section").is(itemsSec)) return;
	var itemsCtrl = itemsSec.find('.frappe-control[data-fieldname="items"]');
	if (!itemsCtrl.length) return; // items grid not rendered yet — retry later
	var anchor = itemsCtrl.parent("form").length ? itemsCtrl.parent("form") : itemsCtrl;
	var moveNode = usNode.parent("form").length ? usNode.parent("form") : usNode;
	usNode.addClass("sis-moved");
	anchor.after(moveNode);
	var oldCol = usNode.closest(".form-column");
	if (oldCol.length) {
		oldCol.toggleClass("sis-empty-col", !oldCol.find(".frappe-control").length);
	}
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
	{ key: "items", label: sisT("إجمالي الأصناف", "Items Total"), cls: "sis-card-blue", fn: function (d) { return d.items_subtotal; } },
	{ key: "discounts", label: sisT("إجمالي الخصومات", "Total Discounts"), cls: "sis-card-neutral", fn: function (d) { return flt(d.items_subtotal) - flt(d.net_total); } },
	{ key: "taxes", label: sisT("إجمالي الضرائب", "Total Taxes"), cls: "sis-card-blue", fn: function (d) { return d.tax_total; } },
	{ key: "charges", label: sisT("مصاريف إضافية", "Extra Charges"), cls: "sis-card-neutral", fn: function (d) { return d.charges_total; } },
	{ key: "net", label: sisT("صافي الفاتورة", "Invoice Net"), cls: "sis-card-net", fn: function (d) { return d.grand_total; } },
	{ key: "paid", label: sisT("إجمالي المدفوع", "Total Paid"), cls: "sis-card-paid", fn: function (d) { return flt(d.grand_total) - flt(d.outstanding_amount); } },
	{ key: "remaining", label: sisT("المتبقي", "Remaining"), cls: "sis-card-remaining", fn: function (d) { return d.outstanding_amount; } },
];

function sisMoney(v) {
	return frappe.format(v || 0, { fieldtype: "Currency" });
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
			'<div class="sis-sum-label">' + c.label + "</div>" +
			'<div class="sis-sum-value">' + sisMoney(val) + "</div></div>"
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
	["payment_section", "tax_shipping_section"].forEach(function (df) {
		var sec = acctPanel.find('.form-section[data-fieldname="' + df + '"]');
		if (sec.length) acctPanel.prepend(sec);
	});
	// spec bottom band: right after the items grid — Totals Summary (43%)
	// beside Additional Information (57%). Sections keep their real DOM so
	// every binding/validation stays intact; the band is pure layout.
	var itemsSecH = hdrPanel.find('.form-section[data-fieldname="items_section"]');
	var totalsSecH = page.find('.sis-tab-panel[data-tab="notes"] .form-section[data-fieldname="totals_section"]');
	if (itemsSecH.length && totalsSecH.length && !hdrPanel.find(".sis-bottom-grid").length) {
		var bottomGrid = $('<div class="sis-bottom-grid">' +
			'<div class="sis-bottom-totals"></div>' +
			'<div class="sis-bottom-additional"></div></div>');
		bottomGrid.find(".sis-bottom-totals").append(totalsSecH);
		hdrPanel.find('.form-section[data-fieldname="base_totals_section"], .form-section[data-fieldname="charges_section"], .form-section[data-fieldname="business_context_section"]')
			.each(function () {
				bottomGrid.find(".sis-bottom-additional").append($(this));
			});
		itemsSecH.after(bottomGrid);
	}
	// "Currency and Price List" section only ships readonly base totals —
	// pull the real currency fields into it so the section isn't empty
	var btSec = hdrPanel.find('.form-section[data-fieldname="base_totals_section"]');
	if (btSec.length) {
		var btBody = btSec.children(".section-body");
		["conversion_rate", "currency"].forEach(function (fn) { // prepend order → currency first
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
	// field controls can be (re)placed into the wrong section body late in
	// the render cycle — heal on every completed render + once DOM settles
	if (!page.data("sis-heal-bound")) {
		page.data("sis-heal-bound", true);
		$(frm.wrapper).on("render_complete", function () {
			sisHealSectionPlacement(frm, page);
			sisPlaceUpdateStock(page);
		});
	}
	setTimeout(function () {
		if (page.data("sis-shell")) {
			sisHealSectionPlacement(frm, page);
			sisPlaceUpdateStock(page);
		}
	}, 700);
	setTimeout(function () {
		if (page.data("sis-shell")) {
			sisHealSectionPlacement(frm, page);
			sisPlaceUpdateStock(page);
		}
	}, 2500);
	var shell = page.data("sis-shell");
	if (shell) {
		var active = shell.data("sis-active") || "header";
		page.data("sis-active-tab", active);
		sisActivateTab(shell, active);
	}
}
