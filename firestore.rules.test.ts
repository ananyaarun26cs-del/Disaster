/**
 * Security Rules Verification Suite (Dirty Dozen Adversarial Payloads)
 * Verifies rule invariants statically and documents expected PERMISSION_DENIED outcomes.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  payload: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-Promotion on Sign-Up',
    collection: '/users/attacker1',
    payload: { uid: 'attacker1', role: 'admin', requestedRole: 'none' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: "incoming().role == 'general' || isAdmin()",
  },
  {
    id: 2,
    name: 'Role Escalation on Update',
    collection: '/users/attacker1',
    payload: { role: 'responder' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().role == existing().role && affectedKeys().hasOnly([...])',
  },
  {
    id: 3,
    name: 'Shadow Field Injection',
    collection: '/alertSubscriptions/sub1',
    payload: { userId: 'u1', zoneId: 'z1', isAdminBypass: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'data.keys().hasOnly([...])',
  },
  {
    id: 4,
    name: 'Cross-User PII Read',
    collection: '/users/victim1/private/contact',
    payload: { operation: 'get', actor: 'attacker1' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'request.auth.uid == userId || isAdmin()',
  },
  {
    id: 5,
    name: 'Subscription Scraping',
    collection: '/alertSubscriptions',
    payload: { operation: 'list', actor: 'attacker1' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'existing().userId == request.auth.uid || isAdmin()',
  },
  {
    id: 6,
    name: 'Unverified Email Spoofing',
    collection: '/users/spoof1',
    payload: { email: 'ananyaarun26cs@rnsit.ac.in', email_verified: false },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isVerified() requires request.auth.token.email_verified == true',
  },
  {
    id: 7,
    name: 'Forged Alert Issuance',
    collection: '/alerts/a1',
    payload: { actorRole: 'general', title: 'False Evacuation' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isResponder() on /alerts create',
  },
  {
    id: 8,
    name: 'Resolved Alert Tampering',
    collection: '/alerts/resolved1',
    payload: { status: 'Active', actorRole: 'responder' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: "existing().status != 'Resolved' || isAdmin()",
  },
  {
    id: 9,
    name: 'ID Poisoning',
    collection: '/hazardZones/bad$id_too_long',
    payload: { id: 'bad$id' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(zoneId)',
  },
  {
    id: 10,
    name: 'Payload Exhaustion',
    collection: '/alerts/a2',
    payload: { messageLength: 50000 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'data.message.size() <= 600',
  },
  {
    id: 11,
    name: 'Timestamp Forgery',
    collection: '/alertSubscriptions/sub2',
    payload: { createdAt: '1999-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == request.time',
  },
  {
    id: 12,
    name: 'Unbounded Channels Array',
    collection: '/alerts/a3',
    payload: { channels: ['SMS', 'Email', 'Dashboard', 'Extra'] },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: "data.channels.size() <= 3 && data.channels.hasOnly(['Email', 'SMS', 'Dashboard'])",
  },
  {
    id: 13,
    name: 'Unauthorized Bulk SMS Dispatch Log',
    collection: '/smsDispatches/sms1',
    payload: { actorRole: 'general', dispatchType: 'Responder Broadcast', recipientCount: 25 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: "incoming().dispatchType == 'Citizen Self-Test' && incoming().recipientCount == 1 || isResponder()",
  },
];
