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

frappe.ui.form.on("Purchase Invoice", {
	refresh(frm) {
		resolvePartyScope(frm);
	},
	company(frm) {
		resolvePartyScope(frm);
	},
});
