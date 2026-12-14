# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document


class ItemVariant(Document):
	def validate(self):
		if not self.template_item:
			frappe.throw(_("Template Item is required."), title=_("Item Variant"))
		if self.template_item == self.generated_item:
			frappe.throw(_("Generated Item cannot be the template itself."), title=_("Item Variant"))
		if not (self.attributes or []):
			frappe.throw(_("At least one attribute row is required."), title=_("Item Variant"))
		pairs = [(r.attribute or "").strip().lower() for r in self.attributes]
		if len(pairs) != len(set(pairs)):
			frappe.throw(_("Duplicate attribute names are not allowed."), title=_("Item Variant"))

	def on_submit(self):
		if self.generated_item:
			return
		self._generate_item()

	def on_cancel(self):
		if not self.generated_item:
			return
		used = frappe.db.exists("Stock Ledger Entry", {"item": self.generated_item})
		if used:
			frappe.msgprint(_("Generated Item has stock movements — link cleared but Item kept."))
		else:
			frappe.delete_doc("Item", self.generated_item, force=True, ignore_permissions=True)
		self.db_set("generated_item", None)
		self.db_set("item_code", None)

	def _generate_item(self):
		tpl = frappe.get_doc("Item", self.template_item)
		attrs = " / ".join(
			f"{(r.attribute or '').strip()}: {(r.value or '').strip()}"
			for r in self.attributes if (r.attribute or "").strip()
		)
		variant_name = self.variant_name or f"{tpl.item_name} — {attrs}"

		for _ in range(10):
			suffix = frappe.generate_hash(length=4).upper()
			new_code = f"{tpl.item_code}-{suffix}"
			if not frappe.db.exists("Item", {"item_code": new_code}):
				break
		else:
			frappe.throw(_("Could not generate a unique Item Code."), title=_("Item Variant"))

		new_item = frappe.copy_doc(tpl)
		new_item.item_code = new_code
		new_item.item_name = variant_name[:140]
		if hasattr(new_item, "item_name_ar") and not new_item.item_name_ar:
			new_item.item_name_ar = variant_name[:140]
		new_item.variant_of = self.template_item
		new_item.has_variants = 0
		new_item.insert(ignore_permissions=True)

		frappe.db.set_value("Item", self.template_item, "has_variants", 1)
		self.db_set("generated_item", new_item.name)
		self.db_set("item_code", new_code)
