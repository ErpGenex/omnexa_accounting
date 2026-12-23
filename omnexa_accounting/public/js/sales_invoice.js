frappe.ui.form.on("Sales Invoice", {
	async onload(frm) {
		if (window.OmnexaOrgScope) OmnexaOrgScope.load();
		if (!frm.is_new()) {
			return;
		}
		await set_company_branch_defaults(frm);
		await apply_sales_invoice_form_defaults(frm);
	},

	async refresh(frm) {
		frm._sis_serial_icons_bound = frm._sis_serial_icons_bound || bind_serial_grid_icons(frm);
		frm._sis_grid_extras_bound = frm._sis_grid_extras_bound || bind_items_grid_extras(frm);
		sisConfigureItemsGrid(frm);

		frm.add_custom_button(__("Save & Submit"), () => {
			frm.savesubmit();
		}, __("Actions"));

		frm.add_custom_button(__("ERPGenex Print"), () => {
			sisPrintInvoice(frm);
		}, __("Actions"));

		if (frm.is_new()) {
			if (!frm.doc.company || !frm.doc.branch) {
				await set_company_branch_defaults(frm);
			}
			await ensure_default_warehouse(frm);
			return;
		}

		frm.add_custom_button(__("View Posting Journal Entry"), async () => {
			let je = frm.doc.posting_journal_entry;
			if (!je) {
				const r = await frappe.call({
					method: "omnexa_accounting.utils.ledger_tools.get_invoice_posting_journal_entry",
					args: {
						doctype: "Sales Invoice",
						docname: frm.doc.name,
						company: frm.doc.company,
						branch: frm.doc.branch,
					},
				});
				je = r.message;
			}
			if (je) {
				frappe.set_route("Form", "Journal Entry", je);
				return;
			}
			frappe.msgprint(__("No posting Journal Entry found for this invoice."));
		});

		frm.add_custom_button(__("Item Movements"), async () => {
			const first = (frm.doc.items || []).find((r) => r.item);
			if (!first?.item) {
				frappe.msgprint(__("No item rows found."));
				return;
			}
			frappe.route_options = {
				company: frm.doc.company,
				from_date: frm.doc.posting_date,
				to_date: frm.doc.posting_date,
				item: first.item,
			};
			frappe.set_route("query-report", "Stock Movement");
		});

		frm.add_custom_button(__("Create Shipment"), async () => {
			const r = await frappe.call({
				method: "omnexa_accounting.utils.shipment.create_shipment_from_invoice",
				args: {
					doctype: "Sales Invoice",
					docname: frm.doc.name,
					carrier: frm.doc.shipment_carrier || undefined,
				},
			});
			const shipment = r?.message?.shipment;
			if (!shipment) {
				return;
			}
			await frm.reload_doc();
			frappe.set_route("Form", "Shipment", shipment);
		});
	},

	setup(frm) {
		frm.set_query("project_reference", () => {
			const filters = {};
			if (frm.doc.company) filters.company = frm.doc.company;
			return { filters };
		});
		frm.set_query("project_task_reference", () => {
			const filters = {};
			if (frm.doc.company) filters.company = frm.doc.company;
			if (frm.doc.project_reference) filters.project = frm.doc.project_reference;
			return { filters };
		});

		frm.set_query("default_tax_rule", () => {
			const filters = {};
			if (frm.doc.company) filters.company = frm.doc.company;
			if (frm.doc.tax_category) filters.tax_category = frm.doc.tax_category;
			return { filters };
		});
		frm.set_query("shipment_carrier", () => {
			const filters = { is_active: 1 };
			if (frm.doc.company) filters.company = ["in", ["", frm.doc.company]];
			return { filters };
		});
		frm.set_query("shipment_record", () => ({
			filters: {
				invoice_doctype: "Sales Invoice",
				invoice_name: frm.doc.name || "",
			},
		}));
		frm.set_query("shipment_reference", () => {
			const filters = { invoice_doctype: "Sales Invoice" };
			if (frm.doc.name) filters.invoice_name = frm.doc.name;
			if (frm.doc.company) filters.company = frm.doc.company;
			return { filters };
		});

		frm.set_query("project", () => {
			const filters = {};
			if (frm.doc.company) filters.company = frm.doc.company;
			// Only projects coherent with the document activity are pickable —
			// untagged projects stay eligible (matches validate_org_dimensions).
			if (frm.doc.activity) filters.activity = ["in", [frm.doc.activity, ""]];
			return { filters };
		});

		frm.set_query("set_warehouse", () => {
			const filters = { disabled: 0 };
			if (frm.doc.company) filters.company = frm.doc.company;
			// Untagged warehouses are shared; warehouses tagged with a *system*
			// activity are also treated as untagged by validation — keep them
			// eligible (mirrors activity_coherence._check_warehouse).
			const actF = window.OmnexaOrgScope && OmnexaOrgScope.activityIn(frm.doc.activity, true);
			if (actF) filters.activity = actF;
			return { filters };
		});
		frm.set_query("price_list", () => ({ filters: { disabled: 0 } }));

		frm.set_query("customer", () => {
			const filters = { status: "Active" };
			if (frm.doc.company) {
				filters.company = frm.doc.company;
			}
			return { filters };
		});

		frm.set_query("item", "items", () => {
			const filters = {
				disabled: 0,
				is_sales_item: 1,
			};
			if (frm.doc.company) {
				filters.company = frm.doc.company;
			}
			return { filters };
		});
	},

	update_stock(frm) {
		frm._sis_stock_flow_manual = true;
		frm.toggle_reqd("set_warehouse", !!frm.doc.update_stock);
	},
	delivery_note(frm) {
		frm._sis_stock_flow_manual = true;
	},
	is_pos(frm) {
		frm._sis_stock_flow_manual = true;
	},
	payment_mode(frm) {
		if (frm.doc.payment_mode === "Cash") {
			frm.set_value("due_date", frm.doc.posting_date);
			frappe.show_alert({ message: __("Cash mode: Due Date = Posting Date"), indicator: "green" });
		} else if (frm.doc.payment_mode === "Installment") {
			frappe.show_alert({
				message: __("Installment mode: add at least 2 rows in Payment Schedule"),
				indicator: "orange",
			});
		}
	},
	posting_date(frm) {
		if (!frm.is_new() || frm.doc.due_date || frm.doc.payment_mode === "Cash") {
			return;
		}
		apply_sales_invoice_due_date_default(frm);
	},
	customer(frm) {
		if (!frm.is_new() || frm.doc.due_date) {
			return;
		}
		apply_sales_invoice_due_date_default(frm);
	},
	async project(frm) {
		// Keep the document activity coherent with the chosen project —
		// save-time validators reject mismatches (validate_org_dimensions).
		const project = frm.doc.project;
		if (!project) return;
		const p_activity = await frappe.db.get_value("Project", project, "activity");
		if (!p_activity) return;
		if (!frm.doc.activity) {
			frm.set_value("activity", p_activity);
		} else if (frm.doc.activity !== p_activity) {
			frappe.msgprint({
				title: __("Activity mismatch"),
				message: __(
					"Project {0} belongs to activity {1}, but this invoice is scoped to {2}. Pick a project from activity {2} or change the top-bar activity.",
					[project, p_activity, frm.doc.activity]
				),
				indicator: "orange",
			});
		}
	},
	price_list(frm) {
		// re-price all item rows through Item Price / Pricing Rule
		(frm.doc.items || []).forEach((r) => {
			if (r.item && r.name) {
				sisApplyPriceList(frm, "Sales Invoice Item", r.name, r);
			}
		});
	},

	// live totals — mirror sales_invoice.py _set_amounts() on the client so
	// row amounts and invoice totals update without waiting for save
	shipping_cost(frm) {
		sisRecalcTotals(frm);
	},
	tax_rate(frm) {
		sisRecalcTotals(frm);
	},
	invoice_tax_amount(frm) {
		sisRecalcTotals(frm);
	},
	default_tax_rule(frm) {
		sisRecalcTotals(frm);
	},
	tax_category(frm) {
		sisRecalcTotals(frm);
	},
	items_add(frm) {
		sisRecalcTotals(frm);
	},
	items_delete(frm) {
		sisRecalcTotals(frm);
	},
});

