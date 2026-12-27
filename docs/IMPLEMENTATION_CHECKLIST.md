# Implementation & Mandatory Acceptance Checklist

1. Owner can create an organization and invite authorized users.
2. Dispatcher can create and assign a trip.
3. Purchase and selling rates are retrieved independently from rate cards.
4. Historical trip rates remain unchanged after rate updates.
5. Completed delivery can be verified.
6. Cancelled trip does not automatically recognize revenue.
7. Multiple trips can be consolidated into one sales invoice.
8. Customer can make partial payments.
9. One payment can be allocated across multiple invoices.
10. Advance can be recorded and allocated later.
11. Driver can submit an expense.
12. Authorized accountant can verify and approve an expense.
13. Duplicate submissions cannot create duplicate payments or expenses (idempotency keys).
14. General business expenses can exist without a trip.
15. Posted financial documents cannot be silently edited or deleted.
16. Invoice numbering remains unique under concurrent requests.
17. Driver cannot access restricted financial records.
18. Accountant cannot access restricted HR salary information without permission.
19. Employee from one organization cannot access another organization's records (RLS).
20. All critical financial and administrative changes have an audit trail.
21. Responsive workflows work on mobile.
22. All 20 Motion animation patterns work where implemented.
23. Reduced-motion settings (`prefers-reduced-motion`) are respected.
24. Data exports respect permissions.
25. Loading, empty, success, network failure, and error states are handled cleanly.
