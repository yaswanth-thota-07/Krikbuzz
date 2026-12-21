import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api/http.js';
import { AuthDialog } from '../components/AuthDialog.jsx';

const KEY = 'krikbuzz-session';
const AuthContext = createContext(null);

// Storage can be blocked, for example in private windows. Then a login lasts until reload.
function readSession() {
  try {
    return JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}
function saveSession(session) {
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session));
    else localStorage.removeItem(KEY);
  } catch {
    // Nothing to do: the session still works in memory.
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(readSession);
  const [asking, setAsking] = useState(false);

  const change = useCallback((next) => {
    saveSession(next);
    setSession(next);
  }, []);

  // Calls the API as this fan. An expired login is cleared, so the page asks again.
  const token = session?.token;
  const call = useCallback(
    async (path, options) => {
      try {
        return await api(path, { ...options, token });
      } catch (err) {
        if (err.status === 401 && token) change(null);
        throw err;
      }
    },
    [token, change],
  );

  useEffect(() => {
    if (token) call('/auth/me').catch(() => {});
  }, [token, call]);

  const value = useMemo(
    () => ({
      user: session?.user ?? null,
      call,
      logOut: () => change(null),
      askToLogIn: () => setAsking(true),
    }),
    [session, call, change],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      {asking && <AuthDialog onDone={change} onClose={() => setAsking(false)} />}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
