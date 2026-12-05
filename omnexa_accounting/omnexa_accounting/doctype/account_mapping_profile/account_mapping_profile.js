// Copyright (c) 2026, Omnexa and contributors
// License: MIT. See license.txt

frappe.ui.form.on("Account Mapping Profile", {
	setup(frm) {
		frm.set_query("scope_doctype", () => ({
			filters: { istable: 0 }
		}));
	},
	scope_type(frm) {
		const map = {
			"Company": "Company",
			"Branch": "Branch",
			"Branch Activity": "Branch Activity",
			"Project": "Project"
		};
		frm.set_value("scope_doctype", map[frm.doc.scope_type] || "");
		frm.set_value("scope_link", "");
		frm.refresh_field("scope_link");
	}
});
