# Sales Invoice — Function & Action Inventory

## DocType controllers (Python)
- `doctype/sales_invoice/sales_invoice.py` — validate, on_submit, on_cancel
  - serial/warranty validation via `utils/serial_warranty.validate_sales_invoice_serials`
  - stock flow via `utils/inventory_*` resolvers + Stock Entry creation
  - posting Journal Entry link (`posting_journal_entry`)
- `doctype/sales_invoice/sales_invoice.js` — Studio skin + horizontal tabs + summary cards
- `public/js/sales_invoice.js` — company/branch defaults, form defaults, warehouse,
  stock flow, serial/warranty grid icon + dialog, print format, JE/movements buttons

## Custom buttons (Actions group)
- Save & Submit (`frm.savesubmit`)
- ERPGenex Print (Print Format: ERPGenex Default - Sales Invoice)
- View Posting Journal Entry
- Item Movements
- (plus Frappe standard: Save, Submit, Cancel, Delete, Print, Actions menu)

## Grid-row features (Sales Invoice Item)
- Serial/Warranty icon per row (`has_serial_no`/`warranty_enabled` items)
- Bulk paste dialog: validate, duplicates, per-serial status, warranty fields
- APIs: `validate_serials`, `get_serial_context`, `save_serial_warranty`

## Field-level triggers
- company → resolvePartyScope + ensureInvoiceCurrency
- currency → exchange-rate autofill (omnexa_accounting.api.get_exchange_rate)
- item/qty/delivery_note/is_pos → sisAutoStockFlow (set_warehouse/update_stock)

## Tab layout (Studio tabs, horizontal)
| # | Tab | Contents |
|---|---|---|
| 1 | رأس الفاتورة | eta_section + base_totals_section + items_section + charges_section (fields 4-col, items grid below) |
| 2 | بيانات العميل | business_context_section + customer/activity/project |
| 3 | الخصومات والضرائب | tax_shipping_section (+default_tax_rule, tax_category) |
| 4 | المدفوعات والتحصيل | payment_section (+payment_mode) |
| 5 | الحسابات والأبعاد | is_pos, pos_profile, set_warehouse, posting_journal_entry, posting_stock_entry |
| 6 | الشحن والتوصيل | pos_section (+shipping_cost) |
| 7 | الملاحظات والمرفقات | sec_attachments (+supporting_attachment) |
| 8 | معلومات إضافية | attachments_section + uncategorized |

Persistent bottom: totals_section + 7 summary cards (items/discounts/taxes/charges/net/paid/remaining)

## Integration points
- Serial Number lifecycle (receipt→Active, issue→Delivered, return→Returned)
- Stock Entry auto-create on submit (update_stock)
- Journal Entry posting link
- e-invoice/tax plugins (UAE/ZATCA hooks in public/js)
