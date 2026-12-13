# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt

from omnexa_accounting.utils.branch import validate_branch_company
from omnexa_accounting.utils.coa_settings import get_coa_settings
from omnexa_accounting.utils.enterprise_codes import ensure_invoice_name
from omnexa_accounting.utils.posting import assert_posting_date_open


class JournalEntry(Document):
	def autoname(self):
		ensure_invoice_name(self, prefix="JV-", date_field="posting_date", digits=5, flag_name="enterprise_document_numbering")

	def validate(self):
		if self.is_new() and self.amended_from and self.meta.has_field("workflow_state"):
			self.workflow_state = None

		if self.docstatus == 0:
			validate_branch_company(self)
			self._validate_accounts()

	def on_submit(self):
		self._validate_balanced()
		self._validate_accounts()
		assert_posting_date_open(self.company, self.posting_date, is_opening=bool(self.is_opening))

	def _validate_balanced(self):
		total_debit = sum(flt(r.debit) for r in self.accounts or [])
		total_credit = sum(flt(r.credit) for r in self.accounts or [])
		if flt(total_debit - total_credit, 2) != 0:
			frappe.throw(_("Total Debit must equal Total Credit."), title=_("Unbalanced"))

	def _validate_accounts(self):
		settings = get_coa_settings(self.company)
		company_currency = (
			frappe.db.get_value("Company", self.company, "default_currency")
			or frappe.db.get_value("Company", self.company, "currency")
			or ""
		).strip()
		project_cache = {}
		system_activity_cache = {}
		for row in self.accounts or []:
			if not row.account:
				continue
			acc = frappe.db.get_value(
				"Chart of Account",
				row.account,
				["is_group", "company", "branch", "activity", "allow_direct_posting", "requires_cost_center", "requires_project", "is_frozen"],
				as_dict=True,
			)
			if not acc:
				frappe.throw(_("Row {0}: Invalid GL Account.").format(row.idx), title=_("Invalid Account"))
			if acc.is_group:
				frappe.throw(
					_("Row {0}: GL Account must be a leaf account.").format(row.idx),
					title=_("Invalid Account"),
				)
			if acc.company != self.company:
				frappe.throw(
					_("Row {0}: Account belongs to a different company.").format(row.idx),
					title=_("Company"),
				)
			acc_branch = (acc.branch or "").strip()
			je_branch = (self.branch or "").strip()
			if acc_branch and je_branch and acc_branch != je_branch:
				frappe.throw(
					_("Row {0}: Account {1} belongs to branch {2}, not {3}.").format(
						row.idx, row.account, acc_branch, je_branch
					),
					title=_("Branch"),
				)
			acc_activity = (acc.activity or "").strip()
			# System/static activities (e.g. "general") can never be assigned to
			# transactional documents, so they cannot constrain row activity.
			if acc_activity:
				if acc_activity not in system_activity_cache:
					system_activity_cache[acc_activity] = bool(
						frappe.db.get_value("Activity", acc_activity, "is_system")
					)
				if system_activity_cache[acc_activity]:
					acc_activity = ""
			row_activity = (row.activity or "").strip()
			if acc_activity and row_activity and acc_activity != row_activity:
				frappe.throw(
					_("Row {0}: Account {1} belongs to activity {2}, not {3}.").format(
						row.idx, row.account, acc_activity, row_activity
					),
					title=_("Activity"),
				)
			project = (row.project or "").strip()
			if project:
				pinfo = project_cache.get(project)
				if pinfo is None:
					pinfo = frappe.db.get_value(
						"Project", project, ["company", "activity", "status"], as_dict=True
					) or {}
					project_cache[project] = pinfo
				if not pinfo:
					frappe.throw(
						_("Row {0}: Project {1} does not exist.").format(row.idx, project),
						title=_("Project"),
					)
				if pinfo.company and pinfo.company != self.company:
					frappe.throw(
						_("Row {0}: Project {1} belongs to a different company.").format(row.idx, project),
						title=_("Company"),
					)
				p_activity = (pinfo.activity or "").strip()
				if p_activity and row_activity and p_activity != row_activity:
					frappe.throw(
						_("Row {0}: Project {1} belongs to activity {2}, not {3}.").format(
							row.idx, project, p_activity, row_activity
						),
						title=_("Activity"),
					)
				if (pinfo.status or "") in ("Completed", "Cancelled"):
					frappe.throw(
						_("Row {0}: Project {1} is {2} and cannot accept postings.").format(
							row.idx, project, pinfo.status
						),
						title=_("Project"),
					)
			if not int(acc.allow_direct_posting or 0):
				frappe.throw(
					_("Row {0}: Direct posting is not allowed for account {1}.").format(row.idx, row.account),
					title=_("Posting Control"),
				)
			if int(acc.requires_cost_center or 0) and not (row.cost_center or "").strip():
				frappe.throw(
					_("Row {0}: Cost Center is required for account {1}.").format(row.idx, row.account),
					title=_("Posting Control"),
				)
			if int(acc.requires_project or 0) and not (row.project or "").strip():
				frappe.throw(
					_("Row {0}: Project is required for account {1}.").format(row.idx, row.account),
					title=_("Posting Control"),
				)
			if row.cost_center:
				cc_company = frappe.db.get_value("Cost Center", row.cost_center, "company")
				if cc_company and cc_company != self.company:
					frappe.throw(
						_("Row {0}: Cost Center {1} belongs to a different company.").format(row.idx, row.cost_center),
						title=_("Company"),
					)
			if (row.party or "").strip() and not (row.party_type or "").strip():
				frappe.throw(
					_("Row {0}: Party Type is required when Party is set.").format(row.idx),
					title=_("Validation"),
				)
			if int(acc.is_frozen or 0):
				frappe.throw(
					_("Row {0}: Account {1} is frozen and cannot accept new postings.").format(row.idx, row.account),
					title=_("Posting Control"),
				)
			if int(settings.enforce_account_currency_match or 0):
				acc_currency = (frappe.db.get_value("Chart of Account", row.account, "account_currency") or "").strip()
				if acc_currency and company_currency and acc_currency != company_currency:
					frappe.throw(
						_(
							"Row {0}: Account {1} currency {2} mismatches company currency {3}."
						).format(row.idx, row.account, acc_currency, company_currency),
						title=_("Currency Mismatch"),
					)
