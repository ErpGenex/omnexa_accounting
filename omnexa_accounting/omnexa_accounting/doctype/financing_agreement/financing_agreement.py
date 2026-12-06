# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, getdate, nowdate

STRUCTURE_TYPES = {
	"Repayable Loan", "Loan + Contractual Profit", "Profit-Sharing Investment",
	"P&L Sharing", "External Investor", "Partner", "Internal Company",
	"Branch", "Activity", "Project-to-Project", "Multiple Sources",
	"Milestone-Based", "Revolving Facility", "Bridge", "Configurable",
}

ACTIVE_STATUSES = {"Approved", "Active"}


class FinancingAgreement(Document):
	def validate(self):
		if not self.agreement_number:
			self.agreement_number = self.name
		if not self.requested_by:
			self.requested_by = frappe.session.user
		self._validate_structure()
		self._validate_dates()
		self._validate_amounts()
		self._validate_allocations()
		self._lock_approved_version()

	def _validate_structure(self):
		if self.financing_type not in STRUCTURE_TYPES:
			frappe.throw(_("Unknown financing structure type: {0}").format(self.financing_type), title=_("Validation"))
		if self.financing_type in {"Profit-Sharing Investment", "P&L Sharing", "Partner"} \
				and not flt(self.profit_sharing_percentage):
			frappe.msgprint(
				_("Profit share percentage is recommended for {0}.").format(self.financing_type),
				indicator="orange", title=_("Financing"),
			)

	def _validate_dates(self):
		if self.effective_date and self.maturity_date and getdate(self.maturity_date) < getdate(self.effective_date):
			frappe.throw(_("Maturity Date cannot be before Effective Date."), title=_("Validation"))
		if self.repayment_start_date and self.effective_date and getdate(self.repayment_start_date) < getdate(self.effective_date):
			frappe.throw(_("Repayment Start cannot be before Effective Date."), title=_("Validation"))

	def _validate_amounts(self):
		if flt(self.approved_financing_limit) <= 0:
			frappe.throw(_("Approved Financing Limit must be greater than zero."), title=_("Validation"))
		if flt(self.committed_amount) > flt(self.approved_financing_limit) + 0.009:
			frappe.throw(_("Committed amount cannot exceed approved limit."), title=_("Validation"))
		if flt(self.disbursed_amount) > flt(self.committed_amount or self.approved_financing_limit) + 0.009:
			frappe.throw(_("Disbursed amount cannot exceed committed amount."), title=_("Validation"))

	def _validate_allocations(self):
		if not self.source_allocations:
			return
		total_pct = sum(flt(r.share_percentage) for r in self.source_allocations)
		if self.financing_type == "Multiple Sources" and abs(total_pct - 100) > 0.01:
			frappe.throw(_("Multiple Sources allocations must total 100%."), title=_("Validation"))
		total_committed = sum(flt(r.committed_amount) for r in self.source_allocations)
		if total_committed > flt(self.approved_financing_limit) + 0.009:
			frappe.throw(_("Source allocations exceed the approved limit."), title=_("Validation"))
		for r in self.source_allocations:
			if getattr(r, "activity", None) and self.activity and r.activity != self.activity:
				frappe.throw(
					_("Row {0}: allocation activity must match the agreement activity.").format(r.idx),
					title=_("Validation"),
				)
			if getattr(r, "project", None) and self.project and r.project != self.project:
				frappe.throw(
					_("Row {0}: allocation project must match the agreement project.").format(r.idx),
					title=_("Validation"),
				)

	def _lock_approved_version(self):
		"""Approved/Active agreements are version-locked: financial terms immutable."""
		if self.is_new() or not self.agreement_status in ACTIVE_STATUSES:
			return
		if getattr(self.flags, "version_amendment", False):
			return
		old = frappe.db.get_value(
			"Financing Agreement", self.name,
			["financing_type", "approved_financing_limit", "committed_amount",
			 "profit_sharing_percentage", "effective_date", "maturity_date",
			 "profit_calculation_basis", "version"],
			as_dict=True,
		)
		if not old:
			return
		locked = {
			"financing_type": old.financing_type,
			"approved_financing_limit": flt(old.approved_financing_limit),
			"committed_amount": flt(old.committed_amount),
			"profit_sharing_percentage": flt(old.profit_sharing_percentage),
			"effective_date": str(old.effective_date or ""),
			"maturity_date": str(old.maturity_date or ""),
			"profit_calculation_basis": old.profit_calculation_basis,
			"version": int(old.version or 1),
		}
		current = {
			"financing_type": self.financing_type,
			"approved_financing_limit": flt(self.approved_financing_limit),
			"committed_amount": flt(self.committed_amount),
			"profit_sharing_percentage": flt(self.profit_sharing_percentage),
			"effective_date": str(self.effective_date or ""),
			"maturity_date": str(self.maturity_date or ""),
			"profit_calculation_basis": self.profit_calculation_basis,
			"version": int(self.version or old.version or 1),
		}
		if current != locked:
			frappe.throw(
				_("Agreement is {0} and version-locked. Create an amendment (new version) to change financial terms.").format(
					self.agreement_status
				),
				title=_("Version Lock"),
			)

	def approve(self):
		if self.agreement_status not in {"Draft", "Under Review"}:
			frappe.throw(_("Cannot approve from status {0}.").format(self.agreement_status), title=_("Validation"))
		# SoD: requester cannot approve own agreement
		if self.requested_by and self.requested_by == frappe.session.user \
				and "System Manager" not in set(frappe.get_roles()):
			frappe.throw(
				_("SoD: the requester cannot approve their own financing agreement."),
				title=_("Separation of Duties"),
			)
		self.agreement_status = "Approved"
		self.version = int(self.version or 1)
		self.save(ignore_permissions=True)
		return self.agreement_status

	def activate(self):
		if self.agreement_status != "Approved":
			frappe.throw(_("Only Approved agreements can be activated."), title=_("Validation"))
		self.agreement_status = "Active"
		self.save(ignore_permissions=True)
		return self.agreement_status

	# ---- lifecycle / risk (T5.5) ----
	def suspend(self, reason=None):
		if self.agreement_status != "Active":
			frappe.throw(_("Only Active agreements can be suspended."), title=_("Validation"))
		self.agreement_status = "Suspended"
		self.remarks = ((self.remarks or "") + f"\nSuspended {nowdate()}: {reason or ''}").strip()
		self.save(ignore_permissions=True)
		return self.agreement_status

	def reactivate(self):
		if self.agreement_status != "Suspended":
			frappe.throw(_("Only Suspended agreements can be reactivated."), title=_("Validation"))
		self.agreement_status = "Active"
		self.save(ignore_permissions=True)
		return self.agreement_status

	def declare_default(self, reason=None):
		"""Formal default — creates a Default risk event and locks the agreement."""
		if self.agreement_status not in {"Active", "Suspended"}:
			frappe.throw(_("Default can only be declared on Active/Suspended agreements."), title=_("Validation"))
		self.agreement_status = "Defaulted"
		self.remarks = ((self.remarks or "") + f"\nDefault declared {nowdate()}: {reason or ''}").strip()
		self.save(ignore_permissions=True)
		_create_risk_event(self, "Default", "Critical", reason or _("Agreement defaulted"))
		return self.agreement_status

	def terminate(self, reason=None):
		"""Termination per contract terms — allowed from any non-terminal status."""
		if self.agreement_status in {"Closed", "Terminated", "Defaulted"}:
			frappe.throw(_("Agreement already {0}.").format(self.agreement_status), title=_("Validation"))
		self.agreement_status = "Terminated"
		self.remarks = ((self.remarks or "") + f"\nTerminated {nowdate()}: {reason or ''}").strip()
		self.save(ignore_permissions=True)
		_create_risk_event(self, "Cancellation", "High", reason or _("Agreement terminated"))
		return self.agreement_status

	def close(self):
		"""Close only when fully settled (no outstanding principal, no pending disbursements)."""
		if self.agreement_status in {"Closed", "Terminated"}:
			frappe.throw(_("Agreement already {0}.").format(self.agreement_status), title=_("Validation"))
		outstanding = flt(self.outstanding_principal)
		pending = frappe.db.count(
			"Financing Disbursement",
			{"agreement": self.name, "status": ["in", ["Pending Approval", "Approved"]]},
		)
		if outstanding > 0.009 or pending:
			frappe.throw(
			_("Cannot close: outstanding principal {0}, pending disbursements {1}.").format(outstanding, pending),
				title=_("Validation"),
			)
		self.agreement_status = "Closed"
		self.save(ignore_permissions=True)
		return self.agreement_status


