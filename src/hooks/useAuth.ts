import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { onIdTokenChanged, signOut, type User } from "firebase/auth";
import { firebaseAuth } from "@/integrations/firebase/client";
import { notify, setNotificationUser } from "@/lib/notifications-store";
import { showSplashScreen } from "@/lib/splash-event";
import { clearPersistedQueries } from "@/lib/query-persist";
import { rememberAccount } from "@/lib/account-switching";

let knownAuthUid: string | null | undefined;
const authUserValidation = new WeakMap<User, { checkedAt: number; promise: Promise<boolean> }>();
const AUTH_VALIDATION_TTL_MS = 5 * 60 * 1000;

function validateRestoredUser(user: User) {
  const existing = authUserValidation.get(user);
  if (existing && Date.now() - existing.checkedAt < AUTH_VALIDATION_TTL_MS) {
    return existing.promise;
  }

  const validation = user.reload().then(
    () => true,
    (error: unknown) => {
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code?: unknown }).code ?? "")
          : "";
      if (
        code === "auth/user-not-found" ||
        code === "auth/user-disabled" ||
        code === "auth/user-token-expired" ||
        code === "auth/invalid-user-token"
      ) {
        return false;
      }
      authUserValidation.delete(user);
      // Keep valid sessions available offline; server requests still require a valid token.
      return true;
    },
  );
  authUserValidation.set(user, { checkedAt: Date.now(), promise: validation });
  return validation;
}

export function useAuth() {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(firebaseAuth, async (nextUser) => {
      if (nextUser && !(await validateRestoredUser(nextUser))) {
        if (firebaseAuth.currentUser?.uid === nextUser.uid) await signOut(firebaseAuth);
      }

      const activeUser =
        firebaseAuth.currentUser?.uid === (nextUser?.uid ?? null) ? nextUser : firebaseAuth.currentUser;
      const nextUid = activeUser?.uid ?? null;
      if (knownAuthUid !== undefined && knownAuthUid !== nextUid) {
        queryClient.clear();
        clearPersistedQueries();
      }
      knownAuthUid = nextUid;
      setNotificationUser(activeUser?.uid ?? null);
      if (activeUser?.email && nextUid) {
        try {
          rememberAccount({
            uid: nextUid,
            email: activeUser.email,
            username: null,
            displayName: activeUser.displayName,
            photoURL: activeUser.photoURL,
            lastUsedAt: Date.now(),
          });
        } catch (error) {
          notify.error(error instanceof Error ? error.message : "Could not remember this account.");
        }
      }
      setUser(activeUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [queryClient]);

  async function leaveAccount() {
    await signOut(firebaseAuth);
    showSplashScreen();
  }

  return { session: user ? { user } : null, user, loading, signOut: leaveAccount };
}
