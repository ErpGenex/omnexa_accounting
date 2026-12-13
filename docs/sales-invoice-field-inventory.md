# Sales Invoice — Field Inventory (actual meta)

| Field Name | Label | Type | Required | Default | Notes |
|---|---|---|---|---|---|

| Section Break | Customer | eta_section |  |  |  |
| Link | Company | company | Yes |  | hidden |
| Link | Branch | branch | Yes |  | hidden |
| Link | Customer | customer | Yes |  |  |
| Link | Activity | activity |  |  |  |
| Link | Project | project |  |  |  |
| Check | Is POS | is_pos |  | 0 |  |
| Link | POS Profile | pos_profile |  |  |  |
| Check | Is Return (Credit Note) | is_return |  | 0 |  |
| Column Break |  | column_break_header_1 |  |  |  |
| Date | Posting Date | posting_date | Yes | Today |  |
| Date | Due Date | due_date |  |  |  |
| Link | Amended From | amended_from |  |  |  |
| Link | Return Against | return_against |  |  |  |
| Section Break | References & Chain | business_context_section |  |  |  |
| Data | Reference | reference |  |  |  |
| Data | External Reference | external_reference |  |  |  |
| Link | Sales Quotation | sales_quotation |  |  |  |
| Link | Sales Order | sales_order |  |  |  |
| Link | Delivery Note | delivery_note |  |  |  |
| Select | Billing Type | eta_billing_type |  | Regular |  |
| Section Break | Currency and Price List | base_totals_section |  |  |  |
| Link | Currency | currency | Yes |  |  |
| Float | Conversion Rate | conversion_rate |  | 1 |  |
| Link | Default Tax Rule | default_tax_rule |  |  |  |
| Column Break |  | column_break_header_2 |  |  |  |
| Link | Tax Category | tax_category |  |  |  |
| Link | Set Warehouse | set_warehouse |  |  |  |
| Select | Payment Mode | payment_mode |  | Credit |  |
| Section Break | Items | items_section |  |  |  |
| Check | Update Stock | update_stock |  | 0 |  |
| Table | Items | items | Yes |  |  |
| Section Break | Expenses & Charges | charges_section |  |  |  |
| Table | Charges | charges |  |  |  |
| Currency | Charges Total | charges_total |  |  |  |
| Section Break | Totals | totals_section |  |  |  |
| Float | Total Qty | total_qty |  |  |  |
| Int | Total Items | total_items |  |  |  |
| Currency | Items Subtotal | items_subtotal |  |  |  |
| Currency | Net Total | net_total |  |  |  |
| Currency | Tax Total | tax_total |  |  |  |
| Currency | Grand Total | grand_total |  |  |  |
| Currency | Outstanding Amount | outstanding_amount |  |  |  |
| Column Break |  | column_break_omnexa_1 |  |  |  |
| Currency | Base Net Total | base_net_total |  |  |  |
| Currency | Base Tax Total | base_tax_total |  |  |  |
| Currency | Base Grand Total | base_grand_total |  |  |  |
| Link | Posting Journal Entry | posting_journal_entry |  |  |  |
| Section Break | Taxes and Charges | tax_shipping_section |  |  |  |
| Percent | Tax Rate (%) | tax_rate |  | 0 |  |
| Currency | Tax Amount | tax_amount_manual |  |  |  |
| Currency | Invoice Tax Amount | invoice_tax_amount |  |  |  |
| Small Text | Tax Breakdown | tax_breakdown_summary |  |  |  |
| Currency | Shipping Cost | shipping_cost |  | 0 |  |
| Section Break | Payment Terms | payment_section |  |  |  |
| Table | Payment Schedule | payment_schedule |  |  |  |
| Check | Credit Limit Override Approved | credit_limit_override_approved |  | 0 |  |
| Small Text | Credit Limit Override Reason | credit_limit_override_reason |  |  |  |
| Section Break | Shipping | pos_section |  |  |  |
| Link | Shipment | shipment_record |  |  |  |
| Link | Shipment Carrier | shipment_carrier |  |  |  |
| Link | Posting Stock Entry | posting_stock_entry |  |  |  |
| Data | Shipment Reference | shipment_reference |  |  |  |
| Section Break | More Info | attachments_section |  |  |  |
| Data | Service Contract (Optional Ref.) | service_contract |  |  |  |
| Data | Project Contract (Optional Ref.) | project_contract |  |  |  |
| Data | PM WBS Task (Optional Ref.) | pm_wbs_task |  |  |  |
| Data | Tourism Booking (Optional Ref.) | tourism_booking |  |  |  |
| Column Break |  | column_break_context_1 |  |  |  |
| Data | Work Order (Optional Ref.) | work_order |  |  |  |
| Data | Subcontract Work Order (Optional Ref.) | subcontract_work_order |  |  |  |
| Data | Audit Engagement (Optional Ref.) | audit_engagement |  |  |  |
| Data | Project Reference | project_reference |  |  |  |
| Data | Project Task Reference | project_task_reference |  |  |  |
| Column Break |  | column_break_context_2 |  |  |  |
| Data | Party Activity | party_activity |  |  | hidden |
| Data | Party Kind | party_kind |  |  | hidden |
| Link | Workflow State | workflow_state |  |  | hidden |
| Section Break | Attachments | sec_attachments |  |  |  |
| Attach | Supporting Attachment | supporting_attachment |  |  |  |