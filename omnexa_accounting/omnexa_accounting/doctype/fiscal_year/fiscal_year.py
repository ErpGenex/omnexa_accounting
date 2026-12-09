# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import getdate, now_datetime
from omnexa_accounting.utils.enterprise_codes import ensure_invoice_name


class FiscalYear(Document):

	def autoname(self):
		ensure_invoice_name(self, prefix="FISCA-", digits=5)
	def validate(self):
		if self.year_start_date and self.year_end_date and getdate(self.year_start_date) > getdate(
			self.year_end_date
		):
			frappe.throw(_("Year start must be on or before year end."), title=_("Validation"))

		self._validate_no_overlap()
		self._validate_periods_within_year()
		self._validate_period_freeze_permissions()

	def _validate_no_overlap(self):
		filters = {"company": self.company
	}
		if self.name:
			filters["name"] = ["!=", self.name]
		others = frappe.get_all(
			"Fiscal Year",
			filters=filters,
			fields=["name", "year_start_date", "year_end_date"],
		)
		s0, e0 = getdate(self.year_start_date), getdate(self.year_end_date)
		for row in others:
			s1, e1 = getdate(row.year_start_date), getdate(row.year_end_date)
			if s0 <= e1 and s1 <= e0:
				frappe.throw(
					_("Fiscal Year overlaps with {0}").format(row.name), title=_("Overlap")
				)

	def _validate_periods_within_year(self):
		ys, ye = getdate(self.year_start_date), getdate(self.year_end_date)
		for row in self.periods or []:
			ps, pe = getdate(row.period_start_date), getdate(row.period_end_date)
			if ps < ys or pe > ye:
				frappe.throw(
					_("Period {0} must fall within fiscal year dates.").format(row.period_name or row.idx),
					title=_("Period"),
				)
			if ps > pe:
				frappe.throw(_("Period start must be on or before end."), title=_("Period"))

	def _validate_period_freeze_permissions(self):
		"""Period-close controls + SoD: privileged freeze, dual-control reopen."""
		current_user = frappe.session.user
		if current_user in ("Administrator", "Guest"):
			return

		roles = set(frappe.get_roles(current_user))
		is_privileged = "System Manager" in roles or "Accounts Manager" in roles

		previous = {}
		if not self.is_new():
			for row in frappe.get_all(
				"Fiscal Year Period",
				filters={"parent": self.name, "parenttype": "Fiscal Year"},
				fields=["name", "frozen", "frozen_by"],
			):
				previous[row.name] = {"frozen": int(row.frozen or 0), "frozen_by": row.frozen_by}

		for row in self.periods or []:
			current_frozen = int(row.frozen or 0)
			prev = previous.get(row.name, {"frozen": 0, "frozen_by": None})
			previous_frozen = prev["frozen"]

			if current_frozen and not previous_frozen:
				# Freeze (period close)
				if not is_privileged:
					frappe.throw(
						_("Only Accounts Manager or System Manager can freeze fiscal periods."),
						title=_("Permission"),
					)
				row.frozen_by = current_user
				row.frozen_on = now_datetime()

			elif previous_frozen and not current_frozen:
				# Reopen (period unfreeze) — dual control: freezer cannot reopen alone.
				if not is_privileged:
					frappe.throw(
						_("Only Accounts Manager or System Manager can reopen fiscal periods."),
						title=_("Permission"),
					)
				frozen_by = prev.get("frozen_by")
				if frozen_by and frozen_by == current_user and "System Manager" not in roles:
					frappe.throw(
						_("SoD policy: the user who froze period {0} cannot reopen it; a second approver is required.").format(
							row.period_name or row.name
						),
						title=_("Separation of Duties"),
					)
				row.frozen_by = None
				row.frozen_on = None
