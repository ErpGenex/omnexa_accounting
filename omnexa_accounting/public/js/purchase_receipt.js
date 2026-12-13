frappe.ui.form.on("Purchase Receipt", {
	async onload(frm) {
		if (!frm.is_new()) return;
		await set_company_branch_defaults(frm);
	},
	async refresh(frm) {
		if (!frm.is_new()) return;
		if (!frm.doc.company || !frm.doc.branch) {
			await set_company_branch_defaults(frm);
		}
	},
	setup(frm) {
		frm.set_query("supplier", () => {
			// Suppliers are shared masters — no company/branch/activity binding.
			return { filters: { status: "Active" } };
		});
		frm.set_query("purchase_order", () => {
			const filters = {};
			if (frm.doc.company) filters.company = frm.doc.company;
			if (frm.doc.branch) filters.branch = frm.doc.branch;
			return { filters };
		});
	},
});

async function set_company_branch_defaults(frm) {
	const defaultCompany = frappe.defaults.get_user_default("Company");
	const defaultBranch = frappe.defaults.get_user_default("Branch");
	if (defaultCompany && !frm.doc.company) await frm.set_value("company", defaultCompany);
	if (defaultBranch && !frm.doc.branch) await frm.set_value("branch", defaultBranch);
	if (!frm.doc.company || !frm.doc.branch) {
		const r = await frappe.call({
			method: "omnexa_accounting.permissions.get_logged_in_company_branch",
		});
		if (r?.message?.company && !frm.doc.company) await frm.set_value("company", r.message.company);
		if (r?.message?.branch && !frm.doc.branch) await frm.set_value("branch", r.message.branch);
	}
}

// Open in Document Studio (same studio design as Sales Invoice Studio)
frappe.ui.form.on("Purchase Receipt", {
	refresh(frm) {
		frm.add_custom_button(__("Studio"), function () {
			var args = { doctype: frm.doctype };
			if (frm.is_new()) args.new = 1; else args.name = frm.doc.name;
			frappe.set_route("doc-studio", args);
		});
	},
});
