# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Visual/content regression harness for financial script reports.

Produces a deterministic fingerprint (SHA-256) of each report's
columns + rows for a fixed filter set, and compares against a
per-site baseline stored under ``sites/<site>/private/files``.

Usage (bench execute):

    bench --site SITE execute \\
        omnexa_accounting.scripts.report_visual_regression.generate_baseline

    bench --site SITE execute \\
        omnexa_accounting.scripts.report_visual_regression.compare_baseline

Or programmatically::

    from omnexa_accounting.scripts.report_visual_regression import compare_baseline
    diffs = compare_baseline()

Regenerate after intentional report changes::

    UPDATE_REPORT_BASELINE=1 bench --site SITE execute \\
        omnexa_accounting.scripts.report_visual_regression.generate_baseline
"""

from __future__ import annotations

import hashlib
import importlib
import json
import os

import frappe
from frappe.utils import get_site_path

GOLDEN_REPORTS = {
	"Trial Balance": ("trial_balance", "trial_balance"),
	"Balance Sheet": ("balance_sheet", "balance_sheet"),
	"General Ledger": ("general_ledger", "general_ledger"),
	"Income Statement": ("income_statement", "income_statement"),
	"Statement of Changes in Equity": (
		"statement_of_changes_in_equity",
		"statement_of_changes_in_equity",
	),
	"Statement of Other Comprehensive Income": (
		"statement_of_other_comprehensive_income",
		"statement_of_other_comprehensive_income",
	),
	"IFRS 18 Statement of Profit or Loss": (
		"ifrs_18_statement_of_profit_or_loss",
		"ifrs_18_statement_of_profit_or_loss",
	),
	"Lease Disclosures IFRS 16": ("lease_disclosures_ifrs_16", "lease_disclosures_ifrs_16"),
	"Fair Value Measurements IFRS 13": (
		"fair_value_measurements_ifrs_13",
		"fair_value_measurements_ifrs_13",
	),
	"Income Tax Reconciliation IAS 12": (
		"income_tax_reconciliation_ias_12",
		"income_tax_reconciliation_ias_12",
	),
	"Related Party Transactions IAS 24": (
		"related_party_transactions_ias_24",
		"related_party_transactions_ias_24",
	),
}

_BASELINE_FILENAME = "report_baselines.json"


def _baseline_path() -> str:
	return get_site_path("private", "files", _BASELINE_FILENAME)


def _golden_filters() -> dict:
	company = frappe.db.get_value("Company", {}, "name", order_by="creation asc")
	return {
		"company": company,
		"from_date": "2000-01-01",
		"to_date": "2100-12-31",
	}


def _normalize(value):
	if isinstance(value, dict):
		return {k: _normalize(v) for k, v in sorted(value.items())}
	if isinstance(value, (list, tuple)):
		return [_normalize(v) for v in value]
	if hasattr(value, "isoformat"):
		return value.isoformat()
	return value


def report_fingerprint(report_name: str, filters: dict | None = None) -> dict:
	"""Run a script report and return a structural + data fingerprint."""
	entry = GOLDEN_REPORTS.get(report_name)
	if not entry:
		return {"error": f"Report {report_name} is not in the golden set"}
	module_path = f"omnexa_accounting.omnexa_accounting.report.{entry[0]}.{entry[1]}"
	module = importlib.import_module(module_path)
	result = module.execute(filters or _golden_filters())
	if isinstance(result, tuple):
		columns, data = result[0], result[1]
	else:
		columns, data = result.get("columns"), result.get("result") or result.get("data")
	payload = {
		"columns": [
			{"label": c.get("label"), "fieldname": c.get("fieldname"), "fieldtype": c.get("fieldtype")}
			for c in (columns or [])
		],
		"row_count": len(data or []),
		"sections": sorted({r.get("section") for r in (data or []) if isinstance(r, dict)}),
		"data": _normalize(data),
	}
	encoded = json.dumps(payload, sort_keys=True, default=str, ensure_ascii=False)
	return {
		"sha256": hashlib.sha256(encoded.encode("utf-8")).hexdigest(),
		"row_count": payload["row_count"],
		"sections": payload["sections"],
	}


def collect_fingerprints() -> dict:
	filters = _golden_filters()
	out = {}
	for report_name in GOLDEN_REPORTS:
		try:
			out[report_name] = report_fingerprint(report_name, filters)
		except Exception as exc:  # noqa: BLE001 - harness must report, not crash
			out[report_name] = {"error": f"{type(exc).__name__}: {exc}"}
	return out


def generate_baseline() -> dict:
	"""Write current fingerprints as the baseline for this site."""
	fps = collect_fingerprints()
	path = _baseline_path()
	os.makedirs(os.path.dirname(path), exist_ok=True)
	with open(path, "w", encoding="utf-8") as fh:
		json.dump({"site": frappe.local.site, "fingerprints": fps}, fh, indent=1, ensure_ascii=False)
	return {"baseline": path, "reports": len(fps)}


def compare_baseline() -> dict:
	"""Compare current fingerprints with the stored baseline.

	Returns ``{"ok": bool, "changed": [...], "errors": [...]}``.
	"""
	path = _baseline_path()
	if not os.path.exists(path):
		return {"ok": False, "error": f"No baseline at {path} — run generate_baseline first"}
	with open(path, encoding="utf-8") as fh:
		baseline = json.load(fh).get("fingerprints", {})
	current = collect_fingerprints()
	changed, errors = [], []
	for name, cur in current.items():
		base = baseline.get(name)
		if not base:
			changed.append({"report": name, "reason": "new report not in baseline"})
			continue
		if cur.get("error") or base.get("error"):
			errors.append({"report": name, "baseline": base.get("error"), "current": cur.get("error")})
			continue
		if cur.get("sha256") != base.get("sha256"):
			changed.append(
				{
					"report": name,
					"reason": "fingerprint changed",
					"baseline_rows": base.get("row_count"),
					"current_rows": cur.get("row_count"),
				}
			)
	for name in baseline:
		if name not in current:
			changed.append({"report": name, "reason": "report missing from golden run"})
	return {"ok": not changed and not errors, "changed": changed, "errors": errors}
