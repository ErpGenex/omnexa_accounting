# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, getdate, nowdate

DISBURSABLE_STATUSES = {"Approved", "Active"}
TERMINAL_STATUSES = {"Disbursed", "Cancelled", "Rejected"}
# amounts above this % of the approved limit need a distinct approver (SoD)
SOD_THRESHOLD_PCT = 10


class FinancingDisbursement(Document):
	def validate(self):
		if not self.requested_by:
			self.requested_by = frappe.session.user
		if not self.disbursement_number:
			self.disbursement_number = self.name
		self._validate_agreement()
		self._validate_amount()
		self._validate_idempotency()
		self._validate_dates()
		self._sync_org_dims()

	def _validate_agreement(self):
		if not self.agreement:
			return
		agr = frappe.db.get_value(
			"Financing Agreement", self.agreement,
			["agreement_status", "company", "branch", "activity", "project",
			 "approved_financing_limit", "committed_amount", "disbursed_amount"],
			as_dict=True,
		)
		if not agr:
			frappe.throw(_("Financing Agreement {0} not found.").format(self.agreement), title=_("Validation"))
		if self.is_new() and agr.agreement_status not in DISBURSABLE_STATUSES:
			frappe.throw(
				_("Agreement is '{0}' — disbursements require Approved or Active status.").format(agr.agreement_status),
				title=_("Validation"),
			)
		# org dims are agreement-scoped — always inherit (session default company
		# must not override the agreement's company/branch/activity/project)
		for f in ("company", "branch", "activity", "project"):
			if agr.get(f):
				self.set(f, agr.get(f))

	def _validate_amount(self):
		if flt(self.amount) <= 0:
			frappe.throw(_("Disbursement amount must be greater than zero."), title=_("Validation"))
		if not self.agreement:
			return
		agr = frappe.db.get_value(
			"Financing Agreement", self.agreement,
			["approved_financing_limit", "committed_amount", "disbursed_amount"],
			as_dict=True,
		)
		cap = flt(agr.committed_amount) or flt(agr.approved_financing_limit)
		already = flt(agr.disbursed_amount)
		# exclude this doc's own contribution on re-save / during disburse()
		if self.name and not self.is_new():
			own = frappe.db.get_value("Financing Disbursement", self.name, "amount") or 0
			db_status = frappe.db.get_value("Financing Disbursement", self.name, "status")
			if self.status == "Disbursed" or db_status == "Disbursed":
				already -= flt(own)
		remaining = cap - already
		if flt(self.amount) > remaining + 0.009:
			frappe.throw(
				_("Disbursement {0} exceeds remaining capacity {1} (limit {2}, already disbursed {3}).").format(
					frappe.format_value(flt(self.amount), "Currency"),
					frappe.format_value(remaining, "Currency"),
					frappe.format_value(cap, "Currency"),
					frappe.format_value(already, "Currency"),
				),
				title=_("Limit Exceeded"),
			)

	def _validate_idempotency(self):
		if not self.idempotency_key:
			return
		existing = frappe.db.get_value(
			"Financing Disbursement", {"idempotency_key": self.idempotency_key, "name": ("!=", self.name or "")},
			"name",
		)
		if existing:
			frappe.throw(
				_("Duplicate disbursement: idempotency key already used by {0}.").format(existing),
				title=_("Duplicate"),
			)

	def _validate_dates(self):
		if self.posting_date and getdate(self.posting_date) > getdate(nowdate()):
			frappe.msgprint(_("Posting date is in the future."), indicator="orange", title=_("Financing"))

	def _sync_org_dims(self):
		if self.company and not self.branch:
			br = frappe.db.get_value("Branch", {"company": self.company}, "name")
			if br:
				self.branch = br

	def on_submit(self):
		pass

	def on_cancel(self):
		if self.status == "Disbursed":
			self._release_agreement_amount()
			self.status = "Cancelled"
			self.db_set("status", "Cancelled")

	# ---- lifecycle ----
	def approve(self):
		if self.status != "Pending Approval":
			frappe.throw(_("Only 'Pending Approval' disbursements can be approved."), title=_("Validation"))
		agr = frappe.db.get_value("Financing Agreement", self.agreement, ["approved_financing_limit"], as_dict=True)
		limit = flt(agr.approved_financing_limit) if agr else 0
		if limit and flt(self.amount) > (SOD_THRESHOLD_PCT / 100.0) * limit:
			if self.requested_by and self.requested_by == frappe.session.user \
					and "System Manager" not in set(frappe.get_roles()):
				frappe.throw(
					_("SoD: disbursements above {0}% of the approved limit require a different approver.").format(SOD_THRESHOLD_PCT),
					title=_("Separation of Duties"),
				)
		self.status = "Approved"
		self.approved_by = frappe.session.user
		self.approved_on = nowdate()
		self.save(ignore_permissions=True)

	def disburse(self, payment_reference=None):
		"""Mark funds as paid out — consumes agreement capacity atomically."""
		if self.status != "Approved":
			frappe.throw(_("Only Approved disbursements can be disbursed."), title=_("Validation"))
		# atomic capacity check+consume on the agreement row
		agr = frappe.db.get_value(
			"Financing Agreement", self.agreement,
			["committed_amount", "approved_financing_limit", "disbursed_amount"],
			as_dict=True, for_update=True,
		)
		cap = flt(agr.committed_amount) or flt(agr.approved_financing_limit)
		if flt(agr.disbursed_amount) + flt(self.amount) > cap + 0.009:
			frappe.throw(_("Disbursement would exceed the agreement limit."), title=_("Limit Exceeded"))
		frappe.db.sql(
			"UPDATE `tabFinancing Agreement` SET disbursed_amount = disbursed_amount + %s, "
			"outstanding_principal = outstanding_principal + %s WHERE name = %s",
			(flt(self.amount), flt(self.amount), self.agreement),
		)
		self.status = "Disbursed"
		self.disbursed_on = nowdate()
		if payment_reference:
			self.payment_reference = payment_reference
		self.save(ignore_permissions=True)
		self._post_journal()

	def _post_journal(self):
		from omnexa_accounting.utils import financing_accounting
		financing_accounting.post_disbursement(self)

	def reject(self, reason=None):
		if self.status not in {"Pending Approval", "Approved"}:
			frappe.throw(_("Cannot reject a disbursement in status {0}.").format(self.status), title=_("Validation"))
		self.status = "Rejected"
		self.rejection_reason = reason or ""
		self.save(ignore_permissions=True)

	def _release_agreement_amount(self):
		frappe.db.sql(
			"UPDATE `tabFinancing Agreement` SET disbursed_amount = GREATEST(disbursed_amount - %s, 0) WHERE name = %s",
			(flt(self.amount), self.agreement),
		)


@frappe.whitelist()
def approve_disbursement(name: str):
	doc = frappe.get_doc("Financing Disbursement", name)
	doc.check_permission("write")
	return doc.approve()


@frappe.whitelist()
def disburse_funds(name: str, payment_reference: str = None):
	doc = frappe.get_doc("Financing Disbursement", name)
	doc.check_permission("write")
	return doc.disburse(payment_reference)


@frappe.whitelist()
def reject_disbursement(name: str, reason: str = None):
	doc = frappe.get_doc("Financing Disbursement", name)
	doc.check_permission("write")
	return doc.reject(reason)
