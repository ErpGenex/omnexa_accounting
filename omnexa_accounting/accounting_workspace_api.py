# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Backend API for the unified Accounting operational workspace page.

Role-aware aggregation only — every figure is computed live from existing
DocTypes; no duplicated business logic.
"""

from __future__ import annotations

import re
from datetime import date, timedelta

import frappe
from frappe import _

_ACCOUNTANT_ROLES = {"Accounts User", "Accounts Manager", "Auditor"}
_MANAGER_ROLES = {"Accounts Manager", "Accounts User", "Auditor", "Company Admin"}


def _roles() -> set[str]:
	return set(frappe.get_roles())


def _can_accountant() -> bool:
	return bool(_roles() & _ACCOUNTANT_ROLES) or "System Manager" in _roles()


def _can_manager() -> bool:
	return bool(_roles() & _MANAGER_ROLES) or "System Manager" in _roles()


def _company(companies: list[str] | None) -> str:
	company = companies[0] if companies else frappe.defaults.get_user_default("Company")
	if not company:
		companies = frappe.get_all("Company", pluck="name", limit=1)
		company = companies[0] if companies else None
	if company and not frappe.db.exists("Company", company):
		company = frappe.get_all("Company", pluck="name", limit=1) or [None]
		company = company[0]
	return company


def _counts(doctype: str, filters: dict | None = None) -> int:
	return frappe.db.count(doctype, filters or {})


@frappe.whitelist()
def get_workspace_context(company: str | None = None) -> dict:
	"""Aggregated live context for the workspace page."""
	frappe.has_permission("Journal Entry", "read", throw=True)
	roles = _roles()
	company = _company([company] if company else None)
	is_manager = _can_manager()
	is_accountant = _can_accountant()

	ctx: dict = {
		"company": company,
		"roles": sorted(roles),
		"is_manager": is_manager,
		"is_accountant": is_accountant,
		"can_setup": "System Manager" in roles or "Company Admin" in roles
			or "Accounts Manager" in roles,
	}

	if not company:
		return ctx

	# --- shared KPI counters ---
	ctx["kpis"] = {
		"gl_accounts": _counts("Chart of Account", {"company": company}),
		"activities": _counts("Activity", {"status": "Active"}),
		"branches": _counts("Branch", {"company": company}),
		"cost_centers": _counts("Cost Center", {"company": company}),
	}

	if not (is_accountant or is_manager):
		return ctx

	# --- JE queue (accountant) ---
	je_filters = {"company": company}
	ctx["je_queue"] = {
		"draft": _counts("Journal Entry", {**je_filters, "docstatus": 0}),
		"submitted": _counts("Journal Entry", {**je_filters, "docstatus": 1}),
		"cancelled": _counts("Journal Entry", {**je_filters, "docstatus": 2}),
	}
	ctx["recent_jes"] = frappe.get_all(
		"Journal Entry",
		filters=je_filters,
		fields=["name", "entry_type", "posting_date", "docstatus", "company", "branch"],
		order_by="modified desc",
		limit=8,
	)

	# --- data-quality queue (accountant) ---
	ctx["data_quality"] = {
		"accounts_missing_class": _counts("Chart of Account",
			{"company": company, "is_group": 0, "account_class": ["in", ["", None]]}),
		"accounts_missing_segment_values": frappe.db.sql(
			"""SELECT COUNT(*) FROM `tabChart of Account`
			   WHERE company=%s AND (segment_values IS NULL OR segment_values='')""",
			(company,),
		)[0][0],
		"activities_without_cost_center": _counts(
			"Activity", {"status": "Active", "cost_center": ["in", ["", None]]}
		),
	}

	if is_manager:
		# --- manager oversight ---
		ctx["approvals"] = {
			"pending_je": ctx["je_queue"]["submitted"],
			"pending_payment": _counts("Payment Entry", {"company": company, "docstatus": 1}),
		}
		# activity-level posting activity (last 90 days) — light aggregate
		ctx["activity_activity"] = frappe.db.sql(
			"""SELECT jea.activity AS activity_code, COUNT(*) AS entries, SUM(jea.debit) AS debit
			   FROM `tabJournal Entry Account` jea
			   JOIN `tabJournal Entry` je ON je.name = jea.parent
			   WHERE je.company=%s AND je.docstatus=1
			     AND jea.activity IS NOT NULL AND jea.activity != ''
			     AND je.posting_date >= DATE_SUB(CURDATE(), INTERVAL 90 DAY)
			   GROUP BY jea.activity
			   ORDER BY debit DESC LIMIT 10""",
			(company,),
			as_dict=True,
		)
		ctx["branch_activity"] = frappe.get_all(
			"Branch Activity",
			filters={"company": company},
			fields=["name", "branch", "activity", "financial_mode", "status"],
			limit=20,
		)

	return ctx


# =============================================================================
# Accounting Command Center — live aggregations for the workspace dashboard
# =============================================================================

_PERIOD_KEYS = ("month", "quarter", "year", "all")

_CASH_NAME_RE = re.compile(r"cash|petty|till|خزينة|نقد|صندوق", re.I)
_BANK_NAME_RE = re.compile(r"bank|بنك", re.I)

_DOC_LABELS = {
	"Journal Entry": "قيد يومية",
	"Sales Invoice": "فاتورة مبيعات",
	"Purchase Invoice": "فاتورة مشتريات",
	"Payment Entry": "سند دفع/قبض",
	"Stock Entry": "حركة مخزون",
	"Delivery Note": "إذن تسليم",
	"Purchase Receipt": "إشعار استلام",
}

_DOC_STATUS = {0: ("مسودة", "warn"), 1: ("معتمد", "ok"), 2: ("ملغي", "bad")}


def _period_window(key: str) -> dict:
	"""To-date window for the selected period plus the equal-length previous window."""
	today = date.today()
	if key == "month":
		start = today.replace(day=1)
		label = "هذا الشهر"
	elif key == "quarter":
		q_month = ((today.month - 1) // 3) * 3 + 1
		start = today.replace(month=q_month, day=1)
		label = "هذا الربع"
	elif key == "year":
		start = today.replace(month=1, day=1)
		label = "هذه السنة"
	else:
		return {"key": "all", "label": "كل الفترات", "from_date": None, "to_date": None,
				"prev_from": None, "prev_to": None}

	# previous window = same elapsed length immediately before `start`
	elapsed = (today - start).days
	prev_end = start - timedelta(days=1)
	prev_start = prev_end - timedelta(days=elapsed)
	return {
		"key": key,
		"label": label,
		"from_date": start,
		"to_date": today,
		"prev_from": prev_start,
		"prev_to": prev_end,
	}


def _je_filters(company, branch, activity, frm, to, prefix="je"):
	"""Shared WHERE fragments for JE-line queries. Returns (sql, params)."""
	sql, params = [], [company]
	sql.append(f"{prefix}.docstatus = 1")
	sql.append(f"{prefix}.company = %s")
	if frm:
		sql.append(f"{prefix}.posting_date >= %s")
		params.append(frm)
	if to:
		sql.append(f"{prefix}.posting_date <= %s")
		params.append(to)
	if branch:
		sql.append(f"{prefix}.branch = %s")
		params.append(branch)
	if activity:
		sql.append(
			"COALESCE(NULLIF(jea.activity, ''), je.activity) = %s"
		)
		params.append(activity)
	return " AND ".join(sql), params


def _je_class_totals(company, branch, activity, frm, to, account_class):
	"""Return (debit, credit) totals for JE lines whose account has account_class."""
	where, params = _je_filters(company, branch, activity, frm, to)
	row = frappe.db.sql(
		f"""SELECT COALESCE(SUM(jea.debit),0) d, COALESCE(SUM(jea.credit),0) c
			FROM `tabJournal Entry Account` jea
			JOIN `tabJournal Entry` je ON je.name = jea.parent
			JOIN `tabChart of Account` coa ON coa.name = jea.account
			WHERE {where} AND coa.account_class = %s""",
		params + [account_class],
		as_dict=True,
	)[0]
	return float(row.d or 0), float(row.c or 0)


def _cash_bank_split(company, branch, activity, as_of=None):
	"""Current cash vs bank balances from JE lines on cash/bank leaf accounts."""
	accounts = frappe.db.sql(
		"""SELECT name, account_name, account_name_ar, is_cash_account, is_bank_account
		   FROM `tabChart of Account`
		   WHERE company=%s AND is_group=0 AND account_class='Asset'""",
		(company,), as_dict=True,
	)
	cash_names, bank_names = [], []
	for a in accounts:
		name = (a.account_name or "") + " " + (a.account_name_ar or "")
		is_bank = bool(a.is_bank_account) or bool(_BANK_NAME_RE.search(name))
		is_cash = bool(a.is_cash_account) or bool(_CASH_NAME_RE.search(name))
		if is_bank:
			bank_names.append(a.name)
		elif is_cash:
			cash_names.append(a.name)
	if not (cash_names or bank_names):
		return 0.0, 0.0

	def _bal(names):
		if not names:
			return 0.0
		where, params = _je_filters(company, branch, activity, None, as_of)
		row = frappe.db.sql(
			f"""SELECT COALESCE(SUM(jea.debit - jea.credit),0) bal
				FROM `tabJournal Entry Account` jea
				JOIN `tabJournal Entry` je ON je.name = jea.parent
				WHERE {where} AND jea.account IN %s""",
			params + [tuple(names)], as_dict=True,
		)[0]
		return float(row.bal or 0)

	return _bal(cash_names), _bal(bank_names)


def _class_balance(company, branch, activity, account_class, as_of=None):
	"""Net JE-line balance (debit - credit) for accounts of ``account_class``.
	Asset balances come out positive; Liability/Equity callers negate."""
	where, params = _je_filters(company, branch, activity, None, as_of)
	row = frappe.db.sql(
		f"""SELECT COALESCE(SUM(jea.debit - jea.credit),0) bal
			FROM `tabJournal Entry Account` jea
			JOIN `tabJournal Entry` je ON je.name = jea.parent
			JOIN `tabChart of Account` coa ON coa.name = jea.account
			WHERE {where} AND coa.account_class = %s""",
		params + [account_class],
		as_dict=True,
	)[0]
	return float(row.bal or 0)


def _open_advances(company, branch, activity):
	"""Outstanding balance of submitted employee advances (HR Salary Advance).
	Returns 0 when the Omnexa Hr app is not installed on this server."""
	if not frappe.db.exists("DocType", "HR Salary Advance"):
		return 0.0
	filters, params = ["docstatus = 1", "company = %s"], [company]
	if branch:
		filters.append("branch = %s")
		params.append(branch)
	row = frappe.db.sql(
		f"SELECT COALESCE(SUM(outstanding),0) bal FROM `tabHR Salary Advance` WHERE {' AND '.join(filters)}",
		params, as_dict=True,
	)[0]
	return float(row.bal or 0)


def _contractor_dues(company, branch):
	"""Unpaid certified amounts on submitted Subcontract Payment Certificates.
	Returns 0 when the Omnexa Construction app is not installed."""
	if not frappe.db.exists("DocType", "Subcontract Payment Certificate"):
		return 0.0
	filters, params = ["docstatus = 1", "company = %s"], [company]
	if branch:
		filters.append("branch = %s")
		params.append(branch)
	row = frappe.db.sql(
		f"""SELECT COALESCE(SUM(GREATEST(net_payable - previously_paid, 0)),0) bal
			FROM `tabSubcontract Payment Certificate` WHERE {' AND '.join(filters)}""",
		params, as_dict=True,
	)[0]
	return float(row.bal or 0)


def _period_net_cashflow(company, branch, activity, frm, to):
	"""Net cash movement (receipts - payments) inside the selected period."""
	where, params = _pe_filters(company, branch, activity, frm, to)
	row = frappe.db.sql(
		f"""SELECT
			COALESCE(SUM(CASE WHEN pe.payment_purpose = 'Customer Receipt' THEN pe.paid_amount ELSE 0 END),0) rec,
			COALESCE(SUM(CASE WHEN pe.payment_purpose IN ('Supplier Payment', 'Tax / Statutory') THEN pe.paid_amount ELSE 0 END),0) paid
			FROM `tabPayment Entry` pe WHERE {where}""",
		params, as_dict=True,
	)[0]
	return float(row.rec or 0) - float(row.paid or 0)


def _party_outstanding(doctype, company, branch, activity, as_of=None):
	"""Outstanding amount. as_of=None → live outstanding_amount; else reconstruct
	grand_total minus Payment-Entry allocations posted on/before as_of."""
	table = f"`tab{doctype}`"
	filters, params = ["company=%s", "docstatus=1"], [company]
	if branch:
		filters.append("branch=%s")
		params.append(branch)
	if activity:
		filters.append("activity=%s")
		params.append(activity)
	where = " AND ".join(filters)

	if as_of is None:
		row = frappe.db.sql(
			f"SELECT COUNT(*) c, COALESCE(SUM(outstanding_amount),0) o FROM {table} "
			f"WHERE {where} AND outstanding_amount > 0",
			params, as_dict=True,
		)[0]
		return int(row.c or 0), float(row.o or 0)

	# historical reconstruction: billed up to as_of minus allocated receipts/payments
	row = frappe.db.sql(
		f"""SELECT COALESCE(SUM(x.bal),0) o, COUNT(*) c FROM (
				SELECT t.grand_total - COALESCE(p.paid,0) AS bal
				FROM {table} t
				LEFT JOIN (
					SELECT r.reference_name, SUM(r.allocated_amount) paid
					FROM `tabPayment Entry Reference` r
					JOIN `tabPayment Entry` pe ON pe.name = r.parent
					WHERE r.reference_doctype = %s AND pe.docstatus = 1
					  AND pe.company = %s AND pe.posting_date <= %s
					GROUP BY r.reference_name
				) p ON p.reference_name = t.name
				WHERE {where} AND t.posting_date <= %s
			) x WHERE x.bal > 0""",
		[doctype] + params[:1] + [as_of] + params + [as_of],
		as_dict=True,
	)[0]
	return int(row.c or 0), float(row.o or 0)


def _overdue_payables(company, branch, activity, as_of=None):
	"""Purchase invoices past due_date with money still owed (optionally as of a date)."""
	filters, params = ["company=%s", "docstatus=1"], [company]
	if branch:
		filters.append("branch=%s")
		params.append(branch)
	if activity:
		filters.append("activity=%s")
		params.append(activity)
	where = " AND ".join(filters)

	if as_of is None:
		row = frappe.db.sql(
			f"""SELECT COUNT(*) c, COALESCE(SUM(outstanding_amount),0) o
				FROM `tabPurchase Invoice` WHERE {where}
				AND outstanding_amount > 0 AND due_date < CURDATE()""",
			params, as_dict=True,
		)[0]
		return int(row.c or 0), float(row.o or 0)

	row = frappe.db.sql(
		f"""SELECT COALESCE(SUM(x.bal),0) o, COUNT(*) c FROM (
				SELECT t.grand_total - COALESCE(p.paid,0) AS bal
				FROM `tabPurchase Invoice` t
				LEFT JOIN (
					SELECT r.reference_name, SUM(r.allocated_amount) paid
					FROM `tabPayment Entry Reference` r
					JOIN `tabPayment Entry` pe ON pe.name = r.parent
					WHERE r.reference_doctype = 'Purchase Invoice' AND pe.docstatus = 1
					  AND pe.company = %s AND pe.posting_date <= %s
					GROUP BY r.reference_name
				) p ON p.reference_name = t.name
				WHERE {where} AND t.posting_date <= %s AND t.due_date <= %s
			) x WHERE x.bal > 0""",
		[company, as_of] + params + [as_of, as_of],
		as_dict=True,
	)[0]
	return int(row.c or 0), float(row.o or 0)


def _overdue_receivables(company, branch, activity):
	filters, params = ["company=%s", "docstatus=1"], [company]
	if branch:
		filters.append("branch=%s")
		params.append(branch)
	if activity:
		filters.append("activity=%s")
		params.append(activity)
	where = " AND ".join(filters)
	row = frappe.db.sql(
		f"""SELECT COUNT(*) c, COALESCE(SUM(outstanding_amount),0) o
			FROM `tabSales Invoice` WHERE {where}
			AND outstanding_amount > 0 AND due_date < CURDATE()""",
		params, as_dict=True,
	)[0]
	return int(row.c or 0), float(row.o or 0)


def _inventory_value(company, branch, activity, as_of=None):
	"""Sum of stock_value on the latest SLE per item+warehouse (optionally as of a date)."""
	filters, params = ["s.is_cancelled = 0", "s.company = %s"], [company]
	if branch:
		filters.append("s.branch = %s")
		params.append(branch)
	if activity:
		filters.append("s.activity = %s")
		params.append(activity)
	where = " AND ".join(filters)
	date_cond = ""
	if as_of:
		date_cond = " AND s.posting_date <= %s"
		params.append(as_of)
	row = frappe.db.sql(
		f"""SELECT COALESCE(SUM(s.stock_value),0) v FROM `tabStock Ledger Entry` s
			WHERE {where}{date_cond}
			AND NOT EXISTS (
				SELECT 1 FROM `tabStock Ledger Entry` s2
				WHERE s2.item_code = s.item_code AND s2.warehouse = s.warehouse
				  AND s2.is_cancelled = 0
				  {'AND s2.posting_date <= %s' if as_of else ''}
				  AND (s2.posting_date > s.posting_date
				       OR (s2.posting_date = s.posting_date AND s2.creation > s.creation))
			)""",
		params + ([as_of] if as_of else []),
		as_dict=True,
	)[0]
	return float(row.v or 0)


def _project_costs(company, branch, activity, as_of=None):
	"""Net expense debits tagged to projects (all-time stock of project costs)."""
	where, params = _je_filters(company, branch, activity, None, as_of)
	row = frappe.db.sql(
		f"""SELECT COALESCE(SUM(jea.debit - jea.credit),0) v
			FROM `tabJournal Entry Account` jea
			JOIN `tabJournal Entry` je ON je.name = jea.parent
			JOIN `tabChart of Account` coa ON coa.name = jea.account
			WHERE {where} AND coa.account_class = 'Expense'
			  AND jea.project IS NOT NULL AND jea.project != ''""",
		params, as_dict=True,
	)[0]
	return float(row.v or 0)


def _delta(current, previous):
	if previous in (None, 0):
		return None
	return round(((current - previous) / abs(previous)) * 100, 1)


def _kpi(key, value, prev, target, invert=False):
	return {
		"key": key,
		"value": round(value, 2), "prev": round(prev, 2) if prev is not None else None,
		"delta": _delta(value, prev), "invert": invert,
		"target": target,
	}


def _session_scope() -> dict:
	"""Top-bar org context (company/branch/activity) persisted in user defaults."""
	try:
		from omnexa_core.omnexa_core.session_context import get_view_context
		return get_view_context() or {}
	except Exception:
		return {}


@frappe.whitelist()
def get_command_center(
	company: str | None = None,
	branch: str | None = None,
	activity: str | None = None,
	period: str = "month",
) -> dict:
	"""Full Accounting Command Center payload — every figure computed live.

	Scope (company/branch/activity) defaults to the desk top-bar context;
	explicit args override it.
	"""
	frappe.has_permission("Journal Entry", "read", throw=True)
	scope = _session_scope()
	if company is None:
		company = scope.get("company")
	if branch is None and not scope.get("view_all_branches"):
		branch = scope.get("branch")
	if activity is None:
		activity = scope.get("selected_activity")
	company = _company([company] if company else None)
	if not company:
		return {"meta": {"company": None}}

	period = period if period in _PERIOD_KEYS else "month"
	win = _period_window(period)
	frm, to = win["from_date"], win["to_date"]
	pfrm, pto = win["prev_from"], win["prev_to"]

	scope_bits = [company]
	if branch:
		scope_bits.append(scope.get("branch_label") or branch)
	elif scope.get("view_all_branches"):
		scope_bits.append("كل الفروع")
	if activity:
		scope_bits.append(scope.get("selected_activity_label") or activity)

	ctx = {
		"meta": {
			"company": company,
			"branch": branch or None,
			"activity": activity or None,
			"period": win,
			"currency": frappe.db.get_value("Company", company, "default_currency") or "",
			"scope_label": " · ".join(b for b in scope_bits if b),
			"scope": {
				"company": company,
				"branch": branch or None,
				"branch_label": (scope.get("branch_label") if branch else None),
				"all_branches": bool(not branch and scope.get("view_all_branches")),
				"activity": activity or None,
				"activity_label": (scope.get("selected_activity_label") if activity else None),
			},
		},
	}

	# filter dropdown data (kept for API consumers; the page uses top-bar scope)
	ctx["branches"] = [
		{"value": b.name, "label": b.branch_name or b.name}
		for b in frappe.get_all("Branch", filters={"company": company},
							fields=["name", "branch_name"], order_by="branch_name")
	]
	ctx["activities"] = [
		{"value": a.activity_code,
		 "label": a.activity_name_ar or a.activity_name_en or a.activity_code,
		 "label_ar": a.activity_name_ar or a.activity_name_en or a.activity_code,
		 "label_en": a.activity_name_en or a.activity_name_ar or a.activity_code}
		for a in frappe.get_all("Activity", filters={"status": "Active", "is_system": 0},
							fields=["activity_code", "activity_name_ar", "activity_name_en"],
							order_by="sort_order", limit=100)
	]

	if not (_can_accountant() or _can_manager()):
		ctx["restricted"] = True
		return ctx

	# ---------------- 10 KPIs ----------------
	rev_d, rev_c = _je_class_totals(company, branch, activity, frm, to, "Revenue")
	exp_d, exp_c = _je_class_totals(company, branch, activity, frm, to, "Expense")
	revenue = rev_c - rev_d
	expenses = exp_d - exp_c
	net_profit = revenue - expenses

	prev_rev_d, prev_rev_c = _je_class_totals(company, branch, activity, pfrm, pto, "Revenue") if pfrm else (0, 0)
	prev_exp_d, prev_exp_c = _je_class_totals(company, branch, activity, pfrm, pto, "Expense") if pfrm else (0, 0)
	prev_revenue = prev_rev_c - prev_rev_d
	prev_expenses = prev_exp_d - prev_exp_c
	prev_profit = prev_revenue - prev_expenses

	cash, bank = _cash_bank_split(company, branch, activity)
	prev_cash, prev_bank = _cash_bank_split(company, branch, activity, as_of=pto) if pto else (None, None)

	deb_count, debtors = _party_outstanding("Sales Invoice", company, branch, activity)
	cred_count, creditors = _party_outstanding("Purchase Invoice", company, branch, activity)
	prev_debt_count, prev_debtors = _party_outstanding("Sales Invoice", company, branch, activity, as_of=pto) if pto else (0, None)
	prev_cred_count, prev_creditors = _party_outstanding("Purchase Invoice", company, branch, activity, as_of=pto) if pto else (0, None)

	inv_value = _inventory_value(company, branch, activity)
	prev_inv = _inventory_value(company, branch, activity, as_of=pto) if pto else None

	proj_cost = _project_costs(company, branch, activity)
	prev_proj = _project_costs(company, branch, activity, as_of=pto) if pto else None

	od_pay_count, overdue_pay = _overdue_payables(company, branch, activity)
	prev_od_count, prev_overdue_pay = _overdue_payables(company, branch, activity, as_of=pto) if pto else (0, None)
	od_rec_count, overdue_rec = _overdue_receivables(company, branch, activity)

	# ---- extended financial KPIs (additive — spec phase 3) ----
	total_assets = _class_balance(company, branch, activity, "Asset", as_of=to)
	total_liab = -_class_balance(company, branch, activity, "Liability", as_of=to)
	total_eq = -_class_balance(company, branch, activity, "Equity", as_of=to)
	if pto:
		prev_assets = _class_balance(company, branch, activity, "Asset", as_of=pto)
		prev_liab = -_class_balance(company, branch, activity, "Liability", as_of=pto)
		prev_eq = -_class_balance(company, branch, activity, "Equity", as_of=pto)
	else:
		prev_assets = prev_liab = prev_eq = None

	open_adv = _open_advances(company, branch, activity)
	ctr_dues = _contractor_dues(company, branch)
	net_cf = _period_net_cashflow(company, branch, activity, frm, to)
	prev_cf = _period_net_cashflow(company, branch, activity, pfrm, pto) if pfrm else None

	ctx["kpis"] = [
		_kpi("revenue", revenue, prev_revenue, "rp_pl"),
		_kpi("expenses", expenses, prev_expenses, "rp_pl", invert=True),
		_kpi("net_profit", net_profit, prev_profit, "rp_pl"),
		_kpi("cash", cash, prev_cash, "bank"),
		_kpi("bank", bank, prev_bank, "bank"),
		_kpi("debtors", debtors, prev_debtors, "rp_ar"),
		_kpi("creditors", creditors, prev_creditors, "rp_ap"),
		_kpi("inventory", inv_value, prev_inv, "inv"),
		_kpi("project_costs", proj_cost, prev_proj, "project"),
		_kpi("overdue_pay", overdue_pay, prev_overdue_pay, "rp_ap", invert=True),
		_kpi("total_assets", total_assets, prev_assets, "bs"),
		_kpi("total_liabilities", total_liab, prev_liab, "bs"),
		_kpi("total_equity", total_eq, prev_eq, "soce"),
		_kpi("open_advances", open_adv, None, "adv"),
		_kpi("contractor_dues", ctr_dues, None, "ctr"),
		_kpi("cash_flow", net_cf, prev_cf, "cf"),
	]

	# ---------------- alerts & actions ----------------
	alerts = []

	def _count(dt, extra=None):
		f = {"company": company, "docstatus": 0}
		if branch:
			f["branch"] = branch
		if extra:
			f.update(extra)
		return _counts(dt, f)

	draft_je = _count("Journal Entry")
	if draft_je:
		alerts.append({"severity": "warn", "icon": "book", "key": "draft_je",
					   "params": {"count": draft_je},
					   "action": {"label_key": "review_je", "type": "list", "target": "Journal Entry"}})
	draft_si = _count("Sales Invoice")
	draft_pi = _count("Purchase Invoice")
	if draft_si or draft_pi:
		alerts.append({"severity": "warn", "icon": "file-text-o", "key": "draft_invoices",
					   "params": {"si": draft_si, "pi": draft_pi},
					   "action": {"label_key": "view_invoices", "type": "list", "target": "Sales Invoice"}})
	if od_rec_count:
		alerts.append({"severity": "danger", "icon": "clock-o", "key": "overdue_receivables",
					   "params": {"count": od_rec_count, "amount": overdue_rec},
					   "action": {"label_key": "overdue_report", "type": "report", "target": "Overdue Receivables"}})
	if od_pay_count:
		alerts.append({"severity": "danger", "icon": "credit-card", "key": "overdue_payables",
					   "params": {"count": od_pay_count, "amount": overdue_pay},
					   "action": {"label_key": "payables_aging", "type": "report", "target": "Payables Aging"}})

	# low / dead stock
	stock_rows = frappe.db.sql(
		"""SELECT s.item_code, i.item_name, i.reorder_level,
				SUM(s.qty_in - s.qty_out) qty, MAX(s.posting_date) last_move
			FROM `tabStock Ledger Entry` s
			LEFT JOIN `tabItem` i ON i.item_code = s.item_code
			WHERE s.is_cancelled = 0 AND s.company = %s
			  {branch_f}{act_f}
			GROUP BY s.item_code, i.item_name, i.reorder_level""".format(
			branch_f=" AND s.branch = %s" if branch else "",
			act_f=" AND s.activity = %s" if activity else "",
		),
		([company] + ([branch] if branch else []) + ([activity] if activity else [])),
		as_dict=True,
	)
	low_stock = [r for r in stock_rows if (r.reorder_level or 0) > 0 and (r.qty or 0) < r.reorder_level]
	dead_stock = [r for r in stock_rows if (r.qty or 0) > 0 and r.last_move and
				  str(r.last_move) < str(date.today() - timedelta(days=90))]
	if low_stock:
		alerts.append({"severity": "warn", "icon": "cube", "key": "low_stock",
					   "params": {"count": len(low_stock)},
					   "action": {"label_key": "stock_balance", "type": "report", "target": "Stock Balance"}})
	if dead_stock:
		alerts.append({"severity": "info", "icon": "archive", "key": "dead_stock",
					   "params": {"count": len(dead_stock)},
					   "action": {"label_key": "dead_stock_report", "type": "report", "target": "Dead Stock Report"}})

	# projects over budget (period expense vs approved budget)
	proj_rows = _project_period_totals(company, branch, activity, frm, to)
	over_budget = [p for p in proj_rows
				   if p.get("approved_budget") and p["approved_budget"] > 0
				   and p.get("expense", 0) > p["approved_budget"]]
	if over_budget:
		alerts.append({"severity": "danger", "icon": "exclamation-circle", "key": "budget_overrun",
					   "params": {"names": "، ".join(p["project_name"] or p["name"] for p in over_budget[:3])},
					   "action": {"label_key": "projects_analysis", "type": "section", "target": "projects"}})

	# purchase orders with no submitted invoice referencing them
	unbilled_po = frappe.db.sql(
		"""SELECT COUNT(*) c FROM `tabPurchase Order` po
		   WHERE po.company=%s AND po.docstatus=1
		     AND NOT EXISTS (
				SELECT 1 FROM `tabPurchase Invoice` pi
				WHERE pi.po_reference = po.name AND pi.docstatus = 1)""",
		(company,), as_dict=True)[0].c
	if unbilled_po:
		alerts.append({"severity": "info", "icon": "shopping-cart", "key": "unbilled_po",
					   "params": {"count": unbilled_po},
					   "action": {"label_key": "unbilled_po_report", "type": "report", "target": "Unbilled Purchase Orders"}})

	ctx["alerts"] = alerts[:10]

	# ---------------- project financial analysis ----------------
	ctx["projects"] = _project_table(company, branch, activity, frm, to, proj_rows)

	# ---------------- trend (monthly revenue vs expense) ----------------
	ctx["trend"] = _monthly_trend(company, branch, activity)
	ctx["cashflow"] = _monthly_cashflow(company, branch, activity)
	ctx["journal_activity"] = _monthly_journal_activity(company, branch, activity)

	# ---------------- expense mix ----------------
	ctx["expense_mix"] = frappe.db.sql(
		"""SELECT jea.account AS account,
				COALESCE(SUM(jea.debit - jea.credit),0) AS amount
			FROM `tabJournal Entry Account` jea
			JOIN `tabJournal Entry` je ON je.name = jea.parent
			JOIN `tabChart of Account` coa ON coa.name = jea.account
			WHERE {w} AND coa.account_class = 'Expense'
			GROUP BY jea.account ORDER BY amount DESC LIMIT 8""".format(
			w=_je_filters(company, branch, activity, frm, to)[0]),
		_je_filters(company, branch, activity, frm, to)[1], as_dict=True,
	)

	# ---------------- inventory ----------------
	ctx["inventory"] = _inventory_panel(company, branch, activity, frm, to, stock_rows)

	# server-side permission map for quick actions (client perm cache is unreliable here)
	ctx["permissions"] = {
		dt: {
			"create": bool(frappe.has_permission(dt, "create")),
			"write": bool(frappe.has_permission(dt, "write")),
			"delete": bool(frappe.has_permission(dt, "delete")),
		}
		for dt in [
			"Journal Entry", "Payment Entry", "Sales Invoice", "Purchase Invoice",
			"Purchase Receipt", "Delivery Note", "Stock Entry", "Stock Reconciliation",
			"Purchase Order", "Project", "Budget", "Bank Reconciliation",
			"Bank Statement Import",
		]
	}

	# ---------------- recent operations ----------------
	ctx["recent_ops"] = _recent_operations(company, branch, activity)

	return ctx


def _project_period_totals(company, branch, activity, frm, to):
	"""Per-project revenue/expense from JE lines in the selected window."""
	where, params = _je_filters(company, branch, activity, frm, to)
	where += " AND jea.project IS NOT NULL AND jea.project != ''"
	return frappe.db.sql(
		f"""SELECT jea.project AS name,
				SUM(CASE WHEN coa.account_class='Revenue' THEN jea.credit - jea.debit ELSE 0 END) AS revenue,
				SUM(CASE WHEN coa.account_class='Expense' THEN jea.debit - jea.credit ELSE 0 END) AS expense
			FROM `tabJournal Entry Account` jea
			JOIN `tabJournal Entry` je ON je.name = jea.parent
			JOIN `tabChart of Account` coa ON coa.name = jea.account
			WHERE {where}
			GROUP BY jea.project""",
		params, as_dict=True,
	)


def _project_table(company, branch, activity, frm, to, je_rows):
	je_map = {r["name"]: r for r in je_rows}
	projects = frappe.get_all(
		"Project",
		filters={"company": company},
		fields=["name", "project_name", "status", "progress", "contract_value",
				"approved_budget", "planned_cost", "actual_cost",
				"start_date", "end_date"],
		order_by="modified desc", limit=50,
	)
	out = []
	for p in projects:
		je = je_map.get(p["name"], {})
		rev = float(je.get("revenue") or 0)
		exp = float(je.get("expense") or 0)
		budget = float(p.get("approved_budget") or 0) or float(p.get("planned_cost") or 0)
		out.append({
			"name": p["name"],
			"project_name": p.get("project_name") or p["name"],
			"status": p.get("status"),
			"progress": float(p.get("progress") or 0),
			"contract_value": float(p.get("contract_value") or 0),
			"approved_budget": budget,
			"planned_cost": float(p.get("planned_cost") or 0),
			"actual_cost": float(p.get("actual_cost") or 0),
			"revenue": rev,
			"expense": exp,
			"profit": rev - exp,
			"budget_used_pct": round((exp / budget) * 100, 1) if budget > 0 else None,
		})
	# projects seen only in JE lines (not in Project master)
	known = {p["name"] for p in projects}
	for name, je in je_map.items():
		if name not in known:
			rev = float(je.get("revenue") or 0)
			exp = float(je.get("expense") or 0)
			out.append({"name": name, "project_name": name, "status": "—",
						"progress": None, "contract_value": 0, "approved_budget": 0,
						"planned_cost": 0, "actual_cost": 0,
						"revenue": rev, "expense": exp, "profit": rev - exp,
						"budget_used_pct": None})
	out.sort(key=lambda r: r["expense"] + r["revenue"], reverse=True)
	return out[:25]


def _monthly_trend(company, branch, activity):
	"""Last 6 calendar months of revenue vs expense."""
	where, params = _je_filters(company, branch, activity, None, None)
	rows = frappe.db.sql(
		f"""SELECT DATE_FORMAT(je.posting_date, '%%Y-%%m') m,
				SUM(CASE WHEN coa.account_class='Revenue' THEN jea.credit - jea.debit ELSE 0 END) rev,
				SUM(CASE WHEN coa.account_class='Expense' THEN jea.debit - jea.credit ELSE 0 END) exp
			FROM `tabJournal Entry Account` jea
			JOIN `tabJournal Entry` je ON je.name = jea.parent
			JOIN `tabChart of Account` coa ON coa.name = jea.account
			WHERE {where} AND je.posting_date >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH)
			GROUP BY m ORDER BY m""",
		params, as_dict=True,
	)
	data = {r["m"]: {"revenue": float(r.rev or 0), "expense": float(r.exp or 0)} for r in rows}
	labels, revenue, expense = [], [], []
	today = date.today()
	y, mth = today.year, today.month
	seq = []
	for i in range(5, -1, -1):
		mm = mth - i
		yy = y
		while mm <= 0:
			mm += 12
			yy -= 1
		seq.append(f"{yy:04d}-{mm:02d}")
	for ym in seq:
		d = data.get(ym, {})
		labels.append(ym)
		revenue.append(round(d.get("revenue", 0), 2))
		expense.append(round(d.get("expense", 0), 2))
	return {"labels": labels, "revenue": revenue, "expense": expense}


def _pe_filters(company, branch, activity, frm=None, to=None):
	"""WHERE fragments for Payment Entry queries."""
	sql, params = ["pe.docstatus = 1", "pe.company = %s"], [company]
	if frm:
		sql.append("pe.posting_date >= %s")
		params.append(frm)
	if to:
		sql.append("pe.posting_date <= %s")
		params.append(to)
	if branch:
		sql.append("pe.branch = %s")
		params.append(branch)
	if activity:
		sql.append("pe.activity = %s")
		params.append(activity)
	return " AND ".join(sql), params


def _monthly_cashflow(company, branch, activity):
	"""Last 6 calendar months of cash received vs paid (submitted Payment Entries)."""
	where, params = _pe_filters(company, branch, activity)
	rows = frappe.db.sql(
		f"""SELECT DATE_FORMAT(pe.posting_date, '%%Y-%%m') m,
				SUM(CASE WHEN pe.payment_purpose = 'Customer Receipt' THEN pe.paid_amount ELSE 0 END) rec,
				SUM(CASE WHEN pe.payment_purpose IN ('Supplier Payment', 'Tax / Statutory') THEN pe.paid_amount ELSE 0 END) paid
			FROM `tabPayment Entry` pe
			WHERE {where} AND pe.posting_date >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH)
			GROUP BY m ORDER BY m""",
		params, as_dict=True,
	)
	data = {r["m"]: {"received": float(r.rec or 0), "paid": float(r.paid or 0)} for r in rows}
	labels, received, paid = [], [], []
	today = date.today()
	y, mth = today.year, today.month
	seq = []
	for i in range(5, -1, -1):
		mm = mth - i
		yy = y
		while mm <= 0:
			mm += 12
			yy -= 1
		seq.append(f"{yy:04d}-{mm:02d}")
	for ym in seq:
		d = data.get(ym, {})
		labels.append(ym)
		received.append(round(d.get("received", 0), 2))
		paid.append(round(d.get("paid", 0), 2))
	return {"labels": labels, "received": received, "paid": paid}


def _monthly_journal_activity(company, branch, activity):
	"""Last 6 calendar months of journal-entry counts and debit volume."""
	where, params = _je_filters(company, branch, None, None, None)
	if activity:
		where += (
			" AND (je.activity = %s OR EXISTS ("
			"SELECT 1 FROM `tabJournal Entry Account` jea "
			"WHERE jea.parent = je.name "
			"AND COALESCE(NULLIF(jea.activity, ''), je.activity) = %s))"
		)
		params += [activity, activity]
	rows = frappe.db.sql(
		f"""SELECT DATE_FORMAT(je.posting_date, '%%Y-%%m') m,
				COUNT(*) cnt,
				COALESCE(SUM(t.total_debit),0) amt
			FROM `tabJournal Entry` je
			LEFT JOIN (
				SELECT parent, SUM(debit) total_debit
				FROM `tabJournal Entry Account` GROUP BY parent
			) t ON t.parent = je.name
			WHERE {where} AND je.posting_date >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH)
			GROUP BY m ORDER BY m""",
		params, as_dict=True,
	)
	data = {r["m"]: {"count": int(r.cnt or 0), "amount": float(r.amt or 0)} for r in rows}
	labels, counts, amounts = [], [], []
	today = date.today()
	y, mth = today.year, today.month
	seq = []
	for i in range(5, -1, -1):
		mm = mth - i
		yy = y
		while mm <= 0:
			mm += 12
			yy -= 1
		seq.append(f"{yy:04d}-{mm:02d}")
	for ym in seq:
		d = data.get(ym, {})
		labels.append(ym)
		counts.append(d.get("count", 0))
		amounts.append(round(d.get("amount", 0), 2))
	return {"labels": labels, "count": counts, "amount": amounts}


def _inventory_panel(company, branch, activity, frm, to, stock_rows):
	# period in/out
	filters, params = ["is_cancelled = 0", "company = %s"], [company]
	if branch:
		filters.append("branch = %s")
		params.append(branch)
	if activity:
		filters.append("activity = %s")
		params.append(activity)
	where = " AND ".join(filters)
	if frm:
		where += " AND posting_date >= %s"
		params.append(frm)
	if to:
		where += " AND posting_date <= %s"
		params.append(to)
	mv = frappe.db.sql(
		f"""SELECT COALESCE(SUM(qty_in),0) qi, COALESCE(SUM(qty_out),0) qo
			FROM `tabStock Ledger Entry` WHERE {where}""",
		params, as_dict=True)[0]
	transfers = frappe.db.count("Stock Entry", {
		"company": company, "docstatus": 1, "purpose": "Material Transfer",
		**({"posting_date": ["between", [frm, to]]} if frm and to else {}),
	})
	# warehouse values (latest SLE per item+warehouse)
	wh_filters, wh_params = ["s.is_cancelled = 0", "s.company = %s"], [company]
	if branch:
		wh_filters.append("s.branch = %s")
		wh_params.append(branch)
	if activity:
		wh_filters.append("s.activity = %s")
		wh_params.append(activity)
	wh_where = " AND ".join(wh_filters)
	by_wh = frappe.db.sql(
		f"""SELECT s.warehouse AS warehouse, COALESCE(SUM(s.stock_value),0) AS value,
				COUNT(DISTINCT s.item_code) AS items
			FROM `tabStock Ledger Entry` s
			WHERE {wh_where}
			AND NOT EXISTS (
				SELECT 1 FROM `tabStock Ledger Entry` s2
				WHERE s2.item_code = s.item_code AND s2.warehouse = s.warehouse
				  AND s2.is_cancelled = 0
				  AND (s2.posting_date > s.posting_date
				       OR (s2.posting_date = s.posting_date AND s2.creation > s.creation))
			)
			GROUP BY s.warehouse ORDER BY value DESC LIMIT 8""",
		wh_params, as_dict=True,
	)
	recent = frappe.db.sql(
		f"""SELECT posting_date, item_code, warehouse, qty_in, qty_out,
				valuation_rate, voucher_type, voucher_no, project
			FROM `tabStock Ledger Entry`
			WHERE {where} ORDER BY posting_date DESC, creation DESC LIMIT 10""",
		params, as_dict=True,
	)
	low = sorted(
		[{"item_code": r.item_code, "item_name": r.item_name, "qty": float(r.qty or 0),
		  "reorder_level": float(r.reorder_level or 0)} for r in stock_rows
		 if (r.reorder_level or 0) > 0 and (r.qty or 0) < r.reorder_level],
		key=lambda r: r["qty"])[:8]
	dead = [{"item_code": r.item_code, "item_name": r.item_name, "qty": float(r.qty or 0),
			 "last_move": str(r.last_move)[:10]} for r in stock_rows
			if (r.qty or 0) > 0 and r.last_move and
			str(r.last_move) < str(date.today() - timedelta(days=90))][:8]
	items_with_stock = sum(1 for r in stock_rows if (r.qty or 0) > 0)
	return {
		"value": _inventory_value(company, branch, activity),
		"items_with_stock": items_with_stock,
		"qty_in": float(mv.qi or 0),
		"qty_out": float(mv.qo or 0),
		"transfers": int(transfers or 0),
		"low_stock": low,
		"dead_stock": dead,
		"by_warehouse": [{"warehouse": w.warehouse, "value": float(w.value or 0),
						  "items": int(w["items"] or 0)} for w in by_wh],
		"recent": [{"date": str(r.posting_date)[:10], "item": r.item_code,
					"item_name": r.item_code, "warehouse": r.warehouse,
					"qty_in": float(r.qty_in or 0), "qty_out": float(r.qty_out or 0),
					"rate": float(r.valuation_rate or 0),
					"voucher": f"{r.voucher_type}:{r.voucher_no}",
					"project": r.project or ""} for r in recent],
	}


def _recent_operations(company, branch, activity):
	"""Unified latest-operations feed across financial + stock documents."""
	ops = []

	# Journal entries (amount from lines)
	je_where = "je.company = %s"
	je_params = [company]
	if branch:
		je_where += " AND je.branch = %s"
		je_params.append(branch)
	if activity:
		je_where += " AND je.activity = %s"
		je_params.append(activity)
	jes = frappe.db.sql(
		f"""SELECT je.name, je.posting_date, je.docstatus, je.owner,
				je.workflow_state, je.reference
			FROM `tabJournal Entry` je WHERE {je_where}
			ORDER BY je.posting_date DESC, je.creation DESC LIMIT 8""",
		je_params, as_dict=True,
	)
	if jes:
		names = tuple(j.name for j in jes)
		lines = frappe.db.sql(
			"""SELECT parent, SUM(debit) amt,
				   MAX(NULLIF(project,'')) proj,
				   MAX(NULLIF(party,'')) pty
			   FROM `tabJournal Entry Account`
			   WHERE parent IN %s GROUP BY parent""",
			(names,), as_dict=True,
		)
		lmap = {l.parent: l for l in lines}
		for j in jes:
			l = lmap.get(j.name, {})
			ops.append(_op("Journal Entry", j.name, j.posting_date, j.docstatus,
						   j.owner, j.workflow_state, l.get("proj"),
						   l.get("pty") or "", float(l.get("amt") or 0),
						   sub=j.reference or ""))

	def _docs(dt, date_field, amount_field, party_field):
		meta = frappe.get_meta(dt)
		f, p = ["company=%s", "docstatus IN (0,1)"], [company]
		if branch and meta.has_field("branch"):
			f.append("branch=%s")
			p.append(branch)
		if activity and meta.has_field("activity"):
			f.append("activity=%s")
			p.append(activity)
		where = " AND ".join(f)
		amt = amount_field if amount_field else "0"
		party = party_field if party_field and meta.has_field(party_field) else "NULL"
		proj = "project" if meta.has_field("project") else "NULL"
		return frappe.db.sql(
			f"""SELECT name, {date_field} d, docstatus, owner, workflow_state,
					{party} party, {amt} amt, {proj} project
				FROM `tab{dt}` WHERE {where}
				ORDER BY {date_field} DESC, creation DESC LIMIT 8""",
			p, as_dict=True)

	for dt, df, af, pf in [
		("Sales Invoice", "posting_date", "grand_total", "customer"),
		("Purchase Invoice", "posting_date", "grand_total", "supplier"),
		("Payment Entry", "posting_date", "paid_amount", "party"),
		("Stock Entry", "posting_date", "0", "purpose"),
		("Delivery Note", "transaction_date", "grand_total", "customer"),
		("Purchase Receipt", "posting_date", "grand_total", "supplier"),
	]:
		try:
			for r in _docs(dt, df, af, pf):
				ops.append(_op(dt, r.name, r.d, r.docstatus, r.owner,
							   r.workflow_state, getattr(r, "project", None),
							   r.party or "", float(r.amt or 0)))
		except Exception:
			frappe.log_error(frappe.get_traceback(), f"command_center ops {dt}")

	ops.sort(key=lambda o: (o["date"] or ""), reverse=True)
	return ops[:18]


def _clean_status(text: str) -> str:
	"""Drop product-brand prefixes (Omnexa/ERPGenex) from workflow state labels."""
	if not text:
		return ""
	cleaned = re.sub(r"(?i)\b(omnexa|erpgenex)\b\.?\s*", "", text)
	return re.sub(r"\s+", " ", cleaned).strip(" -–—")


def _op(dt, name, d, docstatus, owner, workflow_state, project, party, amount, sub=""):
	status_label, status_tone = _DOC_STATUS.get(docstatus, ("—", "muted"))
	if docstatus == 1 and workflow_state:
		status_label = _clean_status(workflow_state) or status_label
	return {
		"doctype": dt, "label": _DOC_LABELS.get(dt, dt), "name": name,
		"date": str(d)[:10] if d else "", "status": status_label, "tone": status_tone,
		"owner": owner or "", "project": project or "", "party": party or "",
		"amount": round(amount, 2), "sub": sub or "",
		"docstatus": docstatus, "wstate": _clean_status(workflow_state or ""),
	}


@frappe.whitelist()
def get_fiscal_periods() -> dict:
	"""Fiscal year periods with freeze status — read-only visibility for the
	workspace. Freeze/unfreeze stays inside the Fiscal Year form which enforces
	Accounts/System Manager permission and separation-of-duties."""
	frappe.has_permission("Fiscal Year", "read", throw=True)
	rows = frappe.get_all(
		"Fiscal Year Period",
		fields=[
			"name", "parent", "period_name", "period_start_date",
			"period_end_date", "frozen", "frozen_by", "frozen_on",
		],
		order_by="period_start_date asc",
		limit_page_length=500,
	)
	years = {r.parent for r in rows}
	yinfo = {}
	for y in years:
		yinfo[y] = frappe.db.get_value(
			"Fiscal Year", y,
			["company", "activity", "year_start_date", "year_end_date"],
			as_dict=True,
		) or {}
	out = []
	for r in rows:
		y = yinfo.get(r.parent) or {}
		out.append({
			"name": r.name,
			"fiscal_year": r.parent,
			"company": y.get("company"),
			"activity": y.get("activity"),
			"period_name": r.period_name,
			"start": str(r.period_start_date),
			"end": str(r.period_end_date),
			"frozen": bool(r.frozen),
			"frozen_by": r.frozen_by,
			"frozen_on": str(r.frozen_on) if r.frozen_on else "",
		})
	return {"periods": out, "can_manage": _can_manager()}


@frappe.whitelist()
def get_beginner_checklist(company: str | None = None) -> dict:
	"""Read-only onboarding checklist for the Accounting Workspace.

	Counts key master data and first transactions so a beginner accountant
	can see what is already set up and what to do next. Same role gate as
	the rest of the workspace API; every count is best-effort.
	"""
	frappe.has_permission("Journal Entry", "read", throw=True)
	company = _company([company] if company else None)
	scoped = {"company": company} if company else {}

	def _count(doctype: str, extra: dict | None = None) -> int:
		try:
			return frappe.db.count(doctype, {**scoped, **(extra or {})})
		except Exception:
			return 0

	return {
		"company": company,
		"companies": frappe.db.count("Company"),
		"fiscal_years": frappe.db.count("Fiscal Year"),
		"accounts": _count("Chart of Account", {"is_group": 0}),
		"customers": _count("Customer"),
		"suppliers": _count("Supplier"),
		"items": _count("Item"),
		"warehouses": _count("Warehouse"),
		"modes_of_payment": _count("Mode of Payment"),
		"bank_accounts": _count("Bank Account"),
		"si_draft": _count("Sales Invoice", {"docstatus": 0}),
		"si_submitted": _count("Sales Invoice", {"docstatus": 1}),
		"pi_submitted": _count("Purchase Invoice", {"docstatus": 1}),
		"je_submitted": _count("Journal Entry", {"docstatus": 1}),
		"pe_submitted": _count("Payment Entry", {"docstatus": 1}),
	}
