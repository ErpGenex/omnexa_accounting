# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""IFRS 13 — Fair value measurements disclosure (MVP).

Accounts flagged with ``fair_value_level`` (Level 1 / Level 2 /
Level 3) on the Chart of Account are aggregated into the IFRS 13
hierarchy. Unflagged financial assets are listed separately so the
user can complete the classification.
"""

from __future__ import annotations

import frappe
from frappe import _

from omnexa_accounting.utils.ifrs_disclosure import (
	credit_normal_for,
	gl_movements,
	opening_amount,
	period_amount,
	signed_balance,
)

_LEVEL_ORDER = {"Level 1": 1, "Level 2": 2, "Level 3": 3}


def execute(filters=None):
	filters = frappe._dict(filters or {})
	if not filters.get("company"):
		frappe.throw(_("Company filter is required."), title=_("Filters"))
	if not filters.get("from_date") or not filters.get("to_date"):
		frappe.throw(_("From Date and To Date are required."), title=_("Filters"))

	columns = [
		{"label": _("Section"), "fieldname": "section", "fieldtype": "Data", "width": 220
	},
		{"label": _("Fair Value Level"), "fieldname": "level", "fieldtype": "Data", "width": 120
	},
		{"label": _("Account"), "fieldname": "account", "fieldtype": "Link", "options": "Chart of Account", "width": 160
	},
		{"label": _("Account Name"), "fieldname": "account_name", "fieldtype": "Data", "width": 240
	},
		{"label": _("Opening Balance"), "fieldname": "opening_balance", "fieldtype": "Currency", "width": 140
	},
		{"label": _("Movement in Period"), "fieldname": "period_movement", "fieldtype": "Currency", "width": 140
	},
		{"label": _("Closing Balance"), "fieldtype": "Currency", "fieldname": "closing_balance", "width": 140
	},
	]
	data = _build_rows(filters)
	return columns, data


def _build_rows(filters):
	rows = gl_movements(
		filters,
		extra_where="(ga.fair_value_level IS NOT NULL AND ga.fair_value_level != '') "
		"OR (ga.sub_account_type = 'Investments' AND COALESCE(ga.is_group,0) = 0)",
	)

	data = [
		{
			"section": _("IFRS 13 — Fair Value Measurements"),
			"account_name": _("Assets and liabilities measured at fair value"),
			"bold": 1,
			"year_header": 1,
		}
	]

	level_totals: dict[str, list[float]] = {}
	unclassified = []
	for row in rows:
		level = (row.get("fair_value_level") or "").strip() or _("Unclassified — set Fair Value Level")
		cn = credit_normal_for(row.get("account_type"))
		opening = opening_amount(row, credit_normal=cn)
		movement = period_amount(row, credit_normal=cn)
		closing = signed_balance(row, credit_normal=cn)
		if not (opening or movement or closing):
			continue
		key = _LEVEL_ORDER.get(level, 99)
		data.append(
			{
				"section": _("Fair value hierarchy"),
				"level": level,
				"account": row.account,
				"account_name": row.account_name,
				"opening_balance": opening,
				"period_movement": movement,
				"closing_balance": closing,
				"_sort": key,
			}
		)
		t = level_totals.setdefault(level, [0.0, 0.0, 0.0])
		t[0] += opening
		t[1] += movement
		t[2] += closing

	for level in sorted(level_totals, key=lambda l: _LEVEL_ORDER.get(l, 99)):
		o, m, c = level_totals[level]
		data.append(
			{
				"section": _("Fair value hierarchy"),
				"level": level,
				"account_name": _("Total {0}").format(level),
				"opening_balance": o,
				"period_movement": m,
				"closing_balance": c,
				"bold": 1,
				"is_total_row": 1,
			}
		)

	data.append(
		{
			"section": _("Valuation techniques"),
			"account_name": _(
				"Level 1: quoted prices in active markets. "
				"Level 2: observable inputs other than quoted prices. "
				"Level 3: unobservable inputs — disclose valuation techniques, "
				"unobservable inputs and sensitivity per IFRS 13.93."
			),
			"amount": 0,
		}
	)
	return data
