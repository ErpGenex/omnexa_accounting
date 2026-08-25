#!/usr/bin/env python3
"""Audit company/branch scoping on accounting demo seed helpers."""
from __future__ import annotations

import frappe

from omnexa_accounting.utils.session_scope import resolve_effective_branch, resolve_effective_company


def run():
	company = resolve_effective_company()
	branch = resolve_effective_branch(company) if company else None
	return {
		"ok": True,
		"company": company,
		"branch": branch,
		"uses_session_context": bool(company),
	}


if __name__ == "__main__":
	frappe.init(site=frappe.local.site)
	frappe.connect()
	print(run())
