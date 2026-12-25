'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signInWithCredential,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
  updateProfile,
  deleteUser,
} from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { collection, deleteDoc, doc, getDocs } from 'firebase/firestore';
import { auth, db, googleProvider, isFirebaseConfigured } from '@/lib/firebase';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  isConfigured: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithApple: () => Promise<void>;
  signInWithEmail: (email: string, pass: string) => Promise<void>;
  signUpWithEmail: (email: string, pass: string, displayName?: string) => Promise<void>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  isConfigured: false,
  signInWithGoogle: async () => {},
  signInWithApple: async () => {},
  signInWithEmail: async () => {},
  signUpWithEmail: async () => {},
  signOut: async () => {},
  sendPasswordReset: async () => {},
  deleteAccount: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(() => Boolean(auth && isFirebaseConfigured));

  useEffect(() => {
    if (!auth || !isFirebaseConfigured) {
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const signInWithGoogle = async () => {
    if (!auth || !googleProvider || !isFirebaseConfigured) {
      throw new Error('Firebase credentials are not configured in .env.local yet.');
    }
    if (Capacitor.isNativePlatform()) {
      if (!Capacitor.isPluginAvailable('FirebaseAuthentication')) {
        throw new Error(
          'Please update LabasApp to the latest version to use Google Sign-In, or sign in with email and password.'
        );
      }
      const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
      const result = await FirebaseAuthentication.signInWithGoogle();
      const idToken = result.credential?.idToken;
      if (!idToken) {
        throw new Error('Google Sign-In did not return an ID token.');
      }
      const credential = GoogleAuthProvider.credential(idToken);
      await signInWithCredential(auth, credential);
      return;
    }
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isEmbeddedWebView =
      /;\s*wv\)|FBAN|FBAV|Instagram|Line\/|Twitter/i.test(ua) ||
      (/iPhone|iPad|iPod/i.test(ua) && !/Safari/i.test(ua));
    if (isEmbeddedWebView) {
      throw new Error(
        'Google Sign-In is unavailable in this in-app browser. Please sign in with email and password or open www.labasapp.com in your browser.'
      );
    }
    await signInWithPopup(auth, googleProvider);
  };

  const signInWithApple = async () => {
    if (!auth || !isFirebaseConfigured) {
      throw new Error('Firebase credentials are not configured in .env.local yet.');
    }
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios') {
      const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
      const result = await FirebaseAuthentication.signInWithApple();
      const idToken = result.credential?.idToken;
      if (!idToken) {
        throw new Error('Apple Sign-In did not return an ID token.');
      }
      const provider = new OAuthProvider('apple.com');
      const credential = provider.credential({
        idToken,
        rawNonce: result.credential?.nonce,
      });
      await signInWithCredential(auth, credential);
      return;
    }
    const appleProvider = new OAuthProvider('apple.com');
    appleProvider.addScope('email');
    appleProvider.addScope('name');
    await signInWithPopup(auth, appleProvider);
  };

  const deleteAccount = async () => {
    if (!auth?.currentUser || !isFirebaseConfigured) {
      throw new Error('You must be signed in to delete your account.');
    }

    const currentUser = auth.currentUser;
    const uid = currentUser.uid;
    const idToken = await currentUser.getIdToken(true);

    // 1. Prefer server-side Admin SDK recursive Firestore + Auth deletion
    const res = await fetch('/api/account/delete', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });

    if (res.ok) {
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.clear();
        } catch {
          // Ignore storage clear errors
        }
      }
      await firebaseSignOut(auth).catch(() => {});
      setUser(null);
      return;
    }

    const payload = await res.json().catch(() => ({}));

    // 2. Fallback to client-side Firestore + Auth deletion if Admin SDK is not configured locally
    if (payload?.fallbackToClient && db) {
      const subcollections = ['curriculumProgress', 'examAttempts', 'mistakes', 'history'];
      for (const sub of subcollections) {
        try {
          const subSnap = await getDocs(collection(db, 'users', uid, sub));
          await Promise.all(subSnap.docs.map((d) => deleteDoc(d.ref)));
        } catch {
          // Subcollection may not exist or be immutable
        }
      }
      await deleteDoc(doc(db, 'users', uid));
      await deleteUser(currentUser);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.clear();
        } catch {
          // Ignore storage clear errors
        }
      }
      setUser(null);
      return;
    }

    throw new Error(payload?.error || 'Could not permanently delete account. Please try again.');
  };

  const signInWithEmail = async (email: string, pass: string) => {
    if (!auth || !isFirebaseConfigured) {
      throw new Error('Firebase credentials are not configured in .env.local yet.');
    }
    await signInWithEmailAndPassword(auth, email, pass);
  };

  const signUpWithEmail = async (email: string, pass: string, displayName?: string) => {
    if (!auth || !isFirebaseConfigured) {
      throw new Error('Firebase credentials are not configured in .env.local yet.');
    }
    const cred = await createUserWithEmailAndPassword(auth, email, pass);
    if (displayName && cred.user) {
      await updateProfile(cred.user, { displayName });
      // Re-trigger user state update with the display name
      setUser({ ...cred.user, displayName });
    }
  };

  const signOut = async () => {
    if (!auth || !isFirebaseConfigured) return;
    await firebaseSignOut(auth);
  };

  const sendPasswordReset = async (email: string) => {
    if (!auth || !isFirebaseConfigured) {
      throw new Error('Firebase credentials are not configured in .env.local yet.');
    }
    await sendPasswordResetEmail(auth, email);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isConfigured: isFirebaseConfigured,
        signInWithGoogle,
        signInWithApple,
        signInWithEmail,
        signUpWithEmail,
        signOut,
        sendPasswordReset,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
