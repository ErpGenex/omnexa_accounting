function resolvePartyActivity(frm) {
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
}

function enforcePartyVisibility(frm) {
	const act = frm.doc.party_activity;
	const map = {
		healthcare_patient: "Healthcare",
		education_student: "Education",
	};
	Object.keys(map).forEach((f) => {
		const df = frm.get_field(f);
		if (!df) return;
		df.df.depends_on = `eval:doc.party_activity == '${map[f]}'`;
		frm.toggle_display(f, act === map[f]);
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
		resolvePartyActivity(frm);
	},
	company(frm) {
		resolvePartyActivity(frm);
	},
	healthcare_patient(frm) {
		fillCustomerFromParty(frm, "Healthcare Patient", "healthcare_patient", "billing_customer");
	},
	education_student(frm) {
		fillCustomerFromParty(frm, "Education Student", "education_student", "customer");
	},
});
