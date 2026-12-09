# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Finance Transaction Wizard — guided creation of real accounting documents.

Every operation produces a genuine document (Payment Entry or Journal Entry),
never a loose manual posting. Journal entries go through the normal submit
flow so ``enforce_posting_permission`` and period checks apply.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.utils import flt, getdate, today

from omnexa_accounting.utils.invoice_posting import _company_default
from omnexa_accounting.utils.posting import assert_posting_date_open

C = "company_field"   # resolve from Company default field
V = "payload"         # account name supplied in the form (validated)
B = "bank"            # from bank_account / mode_of_payment
P = "party_account"   # receivable/payable by party_type


def _f(key, label, ftype="link", doctype=None, reqd=False, **kw):
	f = {"key": key, "label": label, "type": ftype, "reqd": reqd}
	if doctype:
		f["doctype"] = doctype
	f.update(kw)
	return f


# ---------------------------------------------------------------- operations

OPERATIONS = [
	# --- treasury transfers (Journal Entry) ---
	{
		"key": "bank_to_bank_transfer", "label": "تحويل بين حسابين بنكيين", "category": "treasury",
		"kind": "journal_entry",
		"fields": [
			_f("from_bank_account", "من حساب بنكي", doctype="Bank Account", reqd=True),
			_f("to_bank_account", "إلى حساب بنكي", doctype="Bank Account", reqd=True),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
		"debit": (B, {"bank_field": "to_bank_account"}),
		"credit": (B, {"bank_field": "from_bank_account"}),
	},
	{
		"key": "bank_to_cash_deposit", "label": "إيداع نقدية في البنك", "category": "treasury",
		"kind": "journal_entry",
		"fields": [
			_f("bank_account", "الحساب البنكي", doctype="Bank Account", reqd=True),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
		"debit": (B, {"bank_field": "bank_account"}),
		"credit": (C, {"field": "default_petty_cash_gl"}),
	},
	{
		"key": "cash_to_bank_withdrawal", "label": "سحب نقدية من البنك", "category": "treasury",
		"kind": "journal_entry",
		"fields": [
			_f("bank_account", "الحساب البنكي", doctype="Bank Account", reqd=True),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
		"debit": (C, {"field": "default_petty_cash_gl"}),
		"credit": (B, {"bank_field": "bank_account"}),
	},
	{
		"key": "petty_cash_expense", "label": "مصروف من العهدة/النقدية", "category": "treasury",
		"kind": "journal_entry",
		"fields": [
			_f("expense_account", "حساب المصروف", doctype="Chart of Account", reqd=True),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
		"debit": (V, {"field": "expense_account"}),
		"credit": (C, {"field": "default_petty_cash_gl"}),
	},
	# --- receipts & payments (Payment Entry) ---
	{
		"key": "customer_receipt", "label": "سند قبض من عميل", "category": "money",
		"kind": "payment_entry", "purpose": "Customer Receipt", "party_type": "Customer",
		"allow_invoice": True, "invoice_doctype": "Sales Invoice",
		"fields": [
			_f("party", "العميل", doctype="Customer", reqd=True),
			_f("sales_invoice", "فاتورة للتخصيص (اختياري)", doctype="Sales Invoice"),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
	},
	{
		"key": "supplier_payment", "label": "سند صرف لمورد", "category": "money",
		"kind": "payment_entry", "purpose": "Supplier Payment", "party_type": "Supplier",
		"allow_invoice": True, "invoice_doctype": "Purchase Invoice",
		"fields": [
			_f("party", "المورد", doctype="Supplier", reqd=True),
			_f("purchase_invoice", "فاتورة للتخصيص (اختياري)", doctype="Purchase Invoice"),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
	},
	{
		"key": "customer_advance", "label": "سلفة/دفعة مقدمة من عميل", "category": "money",
		"kind": "payment_entry", "purpose": "Customer Receipt", "party_type": "Customer",
		"allow_invoice": False,
		"fields": [
			_f("party", "العميل", doctype="Customer", reqd=True),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
	},
	{
		"key": "supplier_prepayment", "label": "دفعة مقدمة لمورد", "category": "money",
		"kind": "payment_entry", "purpose": "Supplier Payment", "party_type": "Supplier",
		"allow_invoice": False,
		"fields": [
			_f("party", "المورد", doctype="Supplier", reqd=True),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
	},
	# --- loans & financing (Journal Entry) ---
	{
		"key": "loan_received", "label": "استلام قرض/تمويل", "category": "financing",
		"kind": "journal_entry",
		"fields": [
			_f("bank_account", "حساب الإيداع", doctype="Bank Account", reqd=True),
			_f("loan_account", "حساب القرض/التمويل الدائن", doctype="Chart of Account", reqd=True),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
		"debit": (B, {"bank_field": "bank_account"}),
		"credit": (V, {"field": "loan_account"}),
	},
	{
		"key": "loan_repayment", "label": "سداد قرض/تمويل", "category": "financing",
		"kind": "journal_entry",
		"fields": [
			_f("loan_account", "حساب القرض/التمويل", doctype="Chart of Account", reqd=True),
			_f("bank_account", "حساب الصرف", doctype="Bank Account", reqd=True),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
		"debit": (V, {"field": "loan_account"}),
		"credit": (B, {"bank_field": "bank_account"}),
	},
	{
		"key": "loan_interest", "label": "مصروف فوائد قرض", "category": "financing",
		"kind": "journal_entry",
		"fields": [
			_f("interest_account", "حساب الفوائد", doctype="Chart of Account"),
			_f("credit_account", "حساب الدائن (بنك/مستحقات)", doctype="Chart of Account", reqd=True),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
		"debit": (V, {"field": "interest_account", "default_field": "default_finance_cost_gl"}),
		"credit": (V, {"field": "credit_account"}),
	},
	# --- adjustments & settlement (Journal Entry) ---
	{
		"key": "manual_expense", "label": "مصروفات/تسويات مدينة", "category": "adjustments",
		"kind": "journal_entry",
		"fields": [
			_f("expense_account", "حساب المصروف", doctype="Chart of Account", reqd=True),
			_f("credit_account", "حساب الدائن", doctype="Chart of Account", reqd=True),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
		"debit": (V, {"field": "expense_account", "default_field": "default_opex_gl"}),
		"credit": (V, {"field": "credit_account", "default_field": "default_bank_operating_gl"}),
	},
	{
		"key": "manual_revenue", "label": "إيرادات/تسويات دائنة", "category": "adjustments",
		"kind": "journal_entry",
		"fields": [
			_f("debit_account", "حساب المدين", doctype="Chart of Account", reqd=True),
			_f("income_account", "حساب الإيراد", doctype="Chart of Account", reqd=True),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
		"debit": (V, {"field": "debit_account", "default_field": "default_receivable_gl"}),
		"credit": (V, {"field": "income_account", "default_field": "default_sales_revenue_gl"}),
	},
	{
		"key": "accrual", "label": "استحقاق (Accrual)", "category": "adjustments",
		"kind": "journal_entry",
		"fields": [
			_f("expense_account", "حساب المصروف", doctype="Chart of Account", reqd=True),
			_f("accrued_account", "حساب المستحقات", doctype="Chart of Account", reqd=True),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
		"debit": (V, {"field": "expense_account", "default_field": "default_opex_gl"}),
		"credit": (V, {"field": "accrued_account"}),
	},
	{
		"key": "prepayment", "label": "دفعة مقدمة/مصروف مدفوع مسبقاً", "category": "adjustments",
		"kind": "journal_entry",
		"fields": [
			_f("prepaid_account", "حساب الدفعات المقدمة", doctype="Chart of Account", reqd=True),
			_f("bank_account", "حساب الصرف", doctype="Bank Account"),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
		"debit": (V, {"field": "prepaid_account"}),
		"credit": (B, {"bank_field": "bank_account"}),
	},
	{
		"key": "writeoff_receivable", "label": "شطب ذمم مدينة", "category": "adjustments",
		"kind": "journal_entry",
		"fields": [
			_f("party", "العميل", doctype="Customer", reqd=True),
			_f("loss_account", "حساب الخسارة/الديون المعدومة", doctype="Chart of Account", reqd=True),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
		"debit": (V, {"field": "loss_account"}),
		"credit": (P, {"party_type": "Customer"}),
		"party_from": "party",
	},
	{
		"key": "reversal", "label": "قيد عكسي (Reversal)", "category": "adjustments",
		"kind": "journal_entry", "special": "reversal",
		"fields": [
			_f("journal_entry", "القيد المراد عكسه", doctype="Journal Entry", reqd=True),
		],
	},
	# --- custody / petty custody (Journal Entry) ---
	{
		"key": "custody_issue", "label": "صرف عهدة", "category": "custody",
		"kind": "journal_entry",
		"fields": [
			_f("custody_account", "حساب العهدة/السلف", doctype="Chart of Account", reqd=True),
			_f("bank_account", "حساب الصرف", doctype="Bank Account"),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
		"debit": (V, {"field": "custody_account"}),
		"credit": (B, {"bank_field": "bank_account"}),
	},
	{
		"key": "custody_settlement", "label": "تسوية عهدة", "category": "custody",
		"kind": "journal_entry",
		"fields": [
			_f("expense_account", "حساب المصروف", doctype="Chart of Account", reqd=True),
			_f("custody_account", "حساب العهدة", doctype="Chart of Account", reqd=True),
			_f("amount", "المبلغ", "currency", reqd=True),
		],
		"debit": (V, {"field": "expense_account", "default_field": "default_opex_gl"}),
		"credit": (V, {"field": "custody_account"}),
	},
]

OPERATIONS_BY_KEY = {op["key"]: op for op in OPERATIONS}

COMMON_FIELDS = [
	_f("posting_date", "تاريخ الترحيل", "date", reqd=True),
	_f("branch", "الفرع", doctype="Branch"),
	_f("remarks", "البيان/الملاحظات", "data"),
	_f("activity", "النشاط", doctype="Activity"),
	_f("project", "المشروع", doctype="Project"),
	_f("cost_center", "مركز التكلفة", doctype="Cost Center"),
]


# ---------------------------------------------------------------- helpers

def _op(key: str) -> dict:
	op = OPERATIONS_BY_KEY.get(key)
	if not op:
		frappe.throw(_("Unknown operation: {0}").format(key), title=_("Finance Wizard"))
	return op


def _validate_account(account: str, company: str, label: str) -> str:
	if not account:
		frappe.throw(_("{0} is required.").format(label), title=_("Finance Wizard"))
	if not frappe.db.exists("Chart of Account", account):
		frappe.throw(_("GL Account {0} does not exist.").format(account), title=_("Finance Wizard"))
	meta = frappe.get_meta("Chart of Account")
	if frappe.db.get_value("Chart of Account", account, "company") != company:
		frappe.throw(_("Account {0} belongs to a different company.").format(account), title=_("Finance Wizard"))
	if meta.has_field("is_group") and frappe.db.get_value("Chart of Account", account, "is_group"):
		frappe.throw(_("Account {0} is a group account.").format(account), title=_("Finance Wizard"))
	if meta.has_field("is_frozen") and frappe.db.get_value("Chart of Account", account, "is_frozen"):
		frappe.throw(_("Account {0} is frozen.").format(account), title=_("Finance Wizard"))
	return account


def _bank_gl(company: str, bank_account: str | None) -> str | None:
	if bank_account:
		gl = frappe.db.get_value("Bank Account", bank_account, "gl_account")
		if gl:
			return gl
	return _company_default(company, "default_bank_operating_gl")


def _resolve_account(spec: tuple, values: dict, company: str, party_type: str | None = None, party: str | None = None) -> str:
	source, cfg = spec
	if source == C:
		return _company_default(company, cfg["field"])
	if source == B:
		return _bank_gl(company, values.get(cfg.get("bank_field") or "bank_account"))
	if source == P:
		field = "default_receivable_gl" if party_type == "Customer" else "default_trade_payable_gl"
		return _company_default(company, field)
	if source == V:
		account = values.get(cfg["field"])
		if not account and cfg.get("default_field"):
			account = _company_default(company, cfg["default_field"])
		return _validate_account(account, company, cfg["field"])
	return None


def _dims(values: dict) -> dict:
	return {k: values[k] for k in ("activity", "project", "cost_center") if values.get(k)}


def _resolve_lines(op: dict, values: dict, company: str) -> tuple[list[dict], dict | None]:
	"""Return (journal lines, party_dims_or_None)."""
	party_dims = None
	if op.get("party_from") and values.get(op["party_from"]):
		party_dims = {"party_type": op.get("party_type") or "Customer", "party": values[op["party_from"]]}
	if op.get("special") == "reversal":
		return _reversal_lines(values, company), party_dims

	amount = flt(values.get("amount"))
	if amount <= 0:
		frappe.throw(_("Amount must be greater than zero."), title=_("Finance Wizard"))

	debit = _resolve_account(op["debit"], values, company, **(party_dims or {}))
	credit = _resolve_account(op["credit"], values, company, **(party_dims or {}))
	if not debit or not credit:
		frappe.throw(
			_("Could not resolve accounts (debit={0}, credit={1}). Check company defaults.").format(debit, credit),
			title=_("Finance Wizard"),
		)
	_validate_account(debit, company, "debit")
	_validate_account(credit, company, "credit")
	if debit == credit:
		frappe.throw(_("Debit and credit accounts must differ."), title=_("Finance Wizard"))

	dims = _dims(values)
	debit_is_party = op["debit"][0] == P
	lines = [
		{"account": debit, "debit": amount, "credit": 0, **dims, **(party_dims if debit_is_party else {})},
		{"account": credit, "debit": 0, "credit": amount, **dims, **({} if debit_is_party else (party_dims or {}))},
	]
	return lines, party_dims


def _reversal_lines(values: dict, company: str) -> list[dict]:
	je_name = values.get("journal_entry")
	je = frappe.get_doc("Journal Entry", je_name)
	if je.docstatus != 1:
		frappe.throw(_("Only submitted journal entries can be reversed."), title=_("Finance Wizard"))
	if je.company != company:
		frappe.throw(_("Journal Entry belongs to a different company."), title=_("Finance Wizard"))
	lines = []
	for row in je.accounts:
		lines.append(
			{
				"account": row.account,
				"debit": flt(row.credit),
				"credit": flt(row.debit),
				"activity": getattr(row, "activity", None),
				"project": getattr(row, "project", None),
				"cost_center": getattr(row, "cost_center", None),
				"party_type": getattr(row, "party_type", None),
				"party": getattr(row, "party", None),
			}
		)
	values["_reversal_of"] = je.name
	return [l for l in lines if l["debit"] or l["credit"]]


# ---------------------------------------------------------------- API

@frappe.whitelist()
def get_operations() -> list[dict]:
	return [
		{"key": op["key"], "label": op["label"], "category": op["category"], "kind": op["kind"]}
		for op in OPERATIONS
	]


@frappe.whitelist()
def get_operation_schema(operation: str, company: str | None = None) -> dict:
	op = _op(operation)
	fields = [dict(f) for f in COMMON_FIELDS] + [dict(f) for f in op["fields"]]
	if company:
		for f in fields:
			if f["type"] == "link" and f.get("doctype") == "Chart of Account":
				f["company"] = company
			default = _field_default(op, f["key"], company)
			if default:
				f["value"] = default
	return {"operation": operation, "label": op["label"], "kind": op["kind"], "fields": fields}


def _field_default(op: dict, key: str, company: str) -> str | None:
	"""Resolve default account values for account fields."""
	for side in ("debit", "credit"):
		source, cfg = op.get(side) or (None, {})
		if source == V and cfg.get("field") == key and cfg.get("default_field"):
			return _company_default(company, cfg["default_field"])
	return None


def _build_values(op: dict, payload: dict) -> dict:
	values = dict(payload.get("values") or {})
	values.setdefault("posting_date", payload.get("posting_date") or today())
	for k in ("activity", "project", "cost_center"):
		values.setdefault(k, payload.get(k))
	values["remarks"] = payload.get("remarks") or values.get("remarks")
	return values


def _check_common(op: dict, values: dict, company: str, need_branch: bool) -> None:
	if not company or not frappe.db.exists("Company", company):
		frappe.throw(_("Company is required."), title=_("Finance Wizard"))
	posting_date = getdate(values.get("posting_date") or today())
	assert_posting_date_open(company, posting_date)
	for f in op["fields"] + COMMON_FIELDS:
		if f.get("reqd") and not values.get(f["key"]) and f["key"] != "posting_date":
			frappe.throw(_("{0} is required.").format(f["label"]), title=_("Finance Wizard"))
	if need_branch and not values.get("branch"):
		frappe.throw(_("Branch is required."), title=_("Finance Wizard"))


@frappe.whitelist()
def preview_operation(payload: dict | str) -> dict:
	"""Resolve journal lines without saving — for the review step."""
	if isinstance(payload, str):
		import json

		payload = json.loads(payload)
	op = _op(payload.get("operation"))
	company = payload.get("company")
	values = _build_values(op, payload)
	_check_common(op, values, company, need_branch=(op["kind"] == "payment_entry"))

	if op["kind"] == "payment_entry":
		return {"kind": "payment_entry", "summary": _payment_summary(op, values)}
	lines, _ = _resolve_lines(op, values, company)
	return {"kind": "journal_entry", "lines": lines}


def _payment_summary(op: dict, values: dict) -> str:
	invoice_key = "sales_invoice" if op.get("invoice_doctype") == "Sales Invoice" else "purchase_invoice"
	inv = values.get(invoice_key)
	return _(
		"{0} — الطرف: {1} — المبلغ: {2} — الفاتورة: {3}"
	).format(op["label"], values.get("party"), flt(values.get("amount")), inv or "—")


@frappe.whitelist()
def execute_operation(payload: dict | str) -> dict:
	"""Create and submit the real document. Posting permission is enforced
	by the standard ``before_submit`` hooks."""
	if isinstance(payload, str):
		import json

		payload = json.loads(payload)
	op = _op(payload.get("operation"))
	company = payload.get("company")
	values = _build_values(op, payload)
	_check_common(op, values, company, need_branch=(op["kind"] == "payment_entry"))

	if op["kind"] == "payment_entry":
		name = _create_payment_entry(op, values, company)
		return {"kind": "payment_entry", "name": name}
	return _create_journal_entry(op, values, company)


def _create_payment_entry(op: dict, values: dict, company: str) -> str:
	pe = frappe.new_doc("Payment Entry")
	pe.company = company
	pe.branch = values.get("branch")
	pe.party_type = op["party_type"]
	pe.party = values.get("party")
	pe.payment_purpose = op["purpose"]
	pe.paid_amount = flt(values.get("amount"))
	pe.posting_date = values.get("posting_date")
	for k in ("activity", "project"):
		if values.get(k) and pe.meta.has_field(k):
			setattr(pe, k, values[k])
	invoice_key = "sales_invoice" if op.get("invoice_doctype") == "Sales Invoice" else "purchase_invoice"
	inv = values.get(invoice_key)
	if inv and op.get("allow_invoice"):
		outstanding = flt(frappe.db.get_value(op["invoice_doctype"], inv, "outstanding_amount") or 0)
		if outstanding <= 0:
			frappe.throw(_("Referenced invoice has no outstanding amount."), title=_("Finance Wizard"))
		pe.append(
			"references",
			{
				"reference_doctype": op["invoice_doctype"],
				"reference_name": inv,
				"allocated_amount": min(pe.paid_amount, outstanding),
			},
		)
	pe.insert()
	pe.submit()
	return pe.name


def _create_journal_entry(op: dict, values: dict, company: str) -> dict:
	lines, _ = _resolve_lines(op, values, company)
	if not lines:
		frappe.throw(_("No journal lines resolved."), title=_("Finance Wizard"))
	je = frappe.new_doc("Journal Entry")
	je.company = company
	if values.get("branch") and je.meta.has_field("branch"):
		je.branch = values["branch"]
	je.posting_date = values.get("posting_date")
	je.reference = f"Finance Wizard: {op['key']}"
	je.remarks = values.get("remarks") or op["label"]
	if values.get("_reversal_of"):
		je.reference = f"Reversal of {values['_reversal_of']}"
		je.remarks = (values.get("remarks") or "") + f" | عكس قيد {values['_reversal_of']}"
	for line in lines:
		je.append("accounts", {k: v for k, v in line.items() if v not in (None, "")})
	je.insert()
	je.submit()
	return {"kind": "journal_entry", "name": je.name, "journal_entry": je.name}
