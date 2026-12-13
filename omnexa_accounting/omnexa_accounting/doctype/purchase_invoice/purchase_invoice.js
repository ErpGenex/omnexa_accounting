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

frappe.ui.form.on("Purchase Invoice", {
	refresh(frm) {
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
