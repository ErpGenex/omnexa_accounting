# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, getdate, nowdate

DISBURSABLE_STATUSES = {"Approved", "Active"}
SOD_THRESHOLD_PCT = 10


class FinancingRepayment(Document):
	def validate(self):
		if not self.repayment_number:
			self.repayment_number = self.name
		if not self.requested_by:
			self.requested_by = frappe.session.user
		self._validate_agreement()
		self._validate_amounts()
		self._validate_split()
		self._validate_idempotency()

	def _validate_agreement(self):
		agr = frappe.db.get_value(
			"Financing Agreement", self.agreement,
			["agreement_status", "company", "branch", "activity", "project",
			 "approved_financing_limit", "outstanding_principal"],
			as_dict=True,
		)
		if not agr:
			frappe.throw(_("Financing Agreement {0} not found.").format(self.agreement), title=_("Validation"))
		if self.is_new() and agr.agreement_status not in DISBURSABLE_STATUSES:
			frappe.throw(
				_("Agreement is '{0}' — repayments require Approved or Active status.").format(agr.agreement_status),
				title=_("Validation"),
			)
		# org dims are agreement-scoped — agreement value wins over session defaults
		for f in ("company", "branch", "activity", "project"):
			if agr.get(f):
				self.set(f, agr.get(f))

	def _validate_amounts(self):
		if flt(self.total_amount) <= 0:
			frappe.throw(_("Repayment amount must be greater than zero."), title=_("Validation"))
		outstanding = flt(frappe.db.get_value("Financing Agreement", self.agreement, "outstanding_principal"))
		# settle() decrements outstanding atomically before save — skip the
		# pre-save re-check there (the FOR UPDATE guard above is authoritative)
		settling = getattr(self.flags, "settlement_in_progress", False)
		if not settling and flt(self.principal_amount) > outstanding + 0.009:
			frappe.throw(
				_("Principal {0} exceeds outstanding principal {1}.").format(
					frappe.format_value(flt(self.principal_amount), "Currency"),
					frappe.format_value(outstanding, "Currency"),
				),
				title=_("Validation"),
			)

	def _validate_split(self):
		# if user provides only total, auto-split FIFO is done at settle(); here just sanity
		if flt(self.principal_amount) < 0 or flt(self.profit_amount) < 0:
			frappe.throw(_("Principal and profit amounts cannot be negative."), title=_("Validation"))
		if flt(self.principal_amount) + flt(self.profit_amount) > flt(self.total_amount) + 0.009:
			frappe.throw(_("Principal + profit cannot exceed total amount."), title=_("Validation"))

	def _validate_idempotency(self):
		if not self.idempotency_key:
			return
		existing = frappe.db.get_value(
			"Financing Repayment", {"idempotency_key": self.idempotency_key, "name": ("!=", self.name or "")},
			"name",
		)
		if existing:
			frappe.throw(
				_("Duplicate repayment: idempotency key already used by {0}.").format(existing),
				title=_("Duplicate"),
			)

	# ---- lifecycle ----
	def approve(self):
		if self.status != "Pending Approval":
			frappe.throw(_("Only 'Pending Approval' repayments can be approved."), title=_("Validation"))
		limit = flt(frappe.db.get_value("Financing Agreement", self.agreement, "approved_financing_limit"))
		if limit and flt(self.total_amount) > (SOD_THRESHOLD_PCT / 100.0) * limit:
			if self.requested_by and self.requested_by == frappe.session.user \
					and "System Manager" not in set(frappe.get_roles()):
				frappe.throw(
					_("SoD: repayments above {0}% of the approved limit require a different approver.").format(SOD_THRESHOLD_PCT),
					title=_("Separation of Duties"),
				)
		self.status = "Approved"
		self.approved_by = frappe.session.user
		self.approved_on = nowdate()
		self.save(ignore_permissions=True)

	def settle(self, payment_reference=None):
		"""Settle the repayment: split principal/profit FIFO across the schedule,
		decrement outstanding principal, mark schedule lines — atomically."""
		if self.status != "Approved":
			frappe.throw(_("Only Approved repayments can be settled."), title=_("Validation"))

		principal = flt(self.principal_amount)
		profit = flt(self.profit_amount)
		total = flt(self.total_amount)
		if not (principal or profit):
			# auto-split: principal first up to outstanding, remainder is profit/interest
			outstanding = flt(frappe.db.get_value("Financing Agreement", self.agreement, "outstanding_principal"))
			principal = min(total, outstanding)
			profit = total - principal
			self.principal_amount = principal
			self.profit_amount = profit

		# atomic outstanding check+consume
		agr = frappe.db.get_value(
			"Financing Agreement", self.agreement,
			["outstanding_principal"], as_dict=True, for_update=True,
		)
		if flt(agr.outstanding_principal) + 0.009 < principal:
			frappe.throw(_("Principal exceeds outstanding balance."), title=_("Validation"))
		frappe.db.sql(
			"UPDATE `tabFinancing Agreement` SET outstanding_principal = GREATEST(outstanding_principal - %s, 0) WHERE name = %s",
			(principal, self.agreement),
		)

		self._allocate_schedule(total)
		self.status = "Settled"
		self.settled_on = nowdate()
		if payment_reference:
			self.payment_reference = payment_reference
		self.flags.settlement_in_progress = True
		self.save(ignore_permissions=True)
		self._post_journal()

	def _post_journal(self):
		from omnexa_accounting.utils import financing_accounting
		financing_accounting.post_repayment(self)

	def _allocate_schedule(self, amount):
		"""FIFO-allocate the settled amount across Repayment Schedule Lines."""
		remaining = flt(amount)
		lines = frappe.get_all(
			"Repayment Schedule Line",
			filters={"parent": self.agreement, "parenttype": "Financing Agreement", "parentfield": "repayment_schedule"},
			fields=["name", "due_date", "principal_amount", "profit_amount", "paid_amount"],
			order_by="due_date asc, idx asc",
		)
		allocations = []
		for ln in lines:
			if remaining <= 0.004:
				break
			line_total = flt(ln.principal_amount) + flt(ln.profit_amount)
			line_paid = flt(ln.paid_amount)
			line_due = max(line_total - line_paid, 0)
			if line_due <= 0:
				continue
			applied = min(remaining, line_due)
			new_paid = line_paid + applied
			new_status = "Paid" if new_paid >= line_total - 0.004 else ("Partially Paid" if new_paid > 0 else ln.get("status") or "Pending")
			frappe.db.sql(
				"UPDATE `tabRepayment Schedule Line` SET paid_amount = %s, status = %s, paid_date = %s WHERE name = %s",
				(new_paid, new_status, nowdate() if new_status == "Paid" else None, ln.name),
			)
			allocations.append({
				"due_date": ln.due_date,
				"line_total": line_total,
				"applied_amount": applied,
				"line_status_after": new_status,
			})
			remaining -= applied
		self.allocations = []
		for a in allocations:
			self.append("allocations", a)
		if remaining > 0.004:
			frappe.msgprint(
				_("{0} of the repayment exceeds scheduled lines — recorded as unscheduled settlement.").format(
					frappe.format_value(remaining, "Currency")
				),
				indicator="orange", title=_("Financing"),
			)

	def reject(self, reason=None):
		if self.status not in {"Pending Approval", "Approved"}:
			frappe.throw(_("Cannot reject a repayment in status {0}.").format(self.status), title=_("Validation"))
		self.status = "Rejected"
		self.rejection_reason = reason or ""
		self.save(ignore_permissions=True)


@frappe.whitelist()
def approve_repayment(name: str):
	doc = frappe.get_doc("Financing Repayment", name)
	doc.check_permission("write")
	return doc.approve()


@frappe.whitelist()
def settle_repayment(name: str, payment_reference: str = None):
	doc = frappe.get_doc("Financing Repayment", name)
	doc.check_permission("write")
	return doc.settle(payment_reference)


@frappe.whitelist()
def reject_repayment(name: str, reason: str = None):
	doc = frappe.get_doc("Financing Repayment", name)
	doc.check_permission("write")
	return doc.reject(reason)