// fills the whole row from the Item master — same behaviour as the
// Sales Invoice Studio page (price, UOM, name, description, tax rule)
async function sisApplyItemToRow(frm, cdt, cdn, itemName) {
	const row = locals[cdt] && locals[cdt][cdn];
	if (!row || !itemName || row._sis_filling) return;
	row._sis_filling = true;
	try {
		const meta = await sisItemMeta(itemName);
		if (!meta) return;
		const jobs = [];
		const set = (fn, v) => {
			if (v === undefined || v === null || v === "") return;
			if (fn === "item" && row.item === v) return;
			jobs.push(frappe.model.set_value(cdt, cdn, fn, v));
		};
		set("item", itemName);
		set("item_code", meta.item_code);
		set("item_name", meta.item_name);
		set("description", meta.description || meta.item_name);
		set("uom", meta.sales_uom || meta.stock_uom);
		if (flt(meta.standard_selling_rate)) {
			set("rate", meta.standard_selling_rate);
			// mirror _set_amounts() so the row total updates before save
			const amt = flt(row.qty) * flt(meta.standard_selling_rate) *
				(1 - flt(row.discount_percentage) / 100);
			if (amt) jobs.push(frappe.model.set_value(cdt, cdn, "amount", Math.round(amt * 100) / 100));
		}
		if (!flt(row.tax_rule) && meta.default_tax_rule) set("tax_rule", meta.default_tax_rule);
		row.has_serial = (meta.has_serial_no || meta.has_batch_no) ? 1 : 0;
		await Promise.all(jobs);
		await sisApplyPriceList(frm, cdt, cdn, row);
		frm.dirty();
	} finally {
		row._sis_filling = false;
	}
}

