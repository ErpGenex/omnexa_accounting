# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Chart of Account — group/header nodes of the company COA tree.

Split model (see Docs/coa-split):
  * Chart of Account = tree structure (groups only, posting_type=Header)
  * GL Account        = postable leaf accounts; parent_account -> Chart of Account
"""

import json

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils.nestedset import NestedSet
from frappe.utils import cint

from omnexa_accounting.utils.coa_settings import get_coa_settings


class ChartofAccount(NestedSet):
	nsm_parent_field = "parent_account"
	nsm_oldparent_field = "old_parent"

	def autoname(self):
		"""Prefer the account number as document name (same convention as the
		legacy GL Account groups) so leaf parent links keep resolving. Falls back
		to the default hash when the number is already taken."""
		candidate = (self.account_number or "").strip()
		if candidate and not frappe.db.exists("Chart of Account", candidate):
			self.name = candidate

	def validate(self):
		self._normalize_class_fields()
		self._validate_company_branch()
		self._validate_parent()
		self._validate_account_number_unique()
		self._sync_labels()
		self._sync_segment_values()
		self._validate_frozen_guardrails()
		self._sync_is_group_flag()

	# ------------------------------------------------------------------

	def _normalize_class_fields(self):
		self.account_class = (self.account_class or self.account_type or "").strip()
		if self.account_class == "Income":
			self.account_class = "Revenue"
		if self.account_type == "Income":
			self.account_type = "Revenue"
		if self.account_class and self.account_class not in (
			"Asset", "Liability", "Equity", "Revenue", "Expense"
		):
			frappe.throw(_("Account Class must be Asset, Liability, Equity, Revenue, or Expense."))
		if self.account_class and not self.account_type:
			self.account_type = self.account_class
		if self.account_class and self.account_type and self.account_class != self.account_type:
			self.account_type = self.account_class

	def _validate_company_branch(self):
		if not self.branch:
			return
		branch_company = frappe.db.get_value("Branch", self.branch, "company")
		if branch_company and self.company and branch_company != self.company:
			frappe.throw(
				_("Branch {0} does not belong to Company {1}.").format(self.branch, self.company),
				title=_("Branch"),
			)

	def _validate_parent(self):
		if not self.parent_account:
			return
		parent = frappe.db.get_value(
			"Chart of Account", self.parent_account,
			["account_class", "company"], as_dict=True,
		)
		if not parent:
			frappe.throw(_("Parent Account {0} does not exist.").format(self.parent_account))
		if parent.company != self.company:
			frappe.throw(_("Parent Account belongs to a different company."), title=_("Company"))
		# ACT-{code} activity roots are dimension containers spanning multiple
		# account classes — exempt from class matching.
		if (self.account_name or "").startswith("ACT-"):
			return
		p_class = (parent.account_class or "").strip()
		if p_class and self.account_class and p_class != self.account_class:
			frappe.throw(
				_("Invalid hierarchy: child Account Class {0} must match parent {1}.").format(
					self.account_class, p_class
				),
				title=_("Account Hierarchy"),
			)

	def _validate_account_number_unique(self):
		if not self.account_number:
			return
		filters = {"company": self.company, "account_number": self.account_number}
		if self.name:
			filters["name"] = ["!=", self.name]
		if frappe.get_all("Chart of Account", filters=filters, limit=1):
			frappe.throw(
				_("Account Number {0} already exists for company {1}").format(
					self.account_number, self.company
				),
				title=_("Duplicate"),
			)

	def _sync_labels(self):
		number = (self.account_number or "").strip()
		name = (self.account_name or "").strip()
		self.account_label = name or _("Unnamed Group")
		self.tree_label = f"{name} - {number}" if name and number else (name or number or _("Unnamed Group"))

	def _sync_segment_values(self):
		try:
			from omnexa_accounting.utils.dynamic_segments import get_settings, resolve_doc_segments

			settings = get_settings(self.company)
			self.account_schema_version = settings.get("schema_version") or 0
			values = resolve_doc_segments(self, self.company)
			self.segment_values = json.dumps(values, default=str, ensure_ascii=False) if values else None
		except Exception:
			frappe.log_error(frappe.get_traceback(), "Chart of Account segment_values sync")

	def _validate_frozen_guardrails(self):
		if self.is_new():
			return
		before = self.get_doc_before_save()
		if not before:
			return
		for fieldname in ("account_number", "account_name", "account_class", "parent_account", "company"):
			if (before.get(fieldname) or "") != (self.get(fieldname) or ""):
				frappe.throw(_("Group node structure fields cannot be changed casually."), title=_("Chart of Account"))

	def _sync_is_group_flag(self):
		"""is_group mirrors reality: set when other accounts use this as parent."""
		if self.is_new():
			self.is_group = 0
			return
		has_children = bool(
			frappe.get_all("Chart of Account", filters={"parent_account": self.name}, limit=1)
		)
		self.is_group = 1 if has_children else 0

	def _resync_is_group_flags(self):
		candidates = {self.name, self.parent_account}
		try:
			before = self.get_doc_before_save()
			if before and before.get("parent_account"):
				candidates.add(before.get("parent_account"))
		except Exception:
			pass
		for coa in candidates:
			if not coa:
				continue
			has_children = bool(
				frappe.get_all("Chart of Account", filters={"parent_account": coa}, limit=1)
			)
			frappe.db.set_value(
				"Chart of Account", coa, "is_group", 1 if has_children else 0, update_modified=False
			)

	def on_update(self):
		self._resync_is_group_flags()

	def on_trash(self):
		self._resync_is_group_flags()
