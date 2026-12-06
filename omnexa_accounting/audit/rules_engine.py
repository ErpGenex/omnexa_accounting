# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Audit Rules Engine — configurable control rules producing Audit Findings.

Rules are seeded as ``Audit Rule`` documents (key + severity + thresholds).
Each detector returns candidate findings; ``run_audit`` persists them
idempotently — an open finding for the same rule+document is never
duplicated. Findings are never deleted (see Control Finding controller);
they move through Detected → … → Closed.
"""

from __future__ import annotations

import json

import frappe
from frappe import _
from frappe.utils import add_days, nowdate, now_datetime, today

OPEN_STATUSES = ("Detected", "Assigned", "Investigating", "Corrective Action", "Approval")


# ---------------------------------------------------------------- detectors

def _rows(sql: str, values: dict | None = None) -> list[dict]:
	return frappe.db.sql(sql, values or {}, as_dict=True)


def rule_unbalanced_journal_entry(thresholds: dict) -> list[dict]:
	"""Submitted Journal Entries whose accounts do not balance."""
	rows = _rows(
		"""
		SELECT je.name, je.company, je.branch, je.posting_date
		FROM `tabJournal Entry` je
		WHERE je.docstatus = 1
		  AND ABS(
			(SELECT IFNULL(SUM(debit),0)  FROM `tabJournal Entry Account` a WHERE a.parent = je.name)
			- (SELECT IFNULL(SUM(credit),0) FROM `tabJournal Entry Account` a WHERE a.parent = je.name)
		  ) > 0.01
		"""
	)
	for r in rows:
		r["document_name"], r["document_type"] = r["name"], "Journal Entry"
	return rows


def rule_duplicate_supplier_invoice(thresholds: dict) -> list[dict]:
	"""Same supplier + same supplier reference billed more than once."""
	rows = _rows(
		"""
		SELECT pi.name, pi.supplier, pi.company, pi.branch, pi.posting_date,
		       pi.reference, pi.grand_total
		FROM `tabPurchase Invoice` pi
		WHERE pi.docstatus = 1
		  AND pi.reference IS NOT NULL AND pi.reference != ''
		  AND (pi.supplier, pi.reference) IN (
			SELECT supplier, reference FROM `tabPurchase Invoice`
			WHERE docstatus = 1 AND reference IS NOT NULL AND reference != ''
			GROUP BY supplier, reference HAVING COUNT(*) > 1
		  )
		"""
	)
	for r in rows:
		r["document_name"], r["document_type"] = r["name"], "Purchase Invoice"
		r["amount"] = r.get("grand_total")
		r["reason"] = f"مورد {r.get('supplier')} — مرجع فاتورة مكرر: {r.get('reference')}"
	return rows


def rule_negative_stock_balance(thresholds: dict) -> list[dict]:
	"""Item+warehouse combinations whose ledger balance went negative."""
	rows = _rows(
		"""
		SELECT sle.item_code, sle.warehouse, sle.company,
		       SUM(sle.qty_in - sle.qty_out) AS balance
		FROM `tabStock Ledger Entry` sle
		WHERE sle.is_cancelled = 0
		GROUP BY sle.item_code, sle.warehouse, sle.company
		HAVING balance < 0
		"""
	)
	for r in rows:
		r["document_name"] = f"{r['item_code']}@{r['warehouse']}"
		r["document_type"] = None
		r["reason"] = f"رصيد سالب للصنف {r['item_code']} في {r['warehouse']} ({r['balance']})"
	return rows


def rule_stale_draft_documents(thresholds: dict) -> list[dict]:
	"""Submitted-cycle documents stuck in draft longer than N days."""
	days = int(thresholds.get("days", 7))
	cutoff = add_days(today(), -days)
	out = []
	for dt in ("Sales Invoice", "Purchase Invoice", "Payment Entry", "Journal Entry"):
		try:
			for r in _rows(
				f"""
				SELECT name, company, branch, modified
				FROM `tab{dt}`
				WHERE docstatus = 0 AND modified < %s
				""",
				(cutoff,),
			):
				r["document_name"], r["document_type"] = r["name"], dt
				out.append(r)
		except Exception:
			frappe.log_error(f"audit rule stale_draft: {dt} query failed", "Audit Rules")
	return out


def rule_sales_below_cost(thresholds: dict) -> list[dict]:
	"""Sales Invoice items priced below their latest purchase valuation."""
	rows = _rows(
		"""
		SELECT DISTINCT sii.parent AS name, sii.item_code, sii.rate
		FROM `tabSales Invoice Item` sii
		JOIN `tabSales Invoice` si ON si.name = sii.parent AND si.docstatus = 1
		JOIN `tabStock Ledger Entry` sle
		  ON sle.item_code = sii.item_code AND sle.is_cancelled = 0
		GROUP BY sii.parent, sii.item_code, sii.rate
		HAVING sii.rate > 0 AND MAX(sle.valuation_rate) > 0 AND sii.rate < MAX(sle.valuation_rate) * 0.9
		"""
	)
	for r in rows:
		r["document_name"], r["document_type"] = r["name"], "Sales Invoice"
		r["reason"] = f"بند {r['item_code']} بسعر {r['rate']} أقل من آخر تكلفة شراء"
	return rows


def rule_invoice_missing_journal(thresholds: dict) -> list[dict]:
	"""Submitted invoices whose posting journal is missing or not submitted."""
	rows = _rows(
		"""
		SELECT i.name, i.company, i.branch, i.posting_date, i.grand_total,
		       i.posting_journal_entry, %s AS document_type
		FROM `tabSales Invoice` i
		WHERE i.docstatus = 1
		  AND (
			i.posting_journal_entry IS NULL OR i.posting_journal_entry = ''
			OR NOT EXISTS (
				SELECT 1 FROM `tabJournal Entry` je
				WHERE je.name = i.posting_journal_entry AND je.docstatus = 1
			)
		  )
		""",
		("Sales Invoice",),
	)
	rows += _rows(
		"""
		SELECT i.name, i.company, i.branch, i.posting_date, i.grand_total,
		       i.posting_journal_entry, 'Purchase Invoice' AS document_type
		FROM `tabPurchase Invoice` i
		WHERE i.docstatus = 1
		  AND (
			i.posting_journal_entry IS NULL OR i.posting_journal_entry = ''
			OR NOT EXISTS (
				SELECT 1 FROM `tabJournal Entry` je
				WHERE je.name = i.posting_journal_entry AND je.docstatus = 1
			)
		  )
		"""
	)
	for r in rows:
		r["document_name"] = r["name"]
		r["amount"] = r.get("grand_total")
		r["reason"] = "فاتورة مرحّلة بدون قيد يومية معتمد"
	return rows


def rule_cancelled_doc_active_journal(thresholds: dict) -> list[dict]:
	"""Cancelled invoices still pointing at a live (submitted) journal entry."""
	rows = []
	for dt in ("Sales Invoice", "Purchase Invoice"):
		rows += _rows(
			f"""
			SELECT i.name, i.company, i.branch, i.posting_date, i.posting_journal_entry,
			       '{dt}' AS document_type
			FROM `tab{dt}` i
			JOIN `tabJournal Entry` je
			  ON je.name = i.posting_journal_entry AND je.docstatus = 1
			WHERE i.docstatus = 2
			"""
		)
	for r in rows:
		r["document_name"] = r["name"]
		r["reason"] = f"مستند ملغى ({r['posting_journal_entry']}) وما زال قيده فعّالاً — عكس محاسبي مفقود"
	return rows


def rule_party_dimension_missing(thresholds: dict) -> list[dict]:
	"""Journal lines carrying party_type but no party — breaks sub-ledger reconciliation."""
	rows = _rows(
		"""
		SELECT a.parent AS name, je.company, je.branch, je.posting_date,
		       COUNT(*) AS missing_lines
		FROM `tabJournal Entry Account` a
		JOIN `tabJournal Entry` je ON je.name = a.parent AND je.docstatus = 1
		WHERE a.party_type IS NOT NULL AND a.party_type != ''
		  AND (a.party IS NULL OR a.party = '')
		GROUP BY a.parent
		"""
	)
	for r in rows:
		r["document_name"], r["document_type"] = r["name"], "Journal Entry"
		r["reason"] = f"{r['missing_lines']} بنداً عليه party_type بدون طرف — يمنع تسوية دفتر الأستاذ الفرعي"
	return rows


def rule_negative_outstanding(thresholds: dict) -> list[dict]:
	"""Submitted invoices with negative outstanding (over-allocation)."""
	rows = []
	for dt in ("Sales Invoice", "Purchase Invoice"):
		rows += _rows(
			f"""
			SELECT name, company, branch, posting_date, outstanding_amount,
			       grand_total, '{dt}' AS document_type
			FROM `tab{dt}`
			WHERE docstatus = 1 AND outstanding_amount < -0.01
			"""
		)
	for r in rows:
		r["document_name"] = r["name"]
		r["amount"] = r.get("outstanding_amount")
		r["reason"] = f"رصيد مستحق سالب ({r['outstanding_amount']}) — مبالغ مخصصة زائدة"
	return rows


def rule_payment_missing_journal(thresholds: dict) -> list[dict]:
	"""Submitted receipts/payments with no auto journal entry."""
	rows = _rows(
		"""
		SELECT pe.name, pe.company, pe.branch, pe.posting_date, pe.paid_amount,
		       pe.payment_purpose
		FROM `tabPayment Entry` pe
		WHERE pe.docstatus = 1
		  AND pe.payment_purpose IN ('Customer Receipt', 'Supplier Payment')
		  AND NOT EXISTS (
			SELECT 1 FROM `tabJournal Entry` je
			WHERE je.reference = CONCAT('Payment Entry:', pe.name)
		  )
		"""
	)
	for r in rows:
		r["document_name"], r["document_type"] = r["name"], "Payment Entry"
		r["amount"] = r.get("paid_amount")
		r["reason"] = f"سند {r.get('payment_purpose')} بدون قيد يومية — الخزينة غير ممثلة في الأستاذ"
	return rows


def rule_journal_missing_reference(thresholds: dict) -> list[dict]:
	"""Manual journal entries with no source reference and no remarks."""
	rows = _rows(
		"""
		SELECT name, company, branch, posting_date, entry_type
		FROM `tabJournal Entry`
		WHERE docstatus = 1
		  AND (reference IS NULL OR reference = '')
		  AND (remarks IS NULL OR remarks = '')
		"""
	)
	for r in rows:
		r["document_name"], r["document_type"] = r["name"], "Journal Entry"
		r["reason"] = "قيد يدوي بدون مرجع أو ملاحظات — ضعف في التتبع التدقيقي"
	return rows


RULES = {
	"unbalanced_journal_entry": rule_unbalanced_journal_entry,
	"duplicate_supplier_invoice": rule_duplicate_supplier_invoice,
	"negative_stock_balance": rule_negative_stock_balance,
	"stale_draft_documents": rule_stale_draft_documents,
	"sales_below_cost": rule_sales_below_cost,
	"invoice_missing_journal": rule_invoice_missing_journal,
	"cancelled_doc_active_journal": rule_cancelled_doc_active_journal,
	"party_dimension_missing": rule_party_dimension_missing,
	"negative_outstanding": rule_negative_outstanding,
	"payment_missing_journal": rule_payment_missing_journal,
	"journal_missing_reference": rule_journal_missing_reference,
}

DEFAULT_RULES = {
	"unbalanced_journal_entry": ("قيد يومية غير متوازن", "High"),
	"duplicate_supplier_invoice": ("تكرار فاتورة مورد", "High"),
	"negative_stock_balance": ("رصيد مخزون سالب", "Critical"),
	"stale_draft_documents": ("مستندات مسودة متأخرة", "Medium"),
	"sales_below_cost": ("بيع بأقل من التكلفة", "High"),
	"invoice_missing_journal": ("فاتورة بدون قيد محاسبي", "Critical"),
	"cancelled_doc_active_journal": ("مستند ملغى بقيد فعّال", "Critical"),
	"party_dimension_missing": ("بُعد الطرف مفقود في القيود", "High"),
	"negative_outstanding": ("مستحق سالب على الفواتير", "High"),
	"payment_missing_journal": ("سند دفع بدون قيد محاسبي", "Critical"),
	"journal_missing_reference": ("قيد يدوي بلا توثيق", "Low"),
}


# ---------------------------------------------------------------- engine

def _thresholds(rule) -> dict:
	if not rule.thresholds:
		return {}
	try:
		return json.loads(rule.thresholds) or {}
	except Exception:
		return {}


def _open_finding_exists(rule_key: str, document_name: str) -> bool:
	return bool(
		frappe.db.exists(
			"Control Finding",
			{
				"rule_key": rule_key,
				"document_name": document_name,
				"status": ["in", OPEN_STATUSES],
			},
		)
	)


def _finding_doc(rule, hit: dict) -> dict:
	return {
		"doctype": "Control Finding",
		"rule": rule.name,
		"rule_key": rule.rule_key,
		"finding_type": rule.rule_name,
		"severity": rule.severity,
		"status": "Detected",
		"detected_on": now_datetime(),
		"document_type": hit.get("document_type"),
		"document_name": hit.get("document_name"),
		"company": hit.get("company"),
		"branch": hit.get("branch"),
		"project": hit.get("project"),
		"amount": hit.get("amount"),
		"currency": hit.get("currency") or "EGP",
		"reason": hit.get("reason") or rule.description or rule.rule_name,
	}


@frappe.whitelist()
def run_audit_now(rule_key: str | None = None) -> dict:
	"""Manual trigger — restricted to finance managers."""
	if not frappe.has_permission("Audit Rule", "write"):
		frappe.throw(_("Not permitted to run audit rules."), frappe.PermissionError)
	return run_audit(rule_key=rule_key)


def run_audit(rule_key: str | None = None) -> dict:
	"""Run active audit rules and persist new findings. Returns counts."""
	filters = {"is_active": 1}
	if rule_key:
		filters["rule_key"] = rule_key
	rules = frappe.get_all("Audit Rule", filters=filters, fields=["name", "rule_key", "rule_name", "severity", "description", "thresholds"])

	created = skipped = failed = 0
	for rule in rules:
		detector = RULES.get(rule.rule_key)
		if not detector:
			continue
		try:
			hits = detector(_thresholds(rule)) or []
		except Exception:
			frappe.log_error(f"audit rule {rule.rule_key} failed", "Audit Rules")
			failed += 1
			continue
		for hit in hits:
			doc_name = hit.get("document_name") or hit.get("name")
			if not doc_name:
				continue
			hit = dict(hit)
			hit.setdefault("document_name", doc_name)
			if not hit.get("document_type"):
				hit["document_type"] = _doctype_for_hit(rule.rule_key, hit)
			if _open_finding_exists(rule.rule_key, doc_name):
				skipped += 1
				continue
			try:
				frappe.get_doc(_finding_doc(rule, hit)).insert(ignore_permissions=True)
				created += 1
			except Exception:
				frappe.log_error(f"audit finding insert failed for {rule.rule_key}/{doc_name}", "Audit Rules")
				failed += 1
		frappe.db.set_value("Audit Rule", rule.name, "last_run", now_datetime())

	frappe.db.commit()
	return {"created": created, "skipped_open": skipped, "failed": failed, "rules": len(rules)}


def _doctype_for_hit(rule_key: str, hit: dict) -> str | None:
	if rule_key == "negative_stock_balance":
		return None  # no single document — item/warehouse level finding
	mapping = {
		"unbalanced_journal_entry": "Journal Entry",
		"duplicate_supplier_invoice": "Purchase Invoice",
		"stale_draft_documents": None,  # set per-hit below
		"sales_below_cost": "Sales Invoice",
	}
	return mapping.get(rule_key)


def run_daily_audit() -> dict:
	"""Scheduler entry — daily."""
	try:
		return run_audit()
	except Exception:
		frappe.log_error(frappe.get_traceback(), "Audit Rules daily")
		return {"error": True}


def seed_default_rules() -> int:
	"""Create missing default Audit Rule records. Returns count created."""
	created = 0
	for key, (name, severity) in DEFAULT_RULES.items():
		if frappe.db.exists("Audit Rule", key):
			continue
		frappe.get_doc(
			{
				"doctype": "Audit Rule",
				"rule_key": key,
				"rule_name": name,
				"description": name,
				"severity": severity,
				"is_active": 1,
			}
		).insert(ignore_permissions=True)
		created += 1
	frappe.db.commit()
	return created
