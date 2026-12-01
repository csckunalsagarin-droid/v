import { App, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { DecodedIdToken, getAuth } from 'firebase-admin/auth';
import { getFirebaseAppletConfig } from '../config/env.ts';

let firebaseAdminApp: App | null = null;

function getFirebaseAdminApp(): App | null {
  const cfg = getFirebaseAppletConfig();
  if (!cfg) return null;
  if (firebaseAdminApp) return firebaseAdminApp;
  firebaseAdminApp = getApps().length
    ? getApp()
    : initializeApp({ projectId: cfg.projectId });
  return firebaseAdminApp;
}

/**
 * Verifies a Firebase Auth ID token using projectId only (no IAM required).
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  const app = getFirebaseAdminApp();
  if (!app) {
    throw new Error('Firebase is not configured.');
  }
  const auth = getAuth(app);
  return auth.verifyIdToken(idToken);
}

export function getFirebaseStatus(): {
  configured: boolean;
  connected: boolean;
  message: string;
  projectId: string | null;
  firestoreDatabaseId: string | null;
} {
  const cfg = getFirebaseAppletConfig();
  if (!cfg) {
    return {
      configured: false,
      connected: false,
      message: 'Setup Required — Firebase configuration (firebase-applet-config.json) is missing.',
      projectId: null,
      firestoreDatabaseId: null,
    };
  }
  return {
    configured: true,
    connected: true,
    message: `Provisioned project ${cfg.projectId} (Firestore DB: ${cfg.firestoreDatabaseId}).`,
    projectId: cfg.projectId,
    firestoreDatabaseId: cfg.firestoreDatabaseId,
  };
}
