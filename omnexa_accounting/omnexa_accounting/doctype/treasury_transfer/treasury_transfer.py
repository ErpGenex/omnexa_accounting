# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, now_datetime, nowdate

STATUS_FLOW = [
	"Draft", "Submitted", "Approval", "Source Disbursement", "In Transit",
	"Destination Receipt", "Reconciliation", "Accounting Posting", "Completed",
]
REJECT_STATES = {"Rejected", "Cancelled", "Reversed"}


class TreasuryTransfer(Document):
	def validate(self):
		self._validate_accounts()
		self._validate_amount()

	def _validate_accounts(self):
		if not self.source_treasury or not self.destination_treasury:
			frappe.throw(_("Source and Destination Treasury Accounts are required."), title=_("Validation"))
		if self.source_treasury == self.destination_treasury:
			frappe.throw(_("Source and Destination must be different treasury accounts."), title=_("Validation"))
		src = frappe.db.get_value("Treasury Account", self.source_treasury, ["company", "status"], as_dict=True)
		dst = frappe.db.get_value("Treasury Account", self.destination_treasury, ["company", "status"], as_dict=True)
		if not src or not dst:
			frappe.throw(_("Treasury Account not found."), title=_("Validation"))
		if src.company != dst.company:
			frappe.throw(
				_("Intercompany transfers require the Intercompany Transaction document."),
				title=_("Validation"),
			)
		for label, acc in (("Source", src), ("Destination", dst)):
			if acc.status == "Closed":
				frappe.throw(_("{0} treasury account is Closed.").format(label), title=_("Validation"))
		self.company = src.company

	def _validate_amount(self):
		if flt(self.amount) <= 0:
			frappe.throw(_("Amount must be greater than zero."), title=_("Validation"))
		ra = flt(self.received_amount or self.amount)
		if flt(self.received_amount) and flt(self.received_amount) > flt(self.amount) + 0.009:
			frappe.throw(_("Received amount cannot exceed transfer amount."), title=_("Validation"))
		self.is_partial_receipt = 1 if flt(self.received_amount) and flt(self.received_amount) < flt(self.amount) - 0.009 else 0

	def _guard_transition(self, target: str):
		if self.status in REJECT_STATES or self.status == "Completed":
			frappe.throw(_("Transfer is {0} and cannot transition.").format(self.status), title=_("Validation"))
		try:
			cur = STATUS_FLOW.index(self.status)
			nxt = STATUS_FLOW.index(target)
		except ValueError:
			frappe.throw(_("Unknown status {0}.").format(self.status), title=_("Validation"))
		if nxt != cur + 1:
			frappe.throw(
				_("Invalid transition {0} → {1}; expected {2}.").format(self.status, target, STATUS_FLOW[cur + 1]),
				title=_("Validation"),
			)

	def _stamp(self, field: str):
		if not self.get(field):
			self.set(field, now_datetime())
		self.set(field + "_by", frappe.session.user)

	def advance(self, target: str):
		"""Move the transfer one step forward in the lifecycle."""
		self._guard_transition(target)
		self.status = target
		stamp_map = {
			"Submitted": "submitted",
			"Source Disbursement": "disbursed",
			"In Transit": "in_transit_at",
			"Destination Receipt": "received",
			"Reconciliation": "reconciled",
			"Accounting Posting": "accounting_posted",
			"Completed": "completed",
		}
		if target == "Reconciliation":
			today = nowdate()
			for ta in (self.source_treasury, self.destination_treasury):
				frappe.db.set_value("Treasury Account", ta, "last_reconciled_on", today)
		if target == "Accounting Posting":
			self.journal_entry = _post_transfer_journal(self)
		key = stamp_map.get(target)
		if key:
			self._stamp(key)
		self.save(ignore_permissions=True)
		return self.status

	def reject(self, reason: str = ""):
		if self.status in {"Completed", "Cancelled"}:
			frappe.throw(_("Cannot reject a {0} transfer.").format(self.status), title=_("Validation"))
		self.status = "Rejected"
		self.rejection_reason = reason or self.rejection_reason
		self.rejected_at = now_datetime()
		self.rejected_by = frappe.session.user
		self.save(ignore_permissions=True)
		return self.status


@frappe.whitelist()
def advance_transfer(name: str, target: str):
	doc = frappe.get_doc("Treasury Transfer", name)
	doc.check_permission("write")
	return doc.advance(target)


@frappe.whitelist()
def reject_transfer(name: str, reason: str = ""):
	doc = frappe.get_doc("Treasury Transfer", name)
	doc.check_permission("write")
	return doc.reject(reason)


def _post_transfer_journal(doc) -> str:
	"""Create and submit the internal-transfer Journal Entry.

	Internal transfers move between two cash/bank GL accounts — never P&L.
	"""
	if doc.journal_entry:
		return doc.journal_entry
	src_gl = frappe.db.get_value("Treasury Account", doc.source_treasury, "linked_gl_account")
	dst_gl = frappe.db.get_value("Treasury Account", doc.destination_treasury, "linked_gl_account")
	je = frappe.get_doc({
		"doctype": "Journal Entry",
		"company": doc.company,
		"branch": doc.branch,
		"posting_date": doc.transfer_date,
		"entry_type": "Other",
		"remarks": _("Treasury transfer {0}: {1} → {2}").format(
			doc.name, doc.source_treasury, doc.destination_treasury
		),
		"accounts": [
			{"account": dst_gl, "debit": flt(doc.amount), "credit": 0,
			 "activity": doc.activity, "project": doc.project},
			{"account": src_gl, "debit": 0, "credit": flt(doc.amount),
			 "activity": doc.activity, "project": doc.project},
		],
	})
	je.insert(ignore_permissions=True)
	je.submit()
	return je.name
