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

frappe.ui.form.on("Purchase Invoice", {
	refresh(frm) {
		enforcePartyVisibility(frm);
		resolvePartyActivity(frm);
	},
	company(frm) {
		resolvePartyActivity(frm);
	},
});
