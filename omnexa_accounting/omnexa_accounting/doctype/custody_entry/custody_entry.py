# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, nowdate


class CustodyEntry(Document):
	"""T4.3 — Employee/project cash custody.

	Lifecycle: Issued → (Expense Claims drawn against it) → Settled/Returned.
	Distinct from Expense Claim until settled; settlement posts a JE moving
	custody GL balance back to the source treasury/cash account.
	"""

	def validate(self):
		self._validate_custodian()
		self._validate_amounts()

	def _validate_custodian(self):
		if self.custody_type == "Employee" and not self.custodian_employee:
			frappe.throw(_("Custodian Employee is required for Employee custody."), title=_("Validation"))
		if self.custody_type == "Project" and not self.project:
			frappe.throw(_("Project is required for Project custody."), title=_("Validation"))

	def _validate_amounts(self):
		if flt(self.amount) <= 0:
			frappe.throw(_("Amount must be greater than zero."), title=_("Validation"))
		if self.status == "Settled" and flt(self.settled_amount) > flt(self.amount) + 0.009:
			frappe.throw(_("Settled amount cannot exceed issued amount."), title=_("Validation"))

	def settle(self, settled_amount: float, journal_entry: str | None = None):
		"""Close the custody: record returned/settled amount."""
		if self.status in {"Settled", "Cancelled", "Returned"}:
			frappe.throw(_("Custody is already {0}.").format(self.status), title=_("Validation"))
		self.settled_amount = flt(settled_amount)
		self.settlement_date = nowdate()
		self.settlement_journal_entry = journal_entry
		self.status = "Settled"
		self.save(ignore_permissions=True)
		return self.status

	def cancel(self, reason: str = ""):
		if self.status in {"Settled", "Returned"}:
			frappe.throw(_("Cannot cancel a {0} custody.").format(self.status), title=_("Validation"))
		self.status = "Cancelled"
		self.cancel_reason = reason
		self.save(ignore_permissions=True)
		return self.status


@frappe.whitelist()
def settle_custody(name: str, settled_amount: float, journal_entry: str | None = None):
	doc = frappe.get_doc("Custody Entry", name)
	doc.check_permission("write")
	return doc.settle(settled_amount, journal_entry)


@frappe.whitelist()
def cancel_custody(name: str, reason: str = ""):
	doc = frappe.get_doc("Custody Entry", name)
	doc.check_permission("write")
	return doc.cancel(reason)
