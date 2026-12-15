/* Journal Entry — live balance summary + account picker hardening.
 * Additive UI only: no posting logic changes; server validation untouched.
 */
frappe.ui.form.on("Journal Entry", {
	setup(frm) {
		frm.set_query("accounts.account", () => ({
			filters: {
				company: frm.doc.company || "",
				is_group: 0,
			},
		}));
	},
	refresh(frm) {
		render_balance_bar(frm);
	},
	company(frm) {
		refresh_account_queries(frm);
		render_balance_bar(frm);
	},
	accounts_add(frm) { render_balance_bar(frm); },
	accounts_remove(frm) { render_balance_bar(frm); },
	accounts_on_form_created(frm) {
		// child grid events bubble through the parent form
	},
});

frappe.ui.form.on("Journal Entry Account", {
	debit(frm) { render_balance_bar(frm); },
	credit(frm) { render_balance_bar(frm); },
	accounts_row_remove(frm) { render_balance_bar(frm); },
});

function refresh_account_queries(frm) {
	// re-apply after company changes so stale links can't be picked
	if (frm.fields_dict.accounts && frm.fields_dict.accounts.grid) {
		frm.fields_dict.accounts.grid.refresh();
	}
}

function je_totals(frm) {
	let debit = 0, credit = 0;
	(frm.doc.accounts || []).forEach((r) => {
		debit += flt(r.debit);
		credit += flt(r.credit);
	});
	return { debit, credit, diff: debit - credit };
}

function render_balance_bar(frm) {
	if (!frm.doc || frm.doc.doctype !== "Journal Entry") return;
	const { debit, credit, diff } = je_totals(frm);
	const balanced = Math.abs(diff) < 0.005;
	const fmt = (v) => format_currency(v, frm.doc.company_currency || frappe.boot.sysdefaults.currency);
	const label = balanced
		? __("متوازن ✓ Balanced")
		: __("فرق {0}", [fmt(Math.abs(diff))]);
	const color = balanced ? "#3f7d4e" : "#a5443a";
	const html = `
		<div class="je-balance-bar" style="display:flex;gap:18px;align-items:center;flex-wrap:wrap;
			background:#f8f5ee;border:1px solid #efe9dc;border-radius:10px;padding:8px 14px;margin:10px 0;font-size:13px">
			<span><b>${__("إجمالي المدين")}</b> ${fmt(debit)}</span>
			<span><b>${__("إجمالي الدائن")}</b> ${fmt(credit)}</span>
			<span style="color:${color};font-weight:700">${label}</span>
		</div>`;
	let $bar = frm.wrapper.find(".je-balance-bar");
	if (!$bar.length) {
		// insert right after the accounts grid section for visibility
		const $grid = frm.fields_dict.accounts && frm.fields_dict.accounts.$wrapper;
		if ($grid && $grid.length) {
			$grid.after(html);
		} else {
			$(frm.wrapper).find(".form-page").first().prepend(html);
		}
		$bar = frm.wrapper.find(".je-balance-bar");
	} else {
		$bar.replaceWith(html);
		$bar = frm.wrapper.find(".je-balance-bar");
	}
	$bar.attr("data-balanced", balanced ? "1" : "0");
}
