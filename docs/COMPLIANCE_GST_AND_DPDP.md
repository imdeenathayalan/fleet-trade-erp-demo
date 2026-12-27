# GST Invoicing & DPDP Compliance Guide

*(Review with your Chartered Accountant and Legal Counsel before statutory filing.)*

## 1. GST Invoicing Readiness
- **Invoice Number Length**: Under GST Rule 46(b), tax invoice numbers must not exceed **16 characters**. Ensure `document_sequences.prefix` + financial year + sequence padding stays `<= 16` chars (e.g. `INV26-0001` = 10 chars, `INV2627-00001` = 13 chars).
- **Mandatory Particulars**: Legal name, GSTIN, invoice number, invoice date, customer name & GSTIN, HSN/SAC code per line item, taxable value, tax rate, CGST/SGST (intra-state) or IGST (inter-state) by place of supply.
- **E-Invoicing**: Businesses exceeding the statutory turnover threshold must generate IRN/QR via NIC/IRP before issuing B2B tax invoices.

## 2. Digital Personal Data Protection (DPDP) Readiness
- **Core Duties (Effective 13 May 2027)**:
  - **Privacy Notice**: Present a clear notice at onboarding/employee intake specifying personal data collected (name, phone, email, driver license, salary) and purpose (dispatch, payroll, statutory compliance).
  - **Retention & Minimization**: Retain financial/tax records for statutory periods (8 years under GST/Income Tax); purge or anonymize operational/session logs per retention policy.
  - **Data Principal Rights**: Support access, correction (via profile/HR), and erasure requests (excluding immutable statutory financial/audit records).
  - **Breach Process & Processor Agreements**: Maintain incident response runbooks and Data Processing Agreements (DPAs) with Supabase and hosting providers.
