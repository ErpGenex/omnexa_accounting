frappe.ui.form.on("Purchase Invoice", {
	refresh(frm) {
		if (!frm.doc.company) return;
		frappe.call({
			method: "omnexa_core.omnexa_core.party_scope.resolve_party_doctype",
			args: { company: frm.doc.company },
			callback: (r) => {
				const act = r.message && r.message.activity;
				if (act && frm.doc.party_activity !== act) {
					frm.set_value("party_activity", act);
				}
			},
		});
	},
	company(frm) {
		frm.trigger("refresh");
	},
});
