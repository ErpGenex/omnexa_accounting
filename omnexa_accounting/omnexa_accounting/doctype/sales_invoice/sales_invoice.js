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

function enforcePartyVisibility(frm) {
	const kind = frm.doc.party_kind;
	const map = {
		healthcare_patient: "hospital",
		education_student: "education",
	};
	Object.keys(map).forEach((f) => {
		const df = frm.get_field(f);
		if (!df) return;
		df.df.depends_on = `eval:doc.party_kind == '${map[f]}'`;
		frm.toggle_display(f, kind === map[f]);
	});
}

function fillCustomerFromParty(frm, doctype, partyField, customerField) {
	const party = frm.doc[partyField];
	if (!party || frm.doc.customer) return;
	frappe.call({
		method: "frappe.client.get_value",
		args: { doctype: doctype, name: party, fieldname: customerField },
		callback: (r) => {
			const val = r.message && r.message[customerField];
			if (val && !frm.doc.customer) frm.set_value("customer", val);
		},
	});
}

frappe.ui.form.on("Sales Invoice", {
	refresh(frm) {
		enforcePartyVisibility(frm);
		resolvePartyScope(frm);
	},
	company(frm) {
		resolvePartyScope(frm);
	},
	healthcare_patient(frm) {
		fillCustomerFromParty(frm, "Healthcare Patient", "healthcare_patient", "billing_customer");
	},
	education_student(frm) {
		fillCustomerFromParty(frm, "Education Student", "education_student", "customer");
	},
});
