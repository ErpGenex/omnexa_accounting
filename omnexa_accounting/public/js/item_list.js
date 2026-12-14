// Item list: scope the Activity standard filter to dynamic activities
// assigned to the branch/company selected in the top bar.
//
// The standard filter is a page_form Link control stored in
// ``page.fields_dict['activity']`` — its link search honours an
// instance-level ``get_query`` (see frappe/form/controls/link.js).
(function () {
	"use strict";

	function scoped_activity_query() {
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

	function patch_activity_filter(listview) {
		try {
			const fields = listview && listview.page && listview.page.fields_dict;
			const field = fields && fields.activity;
			if (field && !field._omnexa_activity_scope_patched) {
				field.get_query = scoped_activity_query;
				field._omnexa_activity_scope_patched = true;
			}
		} catch (e) {
			// page_form not built yet — retried below
		}
	}

	function patch_with_retry(listview, tries) {
		patch_activity_filter(listview);
		const fields = listview && listview.page && listview.page.fields_dict;
		if ((!fields || !fields.activity || !fields.activity._omnexa_activity_scope_patched) && (tries || 0) < 10) {
			setTimeout(() => patch_with_retry(listview, (tries || 0) + 1), 200);
		}
	}

	frappe.listview_settings = frappe.listview_settings || {};
	const prev = frappe.listview_settings.Item;
	frappe.listview_settings.Item = Object.assign({}, prev, {
		onload(listview) {
			patch_with_retry(listview, 0);
			if (prev && typeof prev.onload === "function") prev.onload(listview);
		},
		refresh(listview) {
			patch_activity_filter(listview);
			if (prev && typeof prev.refresh === "function") prev.refresh(listview);
		},
	});
})();
