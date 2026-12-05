# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, nowdate

DISBURSABLE_STATUSES = {"Approved", "Active"}
SOD_THRESHOLD_PCT = 10


class FinancingProfitDistribution(Document):
	def validate(self):
		if not self.distribution_number:
			self.distribution_number = self.name
		if not self.requested_by:
			self.requested_by = frappe.session.user
		self._validate_agreement()
		self._validate_amount()

	def _validate_agreement(self):
		agr = frappe.db.get_value(
			"Financing Agreement", self.agreement,
			["agreement_status", "company", "branch", "activity", "project",
			 "approved_financing_limit"],
			as_dict=True,
		)
		if not agr:
			frappe.throw(_("Financing Agreement {0} not found.").format(self.agreement), title=_("Validation"))
		if self.is_new() and agr.agreement_status not in DISBURSABLE_STATUSES:
			frappe.throw(
				_("Agreement is '{0}' — profit distribution requires Approved or Active status.").format(agr.agreement_status),
				title=_("Validation"),
			)
		# org dims are agreement-scoped — agreement value wins over session defaults
		for f in ("company", "branch", "activity", "project"):
			if agr.get(f):
				self.set(f, agr.get(f))

	def _validate_amount(self):
		if flt(self.net_profit) <= 0:
			frappe.throw(_("Net profit must be greater than zero."), title=_("Validation"))

	# ---- lifecycle ----
	def calculate(self):
		"""Distribute net_profit pro-rata across financiers from the agreement's
		profit distribution schedule (fallback: agreement profit_sharing_percentage)."""
		if self.status not in {"Draft", "Pending Approval"}:
			frappe.throw(_("Cannot recalculate in status {0}.").format(self.status), title=_("Validation"))
		agr = frappe.get_doc("Financing Agreement", self.agreement)
		basis = flt(self.net_profit)
		self.lines = []
		total_pct = 0.0
		if agr.profit_distribution_schedule:
			for ln in agr.profit_distribution_schedule:
				pct = flt(ln.share_percentage)
				total_pct += pct
				self.append("lines", {
					"source_line": ln.name,
					"financier": ln.financier,
					"share_percentage": pct,
					"calculated_amount": basis * pct / 100.0 if pct else 0,
				})
		else:
			pct = flt(agr.profit_sharing_percentage)
			if pct:
				self.append("lines", {
					"financier": agr.legal_borrower_or_investee or agr.company,
					"share_percentage": pct,
					"calculated_amount": basis * pct / 100.0,
				})
		# normalize if shares don't total 100
		if total_pct and abs(total_pct - 100) > 0.01:
			for ln in self.lines:
				ln.calculated_amount = basis * flt(ln.share_percentage) / total_pct
		self.total_calculated = sum(flt(l.calculated_amount) for l in self.lines)
		self.save(ignore_permissions=True)
		return self.total_calculated

	def approve(self):
		if self.status != "Pending Approval":
			frappe.throw(_("Only 'Pending Approval' distributions can be approved."), title=_("Validation"))
		if not self.lines:
			frappe.throw(_("No distribution lines — run Calculate first."), title=_("Validation"))
		limit = flt(frappe.db.get_value("Financing Agreement", self.agreement, "approved_financing_limit"))
		if limit and flt(self.total_calculated) > (SOD_THRESHOLD_PCT / 100.0) * limit:
			if self.requested_by and self.requested_by == frappe.session.user \
					and "System Manager" not in set(frappe.get_roles()):
				frappe.throw(
					_("SoD: distributions above {0}% of the approved limit require a different approver.").format(SOD_THRESHOLD_PCT),
					title=_("Separation of Duties"),
				)
		for ln in self.lines:
			ln.approved_amount = flt(ln.calculated_amount)
			ln.status = "Approved"
		self.total_approved = sum(flt(l.approved_amount) for l in self.lines)
		self.status = "Approved"
		self.approved_by = frappe.session.user
		self.approved_on = nowdate()
		self.save(ignore_permissions=True)
		from omnexa_accounting.utils import financing_accounting
		financing_accounting.post_profit_accrual(self)

	def mark_paid(self, payment_reference=None):
		"""Record payment of approved amounts; syncs paid totals back to the
		agreement's profit distribution schedule."""
		if self.status != "Approved":
			frappe.throw(_("Only Approved distributions can be marked paid."), title=_("Validation"))
		for ln in self.lines:
			ln.paid_amount = flt(ln.approved_amount)
			ln.status = "Paid"
		self.total_paid = sum(flt(l.paid_amount) for l in self.lines)
		self.status = "Paid"
		self.paid_on = nowdate()
		if payment_reference:
			self.payment_reference = payment_reference
		self.save(ignore_permissions=True)
		self._sync_agreement_lines()
		from omnexa_accounting.utils import financing_accounting
		financing_accounting.post_profit_settlement(self)

	def _sync_agreement_lines(self):
		"""Push paid amounts back onto the agreement's profit_distribution_schedule."""
		agr = frappe.get_doc("Financing Agreement", self.agreement)
		changed = False
		for aln in agr.profit_distribution_schedule:
			for ln in self.lines:
				if ln.source_line and aln.name == ln.source_line:
					new_paid = flt(aln.paid_amount) + flt(ln.paid_amount)
					if abs(new_paid - flt(aln.paid_amount)) > 0.004:
						aln.paid_amount = new_paid
						aln.status = "Paid" if new_paid >= flt(aln.approved_amount or aln.calculated_amount) - 0.004 else "Approved"
						changed = True
		if changed:
			agr.flags.version_amendment = True
			agr.save(ignore_permissions=True)

	def reject(self, reason=None):
		if self.status not in {"Pending Approval", "Approved"}:
			frappe.throw(_("Cannot reject a distribution in status {0}.").format(self.status), title=_("Validation"))
		self.status = "Rejected"
		self.rejection_reason = reason or ""
		self.save(ignore_permissions=True)


@frappe.whitelist()
def calculate_distribution(name: str):
	doc = frappe.get_doc("Financing Profit Distribution", name)
	doc.check_permission("write")
	return doc.calculate()


@frappe.whitelist()
def approve_distribution(name: str):
	doc = frappe.get_doc("Financing Profit Distribution", name)
	doc.check_permission("write")
	return doc.approve()


@frappe.whitelist()
def mark_distribution_paid(name: str, payment_reference: str = None):
	doc = frappe.get_doc("Financing Profit Distribution", name)
	doc.check_permission("write")
	return doc.mark_paid(payment_reference)


@frappe.whitelist()
def reject_distribution(name: str, reason: str = None):
	doc = frappe.get_doc("Financing Profit Distribution", name)
	doc.check_permission("write")
	return doc.reject(reason)
