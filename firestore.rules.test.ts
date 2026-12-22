// Adversarial security specification test suite for firestore.rules
// Maps the Dirty Dozen & Multi-Device RBAC payloads from security_spec.md to rule invariants.

export interface SecurityTestCase {
  id: string;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  expected: 'PERMISSION_DENIED';
  description: string;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Unauthenticated List',
    operation: 'list',
    path: 'businesses/biz1/invoices',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects unauthenticated list queries on invoices',
  },
  {
    id: 'DD-02',
    name: 'Unverified Email Write',
    operation: 'create',
    path: 'businesses/biz1',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects business creation when email_verified is false',
  },
  {
    id: 'DD-03',
    name: 'Cross-Tenant Read',
    operation: 'get',
    path: 'businesses/biz1/parties/p1',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects reading party owned by another UID',
  },
  {
    id: 'DD-04',
    name: 'Cross-Tenant List Scraping',
    operation: 'list',
    path: 'businesses',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects listing businesses without ownerId == request.auth.uid filter',
  },
  {
    id: 'DD-05',
    name: 'Identity Spoofing on Create',
    operation: 'create',
    path: 'businesses/biz1/invoices/inv1',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects creating invoice with spoofed ownerId',
  },
  {
    id: 'DD-06',
    name: 'Orphaned Subcollection Write',
    operation: 'create',
    path: 'businesses/nonExistentBiz/items/item1',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects subcollection write when parent business document does not exist',
  },
  {
    id: 'DD-07',
    name: 'Shadow Field Injection',
    operation: 'create',
    path: 'users/userA',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects undocumented ghost fields like isAdmin via keys().hasOnly',
  },
  {
    id: 'DD-08',
    name: 'ID Poisoning',
    operation: 'create',
    path: 'businesses/invalid$id!bad',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects document IDs violating isValidId regex or length bounds',
  },
  {
    id: 'DD-09',
    name: 'Resource Exhaustion Oversized String',
    operation: 'create',
    path: 'businesses/biz1/items/i1',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects item name exceeding 160 characters',
  },
  {
    id: 'DD-10',
    name: 'Unbounded Array Attack',
    operation: 'create',
    path: 'businesses/biz1/invoices/inv1',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects invoice lineItems array outside 1..50 bounds',
  },
  {
    id: 'DD-11',
    name: 'Timestamp Forgery',
    operation: 'create',
    path: 'businesses/biz1/expenses/e1',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects client-forged createdAt not equal to request.time',
  },
  {
    id: 'DD-12',
    name: 'Immutable Field Tampering',
    operation: 'update',
    path: 'businesses/biz1/invoices/inv1',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects updates modifying ownerId, businessId, or createdAt',
  },
  {
    id: 'DD-13',
    name: 'Self-Assigned Role Escalation',
    operation: 'create',
    path: 'businesses/biz1/members/attackerUid',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects creating member doc without matching pending invite or with owner role',
  },
  {
    id: 'DD-14',
    name: 'Revoked Staff Read Attempt',
    operation: 'get',
    path: 'businesses/biz1/workspaceState/invoices',
    expected: 'PERMISSION_DENIED',
    description: 'Immediately rejects reads from workspaceState once member status is revoked',
  },
  {
    id: 'DD-15',
    name: 'RBAC Section Violation',
    operation: 'update',
    path: 'businesses/biz1/workspaceState/settings',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects settings mutation by non-admin staff roles such as cashier or stock_keeper',
  },
  {
    id: 'DD-16',
    name: 'Audit Log Tampering',
    operation: 'delete',
    path: 'businesses/biz1/activityLogs/log1',
    expected: 'PERMISSION_DENIED',
    description: 'Enforces append-only immutability on activityLogs',
  },
];
