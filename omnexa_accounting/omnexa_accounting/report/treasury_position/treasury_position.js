// Copyright (c) 2026, Omnexa and contributors
// License: MIT. See license.txt

frappe.query_reports["Treasury Position"] = {
	filters: [
		{
			fieldname: "company",
			label: __("Company"),
			fieldtype: "Link",
			options: "Company",
			reqd: 1,
		},
		{
			fieldname: "branch",
			label: __("Branch"),
			fieldtype: "Link",
			options: "Branch",
		},
		{
			fieldname: "activity",
			label: __("Activity"),
			fieldtype: "Link",
			options: "Activity",
		},
	],
};
