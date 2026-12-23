/* Journal Entry — live balance summary + account picker hardening.
 * Additive UI only: no posting logic changes; server validation untouched.
 */
function _je_row(frm, cdt, cdn) {
	const bag = locals[cdt];
	if (bag && bag[cdn]) return bag[cdn];
	return ((frm.doc.accounts) || []).find((r) => r.name === cdn);
}

/* Row activity is the only activity that constrains account/project picks
   (journal_entry._validate_accounts compares against row.activity only). */
function _je_activity_filter(frm, cdt, cdn, includeSystem) {
	const row = _je_row(frm, cdt, cdn) || {};
	if (!window.OmnexaOrgScope) return null;
	return OmnexaOrgScope.activityIn(row.activity, includeSystem);
}

frappe.ui.form.on("Journal Entry", {
	setup(frm) {
		if (window.OmnexaOrgScope) OmnexaOrgScope.load();
		frm.set_query("accounts.account", (doc, cdt, cdn) => {
			const filters = {
				company: frm.doc.company || "",
				is_group: 0,
			};
			// Untagged + system-activity accounts stay eligible; a dynamically
			// tagged account must match the row activity (validation parity).
			const actF = _je_activity_filter(frm, cdt, cdn, true);
			if (actF) filters.activity = actF;
			return { filters };
		});
		frm.set_query("project", "accounts", (doc, cdt, cdn) => {
			const filters = {};
			if (frm.doc.company) filters.company = frm.doc.company;
			// Project activity is NOT exempted for system tags by validation —
			// only untagged or exactly-matching projects are pickable.
			const actF = _je_activity_filter(frm, cdt, cdn, false);
			if (actF) filters.activity = actF;
			return { filters };
		});
	},
	refresh(frm) {
		render_balance_bar(frm);
	},
	company(frm) {
		refresh_account_queries(frm);
		render_balance_bar(frm);
	},
	accounts_add(frm) {
		// Adopt the document activity on new rows — per-line overrides remain
		// possible for genuine inter-activity entries.
		const rows = frm.doc.accounts || [];
		const row = rows[rows.length - 1];
		if (row && !row.activity && frm.doc.activity) {
			frappe.model.set_value(row.doctype, row.name, "activity", frm.doc.activity);
		}
		render_balance_bar(frm);
	},
	accounts_remove(frm) { render_balance_bar(frm); },
	accounts_on_form_created(frm) {
		// child grid events bubble through the parent form
	},
});

frappe.ui.form.on("Journal Entry Account", {
	debit(frm) { render_balance_bar(frm); },
	credit(frm) { render_balance_bar(frm); },
	accounts_row_remove(frm) { render_balance_bar(frm); },
	project(frm, cdt, cdn) {
		const row = _je_row(frm, cdt, cdn);
		if (!row || !row.project) return;
		frappe.db.get_value("Project", row.project, "activity").then((r) => {
			const p_activity = r && r.message ? r.message.activity : null;
			if (!p_activity) return;
			if (!row.activity) {
				frappe.model.set_value(cdt, cdn, "activity", p_activity);
			} else if (row.activity !== p_activity) {
				frappe.msgprint({
					message: __("Project {0} belongs to activity {1}, but this row is scoped to {2}.", [
						row.project, p_activity, row.activity,
					]),
					indicator: "orange",
					title: __("Activity"),
				});
			}
		});
	},
	account(frm, cdt, cdn) {
		// Adopt a dynamically-tagged account's activity when the row has none.
		const row = _je_row(frm, cdt, cdn);
		if (!row || !row.account || row.activity) return;
		frappe.db.get_value("Chart of Account", row.account, ["activity"]).then((r) => {
			const acc_activity = r && r.message ? r.message.activity : null;
			if (!acc_activity) return;
			frappe.db.get_value("Activity", acc_activity, "is_system").then((s) => {
				if (s && s.message && !s.message.is_system) {
					frappe.model.set_value(cdt, cdn, "activity", acc_activity);
				}
			});
		});
	},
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
