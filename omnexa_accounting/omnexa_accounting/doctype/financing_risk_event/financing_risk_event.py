# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, getdate, nowdate

OPEN_STATUSES = {"Open", "Under Review"}


class FinancingRiskEvent(Document):
	def validate(self):
		if not self.event_number:
			self.event_number = self.name
		self._validate_agreement()
		if self.status in {"Resolved", "Closed"} and not self.resolution:
			frappe.msgprint(
				_("Resolution notes are recommended when closing a risk event."),
				indicator="orange", title=_("Financing Risk"),
			)

	def _validate_agreement(self):
		agr = frappe.db.get_value(
			"Financing Agreement", self.agreement,
			["company", "branch", "activity", "project"], as_dict=True,
		)
		if not agr:
			frappe.throw(_("Financing Agreement {0} not found.").format(self.agreement), title=_("Validation"))
		for f in ("company", "branch", "activity", "project"):
			if not self.get(f) and agr.get(f):
				self.set(f, agr.get(f))
		# one open event per (agreement, type) — prevents duplicate noise
		if self.status in OPEN_STATUSES:
			dup = frappe.db.get_value(
				"Financing Risk Event",
				{"agreement": self.agreement, "event_type": self.event_type,
				 "status": ["in", ["Open", "Under Review"]], "name": ("!=", self.name or "")},
				"name",
			)
			if dup:
				frappe.throw(
					_("An open {0} event already exists for this agreement ({1}).").format(self.event_type, dup),
					title=_("Duplicate Risk Event"),
				)

	def resolve(self, resolution):
		if self.status not in OPEN_STATUSES:
			frappe.throw(_("Event is already {0}.").format(self.status), title=_("Validation"))
		self.status = "Resolved"
		self.resolution = resolution or ""
		self.resolved_on = nowdate()
		self.save(ignore_permissions=True)

	def close(self):
		if self.status == "Closed":
			return
		if self.status not in {"Resolved", "Closed"}:
			frappe.throw(_("Only Resolved events can be closed."), title=_("Validation"))
		self.status = "Closed"
		self.save(ignore_permissions=True)


@frappe.whitelist()
def resolve_risk_event(name: str, resolution: str = None):
	doc = frappe.get_doc("Financing Risk Event", name)
	doc.check_permission("write")
	return doc.resolve(resolution)


@frappe.whitelist()
def close_risk_event(name: str):
	doc = frappe.get_doc("Financing Risk Event", name)
	doc.check_permission("write")
	return doc.close()
