import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  onAuthStateChanged,
  onIdTokenChanged,
  sendEmailVerification,
  signOut,
} from "firebase/auth";
import { doc, onSnapshot, updateDoc } from "firebase/firestore";
import { auth, db } from "../firebase";
import { logFirebaseError } from "../utils/firebaseError";
import { isAccountBlocked } from "../utils/admin/accountStatus";
import { hasAdminClaim } from "../utils/moderation/adminAuth";
import {
  resolveAuthLoading,
  shouldForceRefreshIdToken,
  nextAdminFlagAfterClaimError,
  shouldSignOutOnProfileLoadFailure,
} from "../utils/authState";
import {
  buildVerificationActionCodeSettings,
  isFirebaseEmailVerified,
  sendVerificationEmailForUser,
} from "../utils/emailVerification";
import {
  clearLocalSessionId,
  finishClaimingSession,
  generateSessionId,
  getClaimingSessionId,
  getClaimingUid,
  getLocalSessionId,
  markSessionTaken,
  persistLocalSessionId,
  resolveDeviceSessionAction,
  startClaimingSession,
} from "../utils/session";

const AuthContext = createContext();

/**
 * Application-level per-account device session.
 * Firebase Auth remains the signed-in source of truth. A missing local
 * session id must not sign the user out. Session ids are stored per uid so
 * Owner/Tenant/Admin keys in the same browser storage cannot overwrite each
 * other. Same-uid remote mismatch still signs this UI out (takeover).
 */
export async function activateDeviceSession(uid, existingId) {
  const sessionId = existingId || generateSessionId();
  startClaimingSession(uid, sessionId);

  try {
    await updateDoc(doc(db, "users", uid), {
      activeSessionId: sessionId,
    });
  } finally {
    finishClaimingSession();
  }

  persistLocalSessionId(uid, sessionId);
  return sessionId;
}