frappe.ui.form.on("Sales Invoice Item", {
	async item(frm, cdt, cdn) {
		const row = locals[cdt][cdn];
		if (!row.item || row._sis_filling) {
			return;
		}
		await sisApplyItemToRow(frm, cdt, cdn, row.item);
		sisAutoStockFlow(frm);
		sisRefreshRowSerialIcon(frm, cdn);
	},

	async item_code(frm, cdt, cdn) {
		const row = locals[cdt][cdn];
		if (!row.item_code || row._sis_filling) {
			return;
		}
		const matches = await frappe.db.get_list("Item", {
			fields: ["name"],
			filters: {
				item_code: row.item_code,
				disabled: 0,
				is_sales_item: 1,
			},
			limit: 2,
		});
		if (matches.length !== 1) {
			return;
		}
		if (row.item !== matches[0].name) {
			await frappe.model.set_value(cdt, cdn, "item", matches[0].name);
		}
		await sisApplyItemToRow(frm, cdt, cdn, matches[0].name);
		sisAutoStockFlow(frm);
		sisRefreshRowSerialIcon(frm, cdn);
	},

	qty(frm, cdt, cdn) {
		sisAutoStockFlow(frm);
		sisRecalcTotals(frm);
	},
	rate(frm) {
		sisRecalcTotals(frm);
	},
	discount_percentage(frm) {
		sisRecalcTotals(frm);
	},
	tax_rule(frm) {
		sisRecalcTotals(frm);
	},
});

frappe.ui.form.on("Sales Invoice Charge", {
	amount(frm) {
		sisRecalcTotals(frm);
	},
	tax_rule(frm) {
		sisRecalcTotals(frm);
	},
	description(frm) {
		sisRecalcTotals(frm);
	},
});

// ---------------------------------------------------------------------------
// form defaults (company/branch, tax category, due date)
// ---------------------------------------------------------------------------

async function apply_sales_invoice_form_defaults(frm) {
	if (!frm.is_new()) {
		return;
	}
	let defaults = null;
	try {
		const r = await frappe.call({
			method: "omnexa_accounting.omnexa_accounting.doctype.sales_invoice.sales_invoice.get_form_defaults",
		});
		defaults = r.message || {};
	} catch (e) {
		return;
	}
	if (defaults.tax_category && frm.fields_dict.tax_category && !frm.doc.tax_category) {
		await frm.set_value("tax_category", defaults.tax_category);
	}
	frm._omnexa_default_due_days = defaults.due_days || 7;
	await apply_sales_invoice_due_date_default(frm);
}

