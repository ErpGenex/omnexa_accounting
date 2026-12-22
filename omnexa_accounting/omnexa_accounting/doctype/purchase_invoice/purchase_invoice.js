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

// ---------------------------------------------------------------------------
// Shared invoice studio skin — same visual system as Sales Invoice.
// PI keeps its native Frappe tab panes; the shared CSS (.sis-skinned) styles
// fields/cards/grids inside them. The 7-card financial bar is injected above
// the Totals section and reads live doc totals only.
// ---------------------------------------------------------------------------

var PI_LANG = (frappe.boot && frappe.boot.lang) === "en" ? "en" : "ar";
function piT(ar, en) { return PI_LANG === "en" ? en : ar; }

var PI_SUM_CARDS = [
	{ key: "items", label: piT("إجمالي الأصناف", "Items Total"), cls: "sis-card-blue", fn: function (d) { return d.items_subtotal; } },
	{ key: "discounts", label: piT("إجمالي الخصومات", "Total Discounts"), cls: "sis-card-neutral", fn: function (d) { return flt(d.items_subtotal) - flt(d.net_total); } },
	{ key: "taxes", label: piT("إجمالي الضرائب", "Total Taxes"), cls: "sis-card-blue", fn: function (d) { return d.tax_total; } },
	{ key: "charges", label: piT("مصاريف إضافية", "Extra Charges"), cls: "sis-card-neutral", fn: function (d) { return d.charges_total; } },
	{ key: "net", label: piT("صافي الفاتورة", "Invoice Net"), cls: "sis-card-net", fn: function (d) { return d.grand_total; } },
	{ key: "paid", label: piT("إجمالي المدفوع", "Total Paid"), cls: "sis-card-paid", fn: function (d) { return flt(d.grand_total) - flt(d.outstanding_amount); } },
	{ key: "remaining", label: piT("المتبقي", "Remaining"), cls: "sis-card-remaining", fn: function (d) { return d.outstanding_amount; } },
];

function piMoney(v) {
	return frappe.format(v || 0, { fieldtype: "Currency" });
}

function applyInvoiceSkin(frm) {
	var scope = frm.layout && frm.layout.wrapper ? frm.layout.wrapper : $(frm.wrapper);
	var page = scope.find(".form-page");
	if (!page.length) {
		setTimeout(function () { applyInvoiceSkin(frm); }, 300);
		return;
	}
	page.addClass("sis-skinned sis-tabbed");
	piUpdateSummaryCards(frm, page);
}

function piUpdateSummaryCards(frm, page) {
	// bottom bar must stay visible on every native tab — pin it to the end of
	// .form-page instead of inside whichever pane holds the totals section
	// (that pane can be hidden when its fields are not relevant).
	var cards = page.find(".pi-summary-cards");
	if (!cards.length) {
		cards = $('<div class="pi-summary-cards sis-summary-cards"></div>');
		page.append(cards);
	}
	cards.empty();
	PI_SUM_CARDS.forEach(function (c) {
		var val = 0;
		try { val = c.fn(frm.doc || {}); } catch (e) { val = 0; }
		cards.append(
			'<div class="sis-sum-card ' + c.cls + '">' +
			'<div class="sis-sum-label">' + c.label + "</div>" +
			'<div class="sis-sum-value">' + piMoney(val) + "</div></div>"
		);
	});
}

frappe.ui.form.on("Purchase Invoice", {
	onload(frm) {
		applyInvoiceSkin(frm);
	},
	onload_post_render(frm) {
		applyInvoiceSkin(frm);
	},
	refresh(frm) {
		applyInvoiceSkin(frm);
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
