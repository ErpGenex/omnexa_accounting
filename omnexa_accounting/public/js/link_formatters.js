frappe.provide("frappe.form.link_formatters");

function formatCodeName(code, name, fallback) {
	const c = (code || "").toString().trim();
	const n = (name || "").toString().trim();
	const f = (fallback || "").toString().trim();
	if (c && n) return `${c} - ${n}`;
	if (n) return n;
	if (c) return c;
	return f;
}

frappe.form.link_formatters.Item = function (value, doc) {
	const itemCode = doc?.item_code || value || "";
	const itemName = doc?.item_name || "";
	return formatCodeName(itemCode, itemName, value);
};

frappe.form.link_formatters.Customer = function (value, doc) {
	const customerCode = doc?.customer_code || "";
	const customerName = doc?.customer_name || value || "";
	return formatCodeName(customerCode, customerName, value);
};

frappe.form.link_formatters.Supplier = function (value, doc) {
	const supplierCode = doc?.supplier_code || "";
	const supplierName = doc?.supplier_name || value || "";
	return formatCodeName(supplierCode, supplierName, value);
};

frappe.form.link_formatters["Chart of Account"] = function (value, doc) {
	const accountNumber = doc?.account_number || "";
	const accountName = doc?.account_name || value || "";
	return formatCodeName(accountNumber, accountName, value);
};

/* ---------------------------------------------------------------------------
 * Org-scope link filters
 * Keeps desk link pickers coherent with save-time org validation:
 *  - untagged masters ("") are always eligible;
 *  - masters tagged with the document activity are eligible;
 *  - masters tagged with a *system* activity (is_system=1) are treated as
 *    untagged by activity_coherence, so they stay eligible too.
 * System activity names are cached per browser session.
 * ------------------------------------------------------------------------- */
window.OmnexaOrgScope = (function () {
	const SYS_KEY = "omx_system_activities_v1";
	let _sys; // undefined = not loaded yet

	function _cached() {
		if (_sys !== undefined) return _sys;
		try {
			const v = JSON.parse(sessionStorage.getItem(SYS_KEY) || "null");
			_sys = Array.isArray(v) ? v : [];
		} catch (e) {
			_sys = [];
		}
		return _sys;
	}

	function load() {
		if (_sys !== undefined) return Promise.resolve(_sys);
		return frappe.db
			.get_list("Activity", {
				filters: { is_system: 1 },
				fields: ["name"],
				limit_page_length: 0,
			})
			.then((rows) => {
				_sys = (rows || []).map((r) => r.name);
				try {
					sessionStorage.setItem(SYS_KEY, JSON.stringify(_sys));
				} catch (e) {}
				return _sys;
			})
			.catch(() => {
				_sys = [];
				return _sys;
			});
	}

	/* ``activity`` ``in`` filter matching validation semantics, or null when
	   no activity constraint applies. includeSystem=false mirrors validators
	   that do NOT exempt system-tagged masters (e.g. Project). */
	function activityIn(activity, includeSystem) {
		const act = (activity || "").trim();
		if (!act) return null;
		const allowed = ["", act];
		if (includeSystem !== false) {
			for (const s of _cached()) {
				if (!allowed.includes(s)) allowed.push(s);
			}
		}
		return ["in", allowed];
	}

	return { load, activityIn, systemActivities: _cached };
})();
