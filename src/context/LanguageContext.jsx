import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "./AuthContext";
import { logFirebaseError } from "../utils/firebaseError";
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  normalizeLanguage,
  translate,
} from "../i18n/translations";

const LanguageContext = createContext();

function readStoredLanguage() {
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

function persistLanguage(language) {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Ignore storage failures.
  }
}

export function LanguageProvider({ children }) {
  const { user, profile } = useAuth();
  const [language, setLanguageState] = useState(readStoredLanguage);

  useEffect(() => {
    if (profile?.language === "en" || profile?.language === "sw") {
      const next = normalizeLanguage(profile.language);
      setLanguageState(next);
      persistLanguage(next);
    }
  }, [profile?.language]);

  const setLanguage = useCallback(
    async (nextLanguage) => {
      const next = normalizeLanguage(nextLanguage);
      setLanguageState(next);
      persistLanguage(next);

      if (!user) {
        return;
      }

      try {
        await updateDoc(doc(db, "users", user.uid), {
          language: next,
        });
      } catch (error) {
        logFirebaseError("LanguageContext.setLanguage", error);
      }
    },
    [user]
  );

  const t = useCallback(
    (key, vars) => translate(language, key, vars),
    [language]
  );

  const value = useMemo(
    () => ({
      language,
      setLanguage,
      t,
    }),
    [language, setLanguage, t]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);

  if (!context) {
    const language = DEFAULT_LANGUAGE;
    return {
      language,
      setLanguage: async () => {},
      t: (key, vars) => translate(language, key, vars),
    };
  }

  return context;
}
