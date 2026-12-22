import { initializeApp } from 'firebase/app';
import {
  ConfirmationResult,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const typedConfig = firebaseConfig as Record<string, string | undefined>;
export const db = typedConfig.firestoreDatabaseId
  ? getFirestore(app, typedConfig.firestoreDatabaseId)
  : getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/drive.file');

// Cache OAuth access token strictly in memory (never localStorage/sessionStorage)
let isSigningIn = false;
let cachedDriveAccessToken: string | null = null;
let activeRecaptchaVerifier: RecaptchaVerifier | null = null;
let activePhoneConfirmation: ConfirmationResult | null = null;

onAuthStateChanged(auth, (user) => {
  if (!user && !isSigningIn) {
    cachedDriveAccessToken = null;
  }
});

export function normalizePhoneE164(raw: string): string {
  const cleaned = raw.replace(/[\s\-().]/g, '');
  let candidate = cleaned;
  if (/^\d{10}$/.test(cleaned)) {
    candidate = `+91${cleaned}`;
  } else if (/^0\d{10}$/.test(cleaned)) {
    candidate = `+91${cleaned.slice(1)}`;
  } else if (/^91\d{10}$/.test(cleaned)) {
    candidate = `+${cleaned}`;
  }
  if (!/^\+[1-9]\d{7,14}$/.test(candidate)) {
    throw new Error('Enter a valid 10-digit mobile number or international number with +country code (e.g. +919820000001).');
  }
  return candidate;
}

export function resetPhoneOtpSession(): void {
  activePhoneConfirmation = null;
  if (activeRecaptchaVerifier) {
    try {
      activeRecaptchaVerifier.clear();
    } catch {
      // ignore cleanup error
    }
    activeRecaptchaVerifier = null;
  }
}

export async function sendPhoneLoginOtp(
  phoneRaw: string,
  recaptchaContainer: HTMLElement,
): Promise<string> {
  const phoneE164 = normalizePhoneE164(phoneRaw);
  resetPhoneOtpSession();

  // Ensure container is clean before rendering invisible reCAPTCHA
  recaptchaContainer.innerHTML = '';
  const verifier = new RecaptchaVerifier(auth, recaptchaContainer, {
    size: 'invisible',
  });
  activeRecaptchaVerifier = verifier;

  try {
    isSigningIn = true;
    activePhoneConfirmation = await signInWithPhoneNumber(auth, phoneE164, verifier);
    return phoneE164;
  } catch (err) {
    resetPhoneOtpSession();
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'Phone OTP sign-in is not yet enabled in Firebase Console. Enable Authentication → Sign-in method → Phone for project gen-lang-client-0905089572.',
      );
    }
    if (code === 'auth/unauthorized-domain' || code === 'auth/invalid-app-credential') {
      throw new Error(
        'This app domain needs to be listed under Firebase Console → Authentication → Settings → Authorized domains (and ensure Phone provider is enabled).',
      );
    }
    if (code === 'auth/too-many-requests') {
      throw new Error('Too many OTP attempts from this number/device. Please wait a few minutes and try again.');
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export async function verifyPhoneLoginOtp(otpCode: string): Promise<User> {
  const cleanCode = otpCode.replace(/\D/g, '').trim();
  if (cleanCode.length < 4) {
    throw new Error('Enter the 6-digit OTP code sent to your mobile number.');
  }
  if (!activePhoneConfirmation) {
    throw new Error('OTP session expired. Click Send OTP again.');
  }
  try {
    isSigningIn = true;
    const cred = await activePhoneConfirmation.confirm(cleanCode);
    resetPhoneOtpSession();
    return cred.user;
  } finally {
    isSigningIn = false;
  }
}

export async function signInGoogleWithWorkspace(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedDriveAccessToken = credential.accessToken;
    }
    return { user: result.user, accessToken: cachedDriveAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleWorkspace(): Promise<void> {
  cachedDriveAccessToken = null;
  resetPhoneOtpSession();
  await signOut(auth);
}

export function getCachedDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearCachedDriveAccessToken(): void {
  cachedDriveAccessToken = null;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    phoneNumber?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      phoneNumber: auth.currentUser?.phoneNumber,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();
