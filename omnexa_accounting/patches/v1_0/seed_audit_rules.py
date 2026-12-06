# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Seed default Audit Rule records for the Audit Rules Engine.

Idempotent — existing rule keys are left untouched so admins keep their
threshold/severity customisations.
"""

from __future__ import annotations

import frappe


def execute() -> None:
	from omnexa_accounting.audit.rules_engine import seed_default_rules

	created = seed_default_rules()
	if created:
		frappe.db.commit()