def _create_risk_event(agreement, event_type, severity, description):
	"""Idempotent-ish: skip if an open event of same type already exists."""
	dup = frappe.db.get_value(
		"Financing Risk Event",
		{"agreement": agreement.name, "event_type": event_type,
		 "status": ["in", ["Open", "Under Review"]]},
		"name",
	)
	if dup:
		return dup
	ev = frappe.new_doc("Financing Risk Event")
	ev.update({
		"agreement": agreement.name,
		"event_type": event_type,
		"severity": severity,
		"status": "Open",
		"event_date": nowdate(),
		"amount_at_risk": flt(agreement.outstanding_principal),
		"description": description,
		"company": agreement.company,
		"branch": agreement.branch,
		"activity": agreement.activity,
		"project": agreement.project,
	})
	ev.insert(ignore_permissions=True)
	return ev.name


def scan_overdue_agreements():
	"""Daily scheduler: flag unpaid schedule lines past due as Overdue risk events."""
	today = getdate(nowdate())
	lines = frappe.get_all(
		"Repayment Schedule Line",
		filters={
			"parenttype": "Financing Agreement",
			"parentfield": "repayment_schedule",
			"due_date": ["<", today],
		},
		fields=["name", "parent", "due_date", "principal_amount", "profit_amount", "paid_amount", "status"],
	)
	created = []
	for ln in lines:
		line_total = flt(ln.principal_amount) + flt(ln.profit_amount)
		outstanding = line_total - flt(ln.paid_amount)
		if outstanding <= 0.004:
			continue
		agr_status = frappe.db.get_value("Financing Agreement", ln.parent, "agreement_status")
		if agr_status not in {"Approved", "Active"}:
			continue
		existing = frappe.db.get_value(
			"Financing Risk Event",
			{"agreement": ln.parent, "event_type": "Overdue",
			 "status": ["in", ["Open", "Under Review"]]},
			"name",
		)
		if existing:
			continue
		agr = frappe.db.get_value(
			"Financing Agreement", ln.parent,
			["company", "branch", "activity", "project"], as_dict=True,
		)
		ev = frappe.new_doc("Financing Risk Event")
		ev.update({
			"agreement": ln.parent,
			"event_type": "Overdue",
			"severity": "High" if outstanding > 0 else "Medium",
			"status": "Open",
			"event_date": nowdate(),
			"amount_at_risk": outstanding,
			"description": _("Schedule line {0} overdue since {1} — unpaid {2}").format(
				ln.name, ln.due_date, frappe.format_value(outstanding, "Currency")
			),
			"company": agr.company, "branch": agr.branch,
			"activity": agr.activity, "project": agr.project,
		})
		ev.insert(ignore_permissions=True)
		created.append(ev.name)
	return created


