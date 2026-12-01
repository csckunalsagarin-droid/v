/**
 * VARKYRO Firestore Security Rules Test Specification (Dirty Dozen)
 * Run with @firebase/rules-unit-testing against Firestore Emulator.
 */
export const dirtyDozenCases = [
  { id: 1, name: 'Unauthenticated read of users_private', path: 'users_private/user1', op: 'get', expect: 'PERMISSION_DENIED' },
  { id: 2, name: 'Non-owner get on users_private', path: 'users_private/otherUser', op: 'get', expect: 'PERMISSION_DENIED' },
  { id: 3, name: 'List query on users_private', path: 'users_private', op: 'list', expect: 'PERMISSION_DENIED' },
  { id: 4, name: 'Unverified email creating users_public', path: 'users_public/user1', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 5, name: 'Self-granting sellerVerified=true on create', path: 'users_public/user1', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 6, name: 'Ghost field isAdmin on update', path: 'users_public/user1', op: 'update', expect: 'PERMISSION_DENIED' },
  { id: 7, name: 'Mutating immutable uid or createdAt', path: 'users_public/user1', op: 'update', expect: 'PERMISSION_DENIED' },
  { id: 8, name: 'Oversized bio string (>300 chars)', path: 'users_public/user1', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 9, name: 'Unfiltered list query on notifications', path: 'notifications', op: 'list', expect: 'PERMISSION_DENIED' },
  { id: 10, name: 'Tampering notification message on update', path: 'notifications/notif1', op: 'update', expect: 'PERMISSION_DENIED' },
  { id: 11, name: 'Wishlist exceeding 50 items', path: 'account_preferences/user1', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 12, name: 'Invalid document ID failing regex guard', path: 'users_public/bad..id', op: 'create', expect: 'PERMISSION_DENIED' }
] as const;
