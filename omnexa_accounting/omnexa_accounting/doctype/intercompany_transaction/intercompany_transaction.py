# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, nowdate

POSTABLE = {"Pending Approval"}
SETTLEABLE = {"Posted", "Partially Settled"}
SOD_THRESHOLD_PCT = 10


class IntercompanyTransaction(Document):
	def validate(self):
		if not self.requested_by:
			self.requested_by = frappe.session.user
		if not self.transaction_number:
			self.transaction_number = self.name
		self._validate_parties()
		self._validate_amount()
		self._validate_idempotency()
		self._sync_org_dims()
		self.total_amount = flt(self.amount) + flt(self.tax_amount or 0)

	def _validate_parties(self):
		if not self.company or not self.counterparty_company:
			return
		if self.company == self.counterparty_company:
			frappe.throw(_("Counterparty company must differ from this company."), title=_("Validation"))
		for co in (self.company, self.counterparty_company):
			if not frappe.db.exists("Company", co):
				frappe.throw(_("Company {0} not found.").format(co), title=_("Validation"))

	def _validate_amount(self):
		if flt(self.amount) <= 0:
			frappe.throw(_("Amount must be greater than zero."), title=_("Validation"))
		if self.is_new() and self.status not in {"Draft", "Pending Approval"}:
			frappe.throw(_("New transactions start as Draft or Pending Approval."), title=_("Validation"))
		# posted docs are immutable on financial/party fields
		if not self.is_new() and self.status in {"Posted", "Partially Settled", "Settled"}:
			old = self.get_doc_before_save()
			if old:
				for f in ("company", "counterparty_company", "amount", "tax_amount",
						  "direction", "transaction_type", "primary_account",
						  "counterparty_account", "due_from_account", "due_to_account"):
					if self.get(f) != old.get(f):
						frappe.throw(
							_("Field {0} is locked after posting — cancel and re-create instead.").format(f),
							title=_("Locked"),
						)

	def _validate_idempotency(self):
		if not self.idempotency_key:
			return
		existing = frappe.db.get_value(
			"Intercompany Transaction",
			{"idempotency_key": self.idempotency_key, "name": ("!=", self.name or "")},
			"name",
		)
		if existing:
			frappe.throw(
				_("Duplicate intercompany transaction: idempotency key already used by {0}.").format(existing),
				title=_("Duplicate"),
			)

	def _sync_org_dims(self):
		if self.company and not self.branch:
			br = frappe.db.get_value("Branch", {"company": self.company}, "name")
			if br:
				self.branch = br

	# ---- lifecycle ----
	def submit_for_approval(self):
		if self.status != "Draft":
			frappe.throw(_("Only Draft transactions can be submitted for approval."), title=_("Validation"))
		self.status = "Pending Approval"
		self.save(ignore_permissions=True)

	def approve(self):
		if self.status != "Pending Approval":
			frappe.throw(_("Only 'Pending Approval' transactions can be approved."), title=_("Validation"))
		self.status = "Draft"
		self.approved_by = frappe.session.user
		self.approved_on = nowdate()
		self.save(ignore_permissions=True)

	def post(self):
		if self.status not in POSTABLE | {"Draft"}:
			frappe.throw(_("Transaction in status {0} cannot be posted.").format(self.status), title=_("Validation"))
		from omnexa_accounting.utils import intercompany
		intercompany.post_transaction(self)
		self.status = "Posted"
		self.save(ignore_permissions=True)

	def settle(self, amount, settlement_date=None, settlement_rate=None, payment_reference=None, notes=None):
		if self.status not in SETTLEABLE:
			frappe.throw(_("Only Posted/Partially Settled transactions can be settled."), title=_("Validation"))
		if self.requested_by and self.requested_by == frappe.session.user \
				and "System Manager" not in set(frappe.get_roles()):
			limit = flt(self.total_amount) or flt(self.amount)
			if limit and flt(amount) > (SOD_THRESHOLD_PCT / 100.0) * limit:
				frappe.throw(
					_("SoD: settlements above {0}% require a different user.").format(SOD_THRESHOLD_PCT),
					title=_("Separation of Duties"),
				)
		from omnexa_accounting.utils import intercompany
		intercompany.settle(
			self, amount,
			settlement_date or nowdate(),
			settlement_rate if settlement_rate is not None else (self.exchange_rate or 1.0),
			payment_reference, notes,
		)

	def cancel(self):
		if self.status in {"Settled", "Partially Settled"}:
			frappe.throw(_("Cannot cancel — open/settled balance exists. Reverse settlements first."), title=_("Validation"))
		if self.status == "Cancelled":
			return
		if self.journal_entry_primary or self.journal_entry_counterparty:
			from omnexa_accounting.utils import intercompany
			intercompany.cancel_postings(self)
		self.status = "Cancelled"
		self.save(ignore_permissions=True)

	def reject(self, reason=None):
		if self.status != "Pending Approval":
			frappe.throw(_("Only 'Pending Approval' transactions can be rejected."), title=_("Validation"))
		self.status = "Rejected"
		self.notes = (self.notes or "") + f"\nRejected: {reason or ''}"
		self.save(ignore_permissions=True)

	def on_trash(self):
		if self.journal_entry_primary or self.journal_entry_counterparty:
			frappe.throw(_("Posted intercompany transactions cannot be deleted — cancel instead."), title=_("Validation"))


@frappe.whitelist()
def submit_for_approval(name: str):
	doc = frappe.get_doc("Intercompany Transaction", name)
	doc.check_permission("write")
	return doc.submit_for_approval()


@frappe.whitelist()
def approve_transaction(name: str):
	doc = frappe.get_doc("Intercompany Transaction", name)
	doc.check_permission("write")
	return doc.approve()


@frappe.whitelist()
def post_transaction(name: str):
	doc = frappe.get_doc("Intercompany Transaction", name)
	doc.check_permission("write")
	return doc.post()


@frappe.whitelist()
def settle_transaction(name: str, amount, settlement_date=None, settlement_rate=None, payment_reference=None, notes=None):
	doc = frappe.get_doc("Intercompany Transaction", name)
	doc.check_permission("write")
	doc.settle(flt(amount), settlement_date, settlement_rate, payment_reference, notes)
	return {"settled_amount": doc.settled_amount, "status": doc.status}


@frappe.whitelist()
def cancel_transaction(name: str):
	doc = frappe.get_doc("Intercompany Transaction", name)
	doc.check_permission("write")
	return doc.cancel()


@frappe.whitelist()
def reject_transaction(name: str, reason: str = None):
	doc = frappe.get_doc("Intercompany Transaction", name)
	doc.check_permission("write")
	return doc.reject(reason)
