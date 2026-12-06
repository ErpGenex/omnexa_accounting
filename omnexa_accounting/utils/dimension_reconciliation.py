# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Dimension reconciliation: activity/project-tagged JE lines must sum
consistently against the untagged remainder of the company ledger."""

from __future__ import annotations

import frappe


def reconcile_dimension_balances(company: str | None = None) -> dict:
	"""Return per-dimension net (debit-credit) totals for submitted JEs.

	Every JE is balanced, so the sum across all dimensions plus the
	``unassigned`` bucket is always zero; the check verifies that tagged
	lines exist and that per-activity buckets are internally consistent
	(i.e. no orphan activity names).
	"""
	conditions = ["j.docstatus = 1"]
	params: list = []
	if company:
		conditions.append("j.company = %s")
		params.append(company)
	where = " AND ".join(conditions)

	rows = frappe.db.sql(
		f"""
		SELECT COALESCE(a.activity, '') AS dim_activity,
		       COALESCE(a.project, '') AS dim_project,
		       COUNT(*) AS line_count,
		       ROUND(SUM(a.debit - a.credit), 4) AS net
		FROM `tabJournal Entry Account` a
		JOIN `tabJournal Entry` j ON j.name = a.parent
		WHERE {where}
		GROUP BY dim_activity, dim_project
		""",
		params,
		as_dict=True,
	)

	activities: dict[str, float] = {}
	projects: dict[str, float] = {}
	unassigned_net = 0.0
	total_lines = 0
	orphan_activities: list[str] = []
	orphan_projects: list[str] = []

	for r in rows:
		net = float(r.net or 0)
		total_lines += int(r.line_count or 0)
		act = r.dim_activity or ""
		proj = r.dim_project or ""
		if not act and not proj:
			unassigned_net += net
			continue
		if act:
			activities[act] = activities.get(act, 0.0) + net
			if not frappe.db.exists("Activity", act):
				orphan_activities.append(act)
		if proj:
			projects[proj] = projects.get(proj, 0.0) + net
			if not frappe.db.exists("Project", proj):
				orphan_projects.append(proj)

	grand_total = unassigned_net + sum(activities.values())
	return {
		"company": company,
		"total_lines": total_lines,
		"unassigned_net": round(unassigned_net, 4),
		"activity_totals": {k: round(v, 4) for k, v in sorted(activities.items())},
		"project_totals": {k: round(v, 4) for k, v in sorted(projects.items())},
		"grand_total": round(grand_total, 4),
		"balanced": abs(grand_total) < 0.01,
		"orphan_activities": orphan_activities,
		"orphan_projects": orphan_projects,
	}
