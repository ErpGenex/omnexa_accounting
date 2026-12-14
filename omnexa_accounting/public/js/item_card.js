// Mirrors ManufacturingBOM._validate_item_profile: any non-Service item that
// is manufacturable or a product/kit type can carry a BOM.
function is_bom_eligible(doc) {
	if (!doc || !doc.name || doc.__islocal) return false;
	if (doc.product_type === "Service") return false;
	return Boolean(doc.can_be_manufactured) ||
		["Traditional Product", "Kit"].includes(doc.product_type);
}

function omnexa_item_activity_query() {
	const ctx = (frappe.boot && frappe.boot.omnexa_view_context) || {};
	const args = {
		query: "omnexa_core.omnexa_core.session_context.search_activities_for_link",
	};
	if (ctx.view_all_branches && ctx.company) {
		args.company = ctx.company;
	} else if (ctx.branch) {
		args.branch = ctx.branch;
	} else if (ctx.company) {
		args.company = ctx.company;
	}
	return args;
}

frappe.ui.form.on("Item", {
	refresh(frm) {
		frm.set_query("activity", omnexa_item_activity_query);
		if (frm.is_new()) return;

		if (is_bom_eligible(frm.doc)) {
			frm.add_custom_button(__("Bills of Materials"), () => {
				frappe.route_options = { item: frm.doc.name };
				frappe.set_route("List", "Manufacturing BOM");
			});

			frm.add_custom_button(__("New BOM"), () => {
				const defaults = {
					item: frm.doc.name,
					output_qty: 1,
				};
				if (frm.doc.company) defaults.company = frm.doc.company;
				if (frm.doc.branch) defaults.branch = frm.doc.branch;
				frappe.new_doc("Manufacturing BOM", defaults);
			});
		}

		frm.add_custom_button(__("Item Movements"), () => {
			if (!frm.doc.company) {
				frappe.msgprint(__("Set Company on the Item to filter movements."));
				return;
			}
			frappe.route_options = {
				company: frm.doc.company,
				item: frm.doc.name,
			};
			frappe.set_route("query-report", "Stock Movement");
		});

		frm.add_custom_button(__("Auto Reorder PR"), async () => {
			if (!frm.doc.company) {
				frappe.msgprint(__("Set Company on the Item first."));
				return;
			}
			const branch = frappe.defaults.get_user_default("Branch") || "";
			const r = await frappe.call({
				method: "omnexa_core.omnexa_core.inventory.api.create_purchase_request_from_reorder",
				args: {
					company: frm.doc.company,
					branch: branch,
					limit: 200,
					min_suggested_qty: 0.0001,
				},
				freeze: true,
				freeze_message: __("Creating Purchase Request from reorder suggestions..."),
			});
			if (r?.message?.created) {
				frappe.msgprint(__("Purchase Request created: {0}", [r.message.created]));
				return;
			}
			frappe.msgprint(__(r?.message?.skipped || "No Purchase Request created."));
		});
	},
	product_type(frm) {
		frm.refresh();
	},
	can_be_manufactured(frm) {
		frm.refresh();
	},
});