@frappe.whitelist()
def suspend_agreement(name: str, reason: str = None):
	doc = frappe.get_doc("Financing Agreement", name)
	doc.check_permission("write")
	return doc.suspend(reason)


@frappe.whitelist()
def reactivate_agreement(name: str):
	doc = frappe.get_doc("Financing Agreement", name)
	doc.check_permission("write")
	return doc.reactivate()


@frappe.whitelist()
def declare_default(name: str, reason: str = None):
	doc = frappe.get_doc("Financing Agreement", name)
	doc.check_permission("write")
	return doc.declare_default(reason)


@frappe.whitelist()
def terminate_agreement(name: str, reason: str = None):
	doc = frappe.get_doc("Financing Agreement", name)
	doc.check_permission("write")
	return doc.terminate(reason)


@frappe.whitelist()
def close_agreement(name: str):
	doc = frappe.get_doc("Financing Agreement", name)
	doc.check_permission("write")
	return doc.close()


@frappe.whitelist()
def scan_overdue():
	return scan_overdue_agreements()


@frappe.whitelist()
def approve_agreement(name: str):
	doc = frappe.get_doc("Financing Agreement", name)
	doc.check_permission("write")
	return doc.approve()


@frappe.whitelist()
def activate_agreement(name: str):
	doc = frappe.get_doc("Financing Agreement", name)
	doc.check_permission("write")
	return doc.activate()
