import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../firebase';
import { UserPrivateContact, UserProfile, UserRole } from '../types/disaster';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  privateContact: UserPrivateContact | null;
  isAdmin: boolean;
  isResponder: boolean;
  signInWithGoogle: (
    requestedRole?: 'none' | 'responder',
    organization?: string,
    monitoredRegion?: string
  ) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (params: {
    email: string;
    password: string;
    displayName: string;
    requestedRole: 'none' | 'responder';
    organization: string;
    monitoredRegion: string;
    phone: string;
  }) => Promise<{ verificationSent: boolean }>;
  logout: () => Promise<void>;
  updateContactPreferences: (contact: {
    phone: string;
    emailOptIn: boolean;
    smsOptIn: boolean;
    alertThreshold: 'Medium' | 'High' | 'Critical';
  }) => Promise<void>;
  updateUserProfileDetails: (details: {
    displayName: string;
    requestedRole: 'none' | 'responder';
    organization: string;
    monitoredRegion: string;
  }) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateContact, setPrivateContact] = useState<UserPrivateContact | null>(null);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);

  const loadUserRecords = async (
    firebaseUser: User,
    defaults?: {
      requestedRole?: 'none' | 'responder';
      organization?: string;
      monitoredRegion?: string;
      phone?: string;
    }
  ) => {
    const uid = firebaseUser.uid;
    const isVerified = firebaseUser.emailVerified;
    const isBootstrappedAdmin =
      isVerified && firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    const userRef = doc(db, 'users', uid);
    const contactRef = doc(db, 'users', uid, 'private', 'contact');
    const adminRef = doc(db, 'admins', uid);

    try {
      const [userSnap, adminSnap] = await Promise.all([getDoc(userRef), getDoc(adminRef)]);
      setHasAdminDoc(adminSnap.exists());

      if (userSnap.exists()) {
        setProfile(userSnap.data() as UserProfile);
      } else if (isVerified) {
        const assignedRole: UserRole = isBootstrappedAdmin ? 'admin' : 'general';
        const initialProfile: UserProfile = {
          uid,
          displayName: (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Citizen User').slice(0, 80),
          role: assignedRole,
          requestedRole: defaults?.requestedRole ?? 'none',
          organization: (defaults?.organization || (isBootstrappedAdmin ? 'Central Command' : 'Community Member')).slice(0, 100),
          monitoredRegion: (defaults?.monitoredRegion || 'Karnataka & Western Ghats').slice(0, 80),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(userRef, initialProfile);
        setProfile({ ...initialProfile, createdAt: new Date(), updatedAt: new Date() });
      } else {
        setProfile({
          uid,
          displayName: (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Pending Verification').slice(0, 80),
          role: 'general',
          requestedRole: defaults?.requestedRole ?? 'none',
          organization: (defaults?.organization || 'Pending Verification').slice(0, 100),
          monitoredRegion: (defaults?.monitoredRegion || 'National').slice(0, 80),
        });
      }

      if (isVerified) {
        const contactSnap = await getDoc(contactRef);
        if (contactSnap.exists()) {
          setPrivateContact(contactSnap.data() as UserPrivateContact);
        } else {
          const initialContact: UserPrivateContact = {
            email: (firebaseUser.email || '').slice(0, 160),
            phone: (defaults?.phone || '').slice(0, 24),
            emailOptIn: true,
            smsOptIn: Boolean(defaults?.phone),
            alertThreshold: 'High',
            updatedAt: serverTimestamp(),
          };
          await setDoc(contactRef, initialContact);
          setPrivateContact({ ...initialContact, updatedAt: new Date() });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          await loadUserRecords(nextUser);
        } catch (err) {
          console.error('Auth profile sync warning:', err);
        }
      } else {
        setProfile(null);
        setPrivateContact(null);
        setHasAdminDoc(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const signInWithGoogle = async (
    requestedRole: 'none' | 'responder' = 'none',
    organization = '',
    monitoredRegion = ''
  ) => {
    const cred = await signInWithPopup(auth, googleProvider);
    await loadUserRecords(cred.user, { requestedRole, organization, monitoredRegion });
  };

  const signInWithEmail = async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    await loadUserRecords(cred.user);
  };

  const signUpWithEmail = async (params: {
    email: string;
    password: string;
    displayName: string;
    requestedRole: 'none' | 'responder';
    organization: string;
    monitoredRegion: string;
    phone: string;
  }) => {
    const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
    await updateProfile(cred.user, { displayName: params.displayName.trim().slice(0, 80) });
    let verificationSent = false;
    try {
      await sendEmailVerification(cred.user);
      verificationSent = true;
    } catch {
      verificationSent = false;
    }
    await loadUserRecords(cred.user, {
      requestedRole: params.requestedRole,
      organization: params.organization,
      monitoredRegion: params.monitoredRegion,
      phone: params.phone,
    });
    return { verificationSent };
  };

  const logout = async () => {
    await signOut(auth);
  };

  const updateContactPreferences = async (contact: {
    phone: string;
    emailOptIn: boolean;
    smsOptIn: boolean;
    alertThreshold: 'Medium' | 'High' | 'Critical';
  }) => {
    if (!user) throw new Error('Authentication required');
    const contactRef = doc(db, 'users', user.uid, 'private', 'contact');
    const payload: UserPrivateContact = {
      email: (user.email || '').slice(0, 160),
      phone: contact.phone.trim().slice(0, 24),
      emailOptIn: contact.emailOptIn,
      smsOptIn: contact.smsOptIn,
      alertThreshold: contact.alertThreshold,
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(contactRef, payload);
      setPrivateContact({ ...payload, updatedAt: new Date() });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/private/contact`);
    }
  };

  const updateUserProfileDetails = async (details: {
    displayName: string;
    requestedRole: 'none' | 'responder';
    organization: string;
    monitoredRegion: string;
  }) => {
    if (!user) throw new Error('Authentication required');
    const userRef = doc(db, 'users', user.uid);
    const updateData = {
      displayName: details.displayName.trim().slice(0, 80) || 'User',
      requestedRole: details.requestedRole,
      organization: details.organization.trim().slice(0, 100),
      monitoredRegion: details.monitoredRegion.trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    };
    try {
      await updateDoc(userRef, updateData);
      setProfile((prev) => (prev ? { ...prev, ...updateData, updatedAt: new Date() } : prev));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  const refreshProfile = async () => {
    if (user) {
      await user.reload();
      await loadUserRecords(user);
    }
  };

  const isAdmin = Boolean(
    user &&
      user.emailVerified &&
      (user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() ||
        hasAdminDoc ||
        profile?.role === 'admin')
  );

  const isResponder = Boolean(
    isAdmin || (user && user.emailVerified && profile?.role === 'responder')
  );

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        profile,
        privateContact,
        isAdmin,
        isResponder,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        logout,
        updateContactPreferences,
        updateUserProfileDetails,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
