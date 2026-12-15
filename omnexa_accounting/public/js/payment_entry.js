frappe.ui.form.on("Payment Entry", {
	async onload(frm) {
		if (!frm.is_new()) {
			return;
		}
		await set_company_branch_defaults(frm);
	},

	async refresh(frm) {
		if (!frm.is_new()) {
			return;
		}
		if (!frm.doc.company || !frm.doc.branch) {
			await set_company_branch_defaults(frm);
		}
	},

	setup(frm) {
		frm.set_query("party", () => {
			// Parties are shared masters — no company/branch/activity binding.
			return { filters: {} };
		});
	},
	paid_amount(frm) {
		render_paid_bar(frm);
	},
	references_add(frm) {
		render_paid_bar(frm);
	},
	references_remove(frm) {
		render_paid_bar(frm);
	},
});

frappe.ui.form.on("Payment Entry Reference", {
	allocated_amount(frm) {
		render_paid_bar(frm);
	},
});

function pe_totals(frm) {
	let allocated = 0;
	(frm.doc.references || []).forEach((r) => {
		allocated += flt(r.allocated_amount);
	});
	const paid = flt(frm.doc.paid_amount);
	return { paid, allocated, diff: paid - allocated };
}

function render_paid_bar(frm) {
	if (!frm.doc || frm.doc.doctype !== "Payment Entry") return;
	const hasRefs = (frm.doc.references || []).length > 0;
	const { paid, allocated, diff } = pe_totals(frm);
	if (!hasRefs && !paid) return;
	const balanced = Math.abs(diff) < 0.005;
	const fmt = (v) => format_currency(v, frm.doc.company_currency || frappe.boot.sysdefaults.currency);
	const label = !hasRefs
		? __("بدون مراجع — سند دفعة مقدمة/عامة")
		: balanced
			? __("متوازن ✓")
			: __("فرق {0}", [fmt(Math.abs(diff))]);
	const color = !hasRefs ? "#8a8172" : balanced ? "#3f7d4e" : "#a5443a";
	const html = `
		<div class="pe-balance-bar" style="display:flex;gap:18px;align-items:center;flex-wrap:wrap;
			background:#f8f5ee;border:1px solid #efe9dc;border-radius:10px;padding:8px 14px;margin:10px 0;font-size:13px">
			<span><b>${__("المدفوع")}</b> ${fmt(paid)}</span>
			<span><b>${__("المخصص")}</b> ${fmt(allocated)}</span>
			<span style="color:${color};font-weight:700">${label}</span>
		</div>`;
	const $wrap = $(frm.wrapper);
	let $bar = $wrap.find(".pe-balance-bar");
	const $refs = frm.fields_dict.references && frm.fields_dict.references.$wrapper;
	if ($bar.length) {
		$bar.replaceWith(html);
	} else if ($refs && $refs.length) {
		$refs.after(html);
	} else {
		$wrap.find(".form-page").first().prepend(html);
	}
}

async function set_company_branch_defaults(frm) {
	const defaultCompany = frappe.defaults.get_user_default("Company");
	const defaultBranch = frappe.defaults.get_user_default("Branch");

	if (defaultCompany && !frm.doc.company) {
		await frm.set_value("company", defaultCompany);
	}
	if (defaultBranch && !frm.doc.branch) {
		await frm.set_value("branch", defaultBranch);
	}

	if (!frm.doc.company || !frm.doc.branch) {
		const r = await frappe.call({
			method: "omnexa_accounting.permissions.get_logged_in_company_branch",
		});
		const company = r?.message?.company;
		const branch = r?.message?.branch;
		if (company && !frm.doc.company) {
			await frm.set_value("company", company);
		}
		if (branch && !frm.doc.branch) {
			await frm.set_value("branch", branch);
		}
	}
}

// Open in Document Studio (same studio design as Sales Invoice Studio)
frappe.ui.form.on("Payment Entry", {
	refresh(frm) {
		render_paid_bar(frm);
		frm.add_custom_button(__("Studio"), function () {
			var args = { doctype: frm.doctype };
			if (frm.is_new()) args.new = 1; else args.name = frm.doc.name;
			frappe.set_route("doc-studio", args);
		});
	},
});
