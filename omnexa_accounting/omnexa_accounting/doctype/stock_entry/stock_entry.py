import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt

from omnexa_accounting.utils.branch import validate_branch_company
from omnexa_accounting.utils.enterprise_codes import ensure_invoice_name
from omnexa_accounting.utils.inventory_accounting import (
	cancel_stock_entry_posting,
	post_stock_entry_gl,
	validate_stock_entry_accounting_ready,
)
from omnexa_accounting.utils.stock_ledger import (
	cancel_stock_entry_ledger,
	post_stock_entry_ledger,
)
from omnexa_accounting.utils.warehouse_stock_metrics import recompute_warehouse_snapshot_for_stock_entry


class StockEntry(Document):
	def autoname(self):
		ensure_invoice_name(self, prefix="STE-", date_field="posting_date", digits=5)

	def validate(self):
		if getattr(self, "cost_center", None):
			cc_company = frappe.db.get_value("Cost Center", self.cost_center, "company")
			if cc_company and cc_company != self.company:
				frappe.throw(_("Cost Center belongs to a different company."), title=_("Company"))

		if self.is_new() and self.amended_from and self.meta.has_field("workflow_state"):
			self.workflow_state = None

		validate_branch_company(self)
		self._validate_warehouses_company()
		self._validate_project_activity()
		self._validate_custodian()
		self._validate_rows()
		self._set_totals()

	def on_submit(self):
		self._validate_qc()
		validate_stock_entry_accounting_ready(self)
		self._apply_qty_effect(multiplier=1)
		post_stock_entry_ledger(self)
		post_stock_entry_gl(self)
		recompute_warehouse_snapshot_for_stock_entry(self)
		try:
			from omnexa_accounting.utils.serial_warranty import process_stock_entry_serials
			process_stock_entry_serials(self)
		except Exception:
			frappe.log_error(frappe.get_traceback(), "Serial Warranty: stock entry submit")

	def on_cancel(self):
		cancel_stock_entry_posting(self)
		cancel_stock_entry_ledger(self)
		self._apply_qty_effect(multiplier=-1)
		recompute_warehouse_snapshot_for_stock_entry(self)
		try:
			from omnexa_accounting.utils.serial_warranty import process_stock_entry_serials
			process_stock_entry_serials(self, cancel=True)
		except Exception:
			frappe.log_error(frappe.get_traceback(), "Serial Warranty: stock entry cancel")

	def _validate_warehouses_company(self):
		for wh in [self.from_warehouse, self.to_warehouse]:
			if not wh:
				continue
			wh_company = frappe.db.get_value("Warehouse", wh, "company")
			if wh_company and wh_company != self.company:
				frappe.throw(_("Warehouse belongs to a different company."), title=_("Company"))
			wh_activity = frappe.db.get_value("Warehouse", wh, "activity")
			# System/static activities (e.g. "general") can never be assigned to
			# transactional documents, so they cannot constrain the doc activity —
			# treat such warehouses as activity-agnostic.
			if wh_activity and frappe.db.get_value("Activity", wh_activity, "is_system"):
				wh_activity = None
			if (
				wh_activity
				and getattr(self, "activity", None)
				and wh_activity != self.activity
			):
				frappe.throw(
					_("Warehouse {0} belongs to activity {1}, not {2}.").format(wh, wh_activity, self.activity),
					title=_("Activity"),
				)
			wh_project = frappe.db.get_value("Warehouse", wh, "project")
			if (
				wh_project
				and getattr(self, "project", None)
				and wh_project != self.project
			):
				frappe.throw(
					_("Warehouse {0} belongs to project {1}, not {2}.").format(wh, wh_project, self.project),
					title=_("Project"),
				)

	def _validate_project_activity(self):
		"""T6.3 — org dimensions: project/activity must belong to this company."""
		if getattr(self, "project", None):
			proj_company = frappe.db.get_value("Project", self.project, "company")
			if proj_company and proj_company != self.company:
				frappe.throw(_("Project belongs to a different company."), title=_("Project"))
			proj_activity = frappe.db.get_value("Project", self.project, "activity")
			if proj_activity and getattr(self, "activity", None) and self.activity != proj_activity:
				frappe.msgprint(
					_("Activity {0} differs from Project activity {1}.").format(self.activity, proj_activity),
					indicator="orange",
					title=_("Activity"),
				)
		if getattr(self, "activity", None):
			act_status = frappe.db.get_value("Activity", self.activity, "status")
			if act_status == "Inactive":
				frappe.throw(_("Activity is inactive."), title=_("Activity"))

	def _validate_custodian(self):
		"""T6.3 — responsibility tracking: custodian pair integrity + issue warning."""
		ctype = getattr(self, "custodian_type", None)
		cust = getattr(self, "custodian", None)
		if bool(ctype) != bool(cust):
			frappe.throw(_("Custodian Type and Custodian must be set together."), title=_("Custodian"))
		if ctype and cust and not frappe.db.exists(ctype, cust):
			frappe.throw(_("Custodian {0} not found in {1}.").format(cust, ctype), title=_("Custodian"))
		if self.purpose == "Material Issue" and not cust:
			frappe.msgprint(
				_("Material Issue without a custodian — responsibility for issued stock is untracked."),
				indicator="orange",
				title=_("Custodian"),
			)

	def _validate_rows(self):
		if not self.items:
			frappe.throw(_("At least one stock line is required."), title=_("Stock Entry"))
		for row in self.items:
			if not row.item:
				frappe.throw(_("Row {0}: Item is required.").format(row.idx), title=_("Items"))
			if flt(row.qty) <= 0:
				frappe.throw(_("Row {0}: Qty must be greater than zero.").format(row.idx), title=_("Items"))
			item_meta = frappe.db.get_value(
				"Item", row.item, ["item_code", "company", "stock_uom", "has_batch_no", "has_serial_no"], as_dict=True
			)
			if not row.item_code:
				row.item_code = item_meta.item_code if item_meta else None
			# Items are shared masters — no company-equality check.
			if not row.uom:
				row.uom = item_meta.stock_uom if item_meta else None
			self._validate_batch_serial(row, item_meta)

			source_wh = row.s_warehouse or self.from_warehouse
			target_wh = row.t_warehouse or self.to_warehouse
			if self.purpose == "Material Receipt" and not target_wh:
				frappe.throw(_("Row {0}: Target Warehouse is required for Material Receipt.").format(row.idx), title=_("Warehouse"))
			if self.purpose == "Material Issue" and not source_wh:
				frappe.throw(_("Row {0}: Source Warehouse is required for Material Issue.").format(row.idx), title=_("Warehouse"))
			if self.purpose == "Material Transfer" and (not source_wh or not target_wh):
				frappe.throw(_("Row {0}: Source and Target Warehouse are required for Material Transfer.").format(row.idx), title=_("Warehouse"))

	def _validate_batch_serial(self, row, item_meta):
		"""Batch/serial integrity: required flags, item match, serial count vs qty."""
		has_batch = bool(item_meta and item_meta.has_batch_no)
		has_serial = bool(item_meta and item_meta.has_serial_no)
		if has_batch and not row.batch_no:
			frappe.throw(_("Row {0}: Batch is required for item {1}.").format(row.idx, row.item), title=_("Batch"))
		if row.batch_no:
			batch_item = frappe.db.get_value("Batch", row.batch_no, "item")
			if batch_item and batch_item != row.item:
				frappe.throw(_("Row {0}: Batch {1} belongs to a different item.").format(row.idx, row.batch_no), title=_("Batch"))
			if row.batch_no and frappe.db.get_value("Batch", row.batch_no, "expiry_date"):
				exp = frappe.db.get_value("Batch", row.batch_no, "expiry_date")
				from frappe.utils import getdate, nowdate
				if getdate(exp) < getdate(nowdate()):
					frappe.msgprint(_("Row {0}: Batch {1} is expired.").format(row.idx, row.batch_no), indicator="orange", title=_("Batch"))
		if row.serial_no:
			serials = [s.strip() for s in str(row.serial_no).split(",") if s.strip()]
			# Material Receipt is where NEW serials enter the system — they are
			# created on submit, so existence is only enforced for outbound legs.
			if self.purpose != "Material Receipt":
				for s in serials:
					ser_item = frappe.db.get_value("Serial Number", {"serial_no": s, "item": row.item}, "name")
					if not ser_item:
						frappe.throw(_("Row {0}: Serial {1} is not registered for item {2}.").format(row.idx, s, row.item), title=_("Serial"))
			if has_serial and len(serials) != int(flt(row.qty)):
				frappe.throw(
					_("Row {0}: {1} serial(s) provided but qty is {2}.").format(row.idx, len(serials), row.qty),
					title=_("Serial"),
				)
		elif has_serial and self.purpose != "Material Receipt":
			frappe.throw(_("Row {0}: Serial numbers are required for item {1}.").format(row.idx, row.item), title=_("Serial"))

	def _validate_qc(self):
		"""QC gate: a Failed check blocks any stock movement; receipts that
		require QC (header flag or any item.requires_qc) must reach Passed."""
		qc_status = getattr(self, "qc_status", None)
		if qc_status == "Failed":
			frappe.throw(
				_("Quality check failed — this stock entry cannot be posted."),
				title=_("Quality Check"),
			)
		if self.purpose != "Material Receipt":
			return
		needs_qc = bool(getattr(self, "quality_check_required", 0))
		if not needs_qc:
			needs_qc = any(
				frappe.db.get_value("Item", row.item, "requires_qc")
				for row in self.items if row.item
			)
		if needs_qc and qc_status != "Passed":
			frappe.throw(
				_("Quality check required — set QC Status to 'Passed' (with inspector/date) before posting this receipt."),
				title=_("Quality Check"),
			)

	def _set_totals(self):
		self.total_qty = sum(flt(r.qty) for r in self.items)
		for row in self.items:
			row.amount = flt(row.qty) * flt(row.rate)

	def _apply_qty_effect(self, multiplier=1):
		for row in self.items:
			item_doc = frappe.get_doc("Item", row.item)
			change = 0
			if self.purpose == "Material Receipt":
				change = flt(row.qty)
			elif self.purpose == "Material Issue":
				change = -flt(row.qty)
			elif self.purpose == "Material Transfer":
				change = 0
			item_doc.current_stock_qty = flt(item_doc.current_stock_qty) + (change * multiplier)
			# Qty sync is a system side-effect of an already-validated stock
			# posting — the viewer's desk branch/activity scope must not block it.
			item_doc.flags.ignore_branch_access = True
			item_doc.flags.ignore_org_scope = True
			item_doc.save(ignore_permissions=True)