async function apply_sales_invoice_due_date_default(frm) {
	if (!frm.is_new() || frm.doc.due_date || frm.doc.payment_mode === "Cash" || !frm.doc.posting_date) {
		return;
	}
	const days = frm._omnexa_default_due_days || 7;
	await frm.set_value("due_date", frappe.datetime.add_days(frm.doc.posting_date, days));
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

// ---------------------------------------------------------------------------
// automatic stock flow defaults
// ---------------------------------------------------------------------------

async function ensure_default_warehouse(frm) {
	if (frm.doc.set_warehouse || !frm.doc.company) {
		return;
	}
	const has_stock = await sisHasStockItem(frm);
	if (!has_stock) {
		return;
	}
	try {
		const r = await frappe.call({
			method: "omnexa_accounting.utils.party_search.get_default_warehouse",
			args: {
				company: frm.doc.company,
				activity: frm.doc.activity || null,
				branch: frm.doc.branch || null,
			},
		});
		const wh = r?.message;
		if (wh) {
			await frm.set_value("set_warehouse", wh);
		}
	} catch (e) {
		/* non-blocking */
	}
}

async function sisHasStockItem(frm) {
	for (const row of frm.doc.items || []) {
		if (!row.item) continue;
		const meta = await sisItemMeta(row.item);
		if (meta && meta.is_stock_item) return true;
	}
	return false;
}

async function sisAutoStockFlow(frm) {
	if (frm.doc.is_return || frm.doc.is_pos || frm.doc.delivery_note) {
		return;
	}
	if (frm._sis_stock_flow_manual) {
		return;
	}
	const row = (frm.doc.items || []).find((r) => r.item);
	if (!row) return;
	const meta = await sisItemMeta(row.item);
	if (!meta || !meta.is_stock_item) {
		return;
	}
	if (!frm.doc.set_warehouse) {
		await ensure_default_warehouse(frm);
	}
	if (!frm.doc.update_stock) {
		await frm.set_value("update_stock", 1);
	}
}

async function sisApplyPriceList(frm, cdt, cdn, row) {
	if (!frm.doc.price_list || !row || !row.item) return;
	try {
		const r = await frappe.call({
			method: "omnexa_accounting.api.get_item_price",
			args: {
				item: row.item,
				price_list: frm.doc.price_list,
				uom: row.uom,
				qty: row.qty,
				customer: frm.doc.customer,
				for_: "selling",
			},
		});
		const rate = r && r.message ? flt(r.message.price_rate) : 0;
		if (!rate || flt(row.rate) === rate) return;
		row._sis_filling = true;
		try {
			await frappe.model.set_value(cdt, cdn, "rate", rate);
			const amt = flt(row.qty) * rate * (1 - flt(row.discount_percentage) / 100);
			if (amt) {
				await frappe.model.set_value(cdt, cdn, "amount", Math.round(amt * 100) / 100);
			}
		} finally {
			row._sis_filling = false;
		}
	} catch (e) {
		// price lookup is best-effort — never block item entry
	}
}

async function sisItemMeta(item) {
	if (!item) return null;
	if (!window._sisItemMetaCache) window._sisItemMetaCache = {};
	if (!window._sisItemMetaCache[item]) {
		window._sisItemMetaCache[item] = frappe.db.get_value(
			"Item", item,
			["item_code", "item_name", "is_stock_item", "has_serial_no", "has_batch_no",
			 "warranty_enabled", "warranty_period", "warranty_period_unit",
			 "warranty_start_event", "warranty_policy", "stock_uom", "sales_uom",
			 "standard_selling_rate", "default_tax_rule", "description"]
		).then((r) => r.message || {});
	}
	return window._sisItemMetaCache[item];
}

// ---------------------------------------------------------------------------
// live totals — client mirror of sales_invoice.py _set_amounts()
// ---------------------------------------------------------------------------

var _sisTaxRuleCache = {};

async function sisTaxRuleMeta(name) {
	if (!name) return null;
	if (!_sisTaxRuleCache[name]) {
		_sisTaxRuleCache[name] = frappe.db.get_value(
			"Tax Rule", name, ["rate", "tax_type", "tax_category"]
		).then((r) => r.message || {});
	}
	return _sisTaxRuleCache[name];
}

async function sisRecalcTotals(frm) {
	if (!frm || !frm.doc) return;
	if (frm._sis_recalc_running) {
		frm._sis_recalc_again = true;
		return;
	}
	frm._sis_recalc_running = true;
	try {
		await sisRecalcTotalsCore(frm);
	} finally {
		frm._sis_recalc_running = false;
		if (frm._sis_recalc_again) {
			frm._sis_recalc_again = false;
			sisRecalcTotals(frm);
		}
	}
}

async function sisRecalcTotalsCore(frm) {
	const d = frm.doc;
	let itemsNet = 0;
	let tax = 0;
	let totalQty = 0;
	const breakdown = {};
	const addTax = (cat, rate, amount) => {
		const key = cat + "||" + (rate === null || rate === undefined ? "" : flt(rate));
		breakdown[key] = (breakdown[key] || 0) + amount;
	};

	for (const row of d.items || []) {
		const lineNet = flt(row.qty) * flt(row.rate) * (1 - flt(row.discount_percentage) / 100);
		if (flt(row.amount) !== lineNet) {
			row.amount = lineNet;
			try {
				frappe.model.set_value(row.doctype || "Sales Invoice Item", row.name, "amount", lineNet);
			} catch (e) { /* non-blocking */ }
		}
		itemsNet += lineNet;
		totalQty += flt(row.qty);
		const ruleName = row.tax_rule || d.default_tax_rule;
		if (ruleName) {
			const rule = await sisTaxRuleMeta(ruleName);
			if (rule && rule.tax_type === "standard" && flt(rule.rate)) {
				const rowTax = lineNet * flt(rule.rate) / 100;
				tax += rowTax;
				addTax(rule.tax_category || "Uncategorized", flt(rule.rate), rowTax);
			}
		}
	}

	if (!d.default_tax_rule && flt(d.tax_rate)) {
		const mt = itemsNet * flt(d.tax_rate) / 100;
		tax += mt;
		addTax(d.tax_category || "Manual", flt(d.tax_rate), mt);
	}

	let chargesTotal = 0;
	for (const crow of d.charges || []) {
		const amt = flt(crow.amount);
		chargesTotal += amt;
		if (amt && crow.tax_rule) {
			const rule = await sisTaxRuleMeta(crow.tax_rule);
			if (rule && rule.tax_type === "standard" && flt(rule.rate)) {
				const ct = amt * flt(rule.rate) / 100;
				tax += ct;
				addTax(_("Charge") + ": " + (crow.description || ""), flt(rule.rate), ct);
			}
		}
	}

	const invoiceTax = flt(d.invoice_tax_amount);
	if (invoiceTax) {
		tax += invoiceTax;
		addTax(_("Invoice Level Tax"), null, invoiceTax);
	}

	const net = itemsNet + flt(d.shipping_cost) + chargesTotal;
	const grand = net + tax;

	const lines = Object.keys(breakdown).sort().map((k) => {
		const sep = k.lastIndexOf("||");
		const cat = k.slice(0, sep);
		const rate = k.slice(sep + 2);
		const amt = breakdown[k];
		return rate === "" || rate === "0"
			? `${cat}: ${flt(amt).toFixed(2)}`
			: `${cat} (${parseFloat(rate)}%): ${flt(amt).toFixed(2)}`;
	});

	const vals = {
		items_subtotal: itemsNet,
		total_items: (d.items || []).length,
		total_qty: totalQty,
		charges_total: chargesTotal,
		net_total: net,
		tax_total: tax,
		grand_total: grand,
		tax_amount_manual: tax,
		tax_breakdown_summary: lines.length ? lines.join("\n") : __("No tax applied"),
	};
	if (!d.name) vals.outstanding_amount = grand;

	let changed = false;
	for (const fn in vals) {
		if (!frm.fields_dict[fn] || d[fn] === vals[fn]) continue;
		d[fn] = vals[fn];
		changed = true;
		try { frm.refresh_field(fn); } catch (e) { /* non-blocking */ }
	}
	if (changed) frm.dirty();

	// keep the 7 summary cards in sync (same meta bundle scope)
	try {
		const p = $(".form-page").first();
		if (p.length && typeof sisUpdateSummaryCards === "function") sisUpdateSummaryCards(frm, p);
	} catch (e) { /* non-blocking */ }
}

// ---------------------------------------------------------------------------
// print via approved format
// ---------------------------------------------------------------------------

async function sisPrintInvoice(frm) {
	if (frm.is_new() || !frm.doc.name) {
		frappe.msgprint(__("Save the invoice before printing."));
		return;
	}
	const formats = [
		"ERPGENEX Default - Sales Invoice",
		"Omnexa Universal - Sales Invoice",
		"Standard",
	];
	let format = "Standard";
	for (const f of formats) {
		const rows = await frappe.db.get_list("Print Format", {
			fields: ["name"],
			filters: { name: f, doc_type: "Sales Invoice" },
			limit: 1,
		});
		if (Array.isArray(rows) && rows.length) { format = f; break; }
	}
	const w = window.open(
		`/printview?doctype=Sales%20Invoice&name=${encodeURIComponent(frm.doc.name)}&format=${encodeURIComponent(format)}`,
		"_blank"
	);
	if (!w) frappe.msgprint(__("Popup blocked — allow popups to print."));
}

// ---------------------------------------------------------------------------
// items grid — fixed column order/visibility (visual only; docfields untouched)
// ---------------------------------------------------------------------------

var SIS_ITEMS_GRID_COLS = [
	["item_code", 2], ["item", 2], ["uom", 1], ["qty", 1], ["rate", 1],
	["discount_percentage", 1], ["tax_rule", 1], ["amount", 2],
];

function sisConfigureItemsGrid(frm) {
	try {
		const grid = frm.fields_dict && frm.fields_dict.items && frm.fields_dict.items.grid;
		if (!grid || !grid.fields_map) return;
		const sig = SIS_ITEMS_GRID_COLS.map((c) => c[0]).join(",");
		if (grid._sis_grid_sig === sig) return;
		const vis = [];
		SIS_ITEMS_GRID_COLS.forEach(([fn, size]) => {
			const df = grid.fields_map[fn];
			if (df) vis.push([df, size]);
		});
		if (!vis.length) return;
		grid.visible_columns = vis;
		grid._sis_grid_sig = sig;
		// existing rows keep their originally-built columns on refresh() —
		// drop them so every row is rebuilt against the new column set
		grid.grid_rows = [];
		grid.grid_rows_by_docname = {};
		$(grid.parent).find(".grid-body .grid-row, .grid-static .grid-row").remove();
		if (typeof grid.refresh === "function") grid.refresh();
	} catch (err) {
		console.error("sis items grid", err);
	}
}

// ---------------------------------------------------------------------------
// serial & warranty — grid icon + popup
// ---------------------------------------------------------------------------

function sisParseSerials(text) {
	const seen = new Set();
	const out = [];
	for (const part of String(text || "").split(/[,\n;\t]+/)) {
		const s = part.trim();
		if (s && !seen.has(s)) { seen.add(s); out.push(s); }
	}
	return out;
}

async function sisRenderRowIcon(frm, grid_row) {
	try {
		if (!grid_row || !grid_row.grid || !grid_row.grid.df || grid_row.grid.df.fieldname !== "items") return;
		const row = grid_row.doc;
		if (!row || !row.item || !grid_row.row) return;
		// skip rows currently in edit mode — they render their own controls
		if (grid_row.row.find(".frappe-control").length) return;
		const meta = await sisItemMeta(row.item);
		if (!meta || (!meta.has_serial_no && !meta.warranty_enabled)) return;
		if (grid_row.row.find(".sis-serial-btn").length) return;

		const required = Math.round(flt(row.qty));
		const count = sisParseSerials(row.serial_no).length;

		// studio-parity button: barcode icon + count badge
		const btnHtml = `
			<button type="button" class="sis-serial-btn${count ? " has" : ""}" title="${__("Serial & Warranty")}">
				<i class="fa fa-barcode"></i>${count ? `<span class="sis-serial-count">${count}</span>` : ""}
			</button>`;
		const onClick = (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			sisOpenSerialPopup(frm, row.name);
		};

		// serialized rows: the serial button takes the place of the row edit button
		const actionCol = grid_row.row.find(".btn-open-row").closest(".col");
		if (actionCol.length) {
			actionCol.find(".btn-open-row").remove();
			actionCol.addClass("d-flex justify-content-center");
			actionCol.append(btnHtml);
			actionCol.find(".sis-serial-btn").on("click", onClick);
			return;
		}

		const col = $(`<div class="col grid-static-col d-flex justify-content-center sis-serial-col"></div>`);
		col.html(btnHtml);
		col.find(".sis-serial-btn").on("click", onClick);
		grid_row.row.append(col);
	} catch (err) {
		console.error("sis serial icon", err);
	}
}

function sisRefreshRowSerialIcon(frm, row_name) {
	try {
		const grid = frm.fields_dict && frm.fields_dict.items && frm.fields_dict.items.grid;
		const gr = grid && grid.grid_rows && grid.grid_rows.find(
			(r) => r.doc && r.doc.name === row_name
		);
		if (gr) sisRenderRowIcon(frm, gr);
	} catch (e) { /* non-blocking */ }
}

function bind_serial_grid_icons(frm) {
	$(frm.wrapper).on("grid-row-render", function (e, grid_row) {
		sisRenderRowIcon(frm, grid_row);
	});
	// rows already rendered before this binding fired
	const grid = frm.fields_dict && frm.fields_dict.items && frm.fields_dict.items.grid;
	(grid && grid.grid_rows ? grid.grid_rows : []).forEach((r) => sisRenderRowIcon(frm, r));
	return true;
}

// ---------------------------------------------------------------------------
// items grid extras — click-row editing (pencil is hidden) + item_code suggest
// ---------------------------------------------------------------------------

function bind_items_grid_extras(frm) {
	const scope = $(frm.wrapper);
	if (scope.data("sis-grid-extras")) return true;
	scope.data("sis-grid-extras", true);

	// pencil button is hidden by CSS — clicking a static row opens the editor
	scope.on("click", ".grid-body .grid-row[data-name]", function (e) {
		if (!this.querySelector(".static-area")) return; // edit form row
		if ($(e.target).closest("a,button,input,select,textarea,label,.btn-open-row,.sis-serial-btn,.grid-row-check").length) return;
		const grid = frm.fields_dict && frm.fields_dict.items && frm.fields_dict.items.grid;
		const gr = grid && grid.grid_rows && grid.grid_rows.find(
			(r) => r.row && r.row.get(0) === this
		);
		if (gr && typeof gr.toggle_view === "function") gr.toggle_view();
	});

	// item_code gets a search/barcode dropdown inside the row editor.
	// delegated focusin is unreliable inside grid forms — watch the DOM for
	// row editors mounting and attach the suggest directly to the input.
	scope.on("focusin", '.form-in-grid .frappe-control[data-fieldname="item_code"] input', function () {
		sisAttachItemSuggest(frm, this);
	});
	if (!scope.data("sis-suggest-observer")) {
		scope.data("sis-suggest-observer", true);
		new MutationObserver(() => {
			scope.find('.form-in-grid .frappe-control[data-fieldname="item_code"] input').each(function () {
				if (!this._sis_suggest) sisAttachItemSuggest(frm, this);
			});
		}).observe(frm.wrapper, { childList: true, subtree: true });
	}
	return true;
}

function sisAttachItemSuggest(frm, input) {
	if (input._sis_suggest) return;
	input._sis_suggest = true;

	let listEl = null;
	let items = [];
	let active = -1;
	let timer = null;

	const close = () => {
		if (listEl) { listEl.remove(); listEl = null; }
		items = [];
		active = -1;
	};

	const pick = (it) => {
		if (!it) return;
		const row = frm.cur_grid && frm.cur_grid.doc;
		const cdt = (row && row.doctype) || "Sales Invoice Item";
		const cdn = row && row.name;
		if (cdn) {
			// setting `item` runs the item trigger which fills
			// code/name/uom/rate/tax_rule from the Item master
			frappe.model.set_value(cdt, cdn, "item", it.name);
			if (it.item_code) {
				frappe.model.set_value(cdt, cdn, "item_code", it.item_code);
			}
		} else {
			input.value = it.item_code || it.name;
			input.dispatchEvent(new Event("change", { bubbles: true }));
		}
		close();
	};

	const render = () => {
		if (listEl) { listEl.remove(); listEl = null; }
		if (!items.length) return;
		const rect = input.getBoundingClientRect();
		listEl = $('<div class="sis-item-suggest"></div>');
		items.forEach((it, i) => {
			const label = `${it.item_code || it.name}${it.item_name ? " — " + it.item_name : ""}${it.barcode ? " · " + it.barcode : ""}`;
			$('<div class="sis-item-opt"></div>').text(label).attr("data-i", i).appendTo(listEl);
		});
		listEl.css({
			top: (rect.bottom + window.scrollY) + "px",
			left: (rect.left + window.scrollX) + "px",
			minWidth: rect.width + "px",
		});
		listEl.on("mousedown", ".sis-item-opt", function (e) {
			e.preventDefault();
			pick(items[+$(this).attr("data-i")]);
		});
		$(document.body).append(listEl);
	};

	const doSearch = () => {
		const q = input.value.trim();
		items = [];
		if (!q) { close(); return; }
		frappe.db.get_list("Item", {
			fields: ["name", "item_code", "item_name", "barcode"],
			filters: { disabled: 0, is_sales_item: 1 },
			or_filters: [
				["item_code", "like", `%${q}%`],
				["item_name", "like", `%${q}%`],
				["barcode", "like", `%${q}%`],
			],
			limit: 10,
		}).then((rows) => {
			items = Array.isArray(rows) ? rows : [];
			if (input.value.trim() === q) render();
		});
	};

	input.addEventListener("input", () => {
		clearTimeout(timer);
		timer = setTimeout(doSearch, 250);
	});

	input.addEventListener("keydown", (e) => {
		if (!listEl || !items.length) {
			// barcode scanners end with Enter — exact-match fallback
			if (e.key === "Enter") {
				const v = input.value.trim();
				if (!v) return;
				frappe.db.get_list("Item", {
					fields: ["name", "item_code"],
					filters: { disabled: 0 },
					or_filters: [
						["item_code", "=", v],
						["barcode", "=", v],
						["name", "=", v],
					],
					limit: 1,
				}).then((rows) => {
					const hit = Array.isArray(rows) ? rows[0] : null;
					if (hit) pick(hit);
				});
			}
			return;
		}
		if (e.key === "ArrowDown") {
			e.preventDefault();
			active = (active + 1) % items.length;
		} else if (e.key === "ArrowUp") {
			e.preventDefault();
			active = (active - 1 + items.length) % items.length;
		} else if (e.key === "Enter") {
			e.preventDefault();
			pick(items[active >= 0 ? active : 0]);
			return;
		} else if (e.key === "Escape") {
			close();
			return;
		} else {
			return;
		}
		listEl.find(".sis-item-opt").removeClass("sis-active");
		if (active >= 0) listEl.find(`.sis-item-opt[data-i="${active}"]`).addClass("sis-active");
	});

	input.addEventListener("blur", () => setTimeout(close, 150));
}

// studio-parity serial & warranty popup — one input per unit of qty,
// warranty field, Save/Cancel, backdrop + Esc close
async function sisOpenSerialPopup(frm, row_name) {
	const row = (frm.doc.items || []).find((r) => r.name === row_name);
	if (!row || !row.item) return;
	const meta = await sisItemMeta(row.item);
	if (!meta || (!meta.has_serial_no && !meta.warranty_enabled)) {
		frappe.msgprint(__("This item does not require serial or warranty tracking."));
		return;
	}

	const readOnly = frm.doc.docstatus !== 0;
	const qty = Math.max(1, Math.round(flt(row.qty)) || 1);
	const existing = sisParseSerials(row.serial_no);
	const esc = frappe.utils.escape_html;
	const itemLabel = (meta.item_code || row.item) + (meta.item_name ? " — " + meta.item_name : "");

	const $ov = $(`<div class="sis-modal-ov"><div class="sis-modal">
		<div class="sis-modal-head"><span class="sis-modal-ico"><i class="fa fa-barcode"></i></span>
		<div class="sis-modal-title"><b>${esc(__("Serial & Warranty"))}</b><small>${esc(itemLabel || "—")}</small></div>
		<button type="button" class="sis-modal-x"><i class="fa fa-times"></i></button></div>
		<div class="sis-modal-body">` +
		(meta.has_serial_no ? `<div class="sis-modal-qty">${esc(__("Quantity"))}: <b>${qty}</b> — ${esc(__("enter one serial per unit"))}</div>
		<div class="sis-serial-rows"></div>` : "") +
		(meta.warranty_enabled ? `<div class="sis-modal-field"><label>${esc(__("Warranty"))}</label>
		<input type="text" class="sis-warranty-in" placeholder="${esc(__("Warranty period / terms"))}" value="${esc(row.warranty || "")}"${readOnly ? " readonly" : ""}></div>` : "") +
		`</div>
		<div class="sis-modal-foot">` +
		(readOnly ? "" : `<button type="button" class="sis-btn sis-btn-primary" id="sis-ser-save">${esc(__("Save"))}</button>`) +
		`<button type="button" class="sis-btn" id="sis-ser-cancel">${esc(__("Cancel"))}</button>
		</div></div></div>`);

	if (meta.has_serial_no) {
		const $rows = $ov.find(".sis-serial-rows");
		for (let i = 0; i < qty; i++) {
			$rows.append(`<div class="sis-serial-row"><span class="sis-serial-num">${i + 1}</span>`
				+ `<input type="text" class="sis-serial-in" placeholder="${esc(__("Serial"))} #${i + 1}" value="${esc(existing[i] || "")}"${readOnly ? " readonly" : ""}></div>`);
		}
	}
	$("body").append($ov);

	function close() {
		$ov.remove();
		$(document).off("keydown.sissmodal");
	}
	$ov.find(".sis-modal-x, #sis-ser-cancel").on("click", close);
	$ov.on("mousedown", function (e) { if (e.target === $ov[0]) close(); });
	$(document).on("keydown.sissmodal", function (e) {
		if (e.key === "Escape") close();
	});

	$ov.find("#sis-ser-save").on("click", function () {
		const serials = [];
		$ov.find(".sis-serial-in").each(function () {
			const v = $.trim($(this).val());
			if (v && serials.indexOf(v) === -1) serials.push(v);
		});
		row.serial_no = serials.join(",");
		row.has_serial = serials.length ? 1 : 0;
		const w = $ov.find(".sis-warranty-in").val();
		if (w !== undefined) row.warranty = w;
		frm.dirty();
		frm.refresh_field("items");
		close();
		frappe.show_alert({ message: __("Saved — save the invoice to persist."), indicator: "green" });
	});
	setTimeout(function () { $ov.find(".sis-serial-in").first().focus(); }, 50);
}

// expose for grid-row-render refresh
window._sisDlg = null;