export async function logoutCurrentUser() {
  const uid = auth.currentUser?.uid;
  clearLocalSessionId(uid);
  await signOut(auth);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null);
  const [profile, setProfile] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [claimsReady, setClaimsReady] = useState(false);
  const forceRefreshedUidRef = useRef(null);
  const claimsUidRef = useRef(null);
  const isAdminRef = useRef(false);
  const profileLoadedRef = useRef(false);

  const loading = resolveAuthLoading({
    authReady,
    user,
    profileReady,
    claimsReady,
  });

  useEffect(() => {
    let unsubscribeProfile = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      if (unsubscribeProfile) {
        unsubscribeProfile();
        unsubscribeProfile = null;
      }

      if (!currentUser) {
        forceRefreshedUidRef.current = null;
        claimsUidRef.current = null;
        isAdminRef.current = false;
        profileLoadedRef.current = false;
        setUser(null);
        setRole(null);
        setProfile(null);
        setIsAdmin(false);
        setProfileReady(true);
        setClaimsReady(true);
        setAuthReady(true);
        return;
      }

      setUser(currentUser);
      setProfileReady(false);
      if (claimsUidRef.current !== currentUser.uid) {
        setClaimsReady(false);
      }
      setAuthReady(true);

      unsubscribeProfile = onSnapshot(
        doc(db, "users", currentUser.uid),
        async (snap) => {
          if (!snap.exists()) {
            setRole(null);
            setProfile(null);
            setProfileReady(true);
            return;
          }

          const data = snap.data();
          setRole(data.role || null);
          setProfile(data);
          profileLoadedRef.current = true;

          const localSessionId = getLocalSessionId(currentUser.uid);
          const claimingId = getClaimingSessionId();
          const sessionAction = resolveDeviceSessionAction(
            data.activeSessionId,
            localSessionId,
            claimingId,
            {
              uid: currentUser.uid,
              claimingForUid: getClaimingUid(),
            }
          );

          if (sessionAction.action === "adopt") {
            persistLocalSessionId(currentUser.uid, sessionAction.sessionId);
          }

          if (sessionAction.action === "invalidate") {
            markSessionTaken();
            clearLocalSessionId(currentUser.uid);
            try {
              await signOut(auth);
            } catch (error) {
              logFirebaseError("AuthContext.sessionSignOut", error);
            }
          }

          setProfileReady(true);
        },
        (error) => {
          logFirebaseError("AuthContext.userProfile", error);
          if (shouldSignOutOnProfileLoadFailure()) {
            return;
          }
          if (profileLoadedRef.current) {
            setProfileReady(true);
          }
        }
      );
    });

    const unsubscribeToken = onIdTokenChanged(auth, async (currentUser) => {
      if (!currentUser) {
        forceRefreshedUidRef.current = null;
        claimsUidRef.current = null;
        setIsAdmin(false);
        setClaimsReady(true);
        return;
      }

      setUser(currentUser);

      const forceRefresh = shouldForceRefreshIdToken(
        forceRefreshedUidRef.current,
        currentUser.uid
      );

      try {
        const tokenResult = await currentUser.getIdTokenResult(forceRefresh);
        if (forceRefresh) {
          forceRefreshedUidRef.current = currentUser.uid;
        }
        setIsAdmin(hasAdminClaim(tokenResult));
        isAdminRef.current = hasAdminClaim(tokenResult);
        claimsUidRef.current = currentUser.uid;
      } catch (error) {
        logFirebaseError("AuthContext.adminClaim", error);
        const nextAdmin = nextAdminFlagAfterClaimError({
          previousIsAdmin: isAdminRef.current,
          sameUser: claimsUidRef.current === currentUser.uid,
        });
        isAdminRef.current = nextAdmin;
        setIsAdmin(nextAdmin);
      } finally {
        setClaimsReady(true);
      }
    });

    return () => {
      unsubscribeAuth();
      unsubscribeToken();
      if (unsubscribeProfile) {
        unsubscribeProfile();
      }
    };
  }, []);

  const refreshAdminClaim = async () => {
    if (!auth.currentUser) {
      setIsAdmin(false);
      setClaimsReady(true);
      return false;
    }

    try {
      const tokenResult = await auth.currentUser.getIdTokenResult(true);
      forceRefreshedUidRef.current = auth.currentUser.uid;
      claimsUidRef.current = auth.currentUser.uid;
      const next = hasAdminClaim(tokenResult);
      isAdminRef.current = next;
      setIsAdmin(next);
      setClaimsReady(true);
      return next;
    } catch (error) {
      logFirebaseError("AuthContext.refreshAdminClaim", error);
      const nextAdmin = nextAdminFlagAfterClaimError({
        previousIsAdmin: isAdminRef.current,
        sameUser: Boolean(auth.currentUser),
      });
      isAdminRef.current = nextAdmin;
      setIsAdmin(nextAdmin);
      setClaimsReady(true);
      return nextAdmin;
    }
  };

  const refreshEmailVerification = async () => {
    if (!auth.currentUser) {
      return false;
    }

    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const nextUser = auth.currentUser;
      setUser(nextUser);
      return isFirebaseEmailVerified(nextUser);
    } catch (error) {
      logFirebaseError("AuthContext.refreshEmailVerification", error);
      return isFirebaseEmailVerified(auth.currentUser);
    }
  };

  const resendVerificationEmail = async () => {
    const result = await sendVerificationEmailForUser(
      auth.currentUser,
      sendEmailVerification,
      buildVerificationActionCodeSettings({
        envOrigin: import.meta.env.VITE_AUTH_CONTINUE_ORIGIN,
        windowOrigin: window.location.origin,
      })
    );

    if (!result.ok) {
      logFirebaseError("AuthContext.resendVerificationEmail", result.error);
    }

    return result;
  };

  const accountBlocked = isAccountBlocked(profile);
  const emailVerified = isFirebaseEmailVerified(user);

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        profile,
        loading,
        isLoading: loading,
        isAdmin,
        emailVerified,
        accountBlocked,
        refreshAdminClaim,
        refreshEmailVerification,
        resendVerificationEmail,
        logout: logoutCurrentUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
