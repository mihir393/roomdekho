import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, refreshSession, setAccessToken, onSessionExpired } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    refreshSession().then((s) => setUser(s.user)).catch(() => setUser(null)).finally(() => setReady(true));
    return onSessionExpired(() => setUser(null));
  }, []);

  const apply = useCallback((session) => {
    setAccessToken(session.accessToken);
    setUser(session.user);
    qc.clear();
    return session.user;
  }, [qc]);

  const value = useMemo(() => ({
    user, ready,
    setUser,
    login: async (email, password, { admin = false } = {}) => apply(await api(admin ? '/admin/auth/login' : '/auth/login', { method: 'POST', body: { email, password } })),
    register: async (data) => apply(await api('/auth/register', { method: 'POST', body: data })),
    registerOwner: async (data) => apply(await api('/auth/register-owner', { method: 'POST', body: data })),
    logout: async () => {
      await api('/auth/logout', { method: 'POST' }).catch(() => {});
      setAccessToken(null);
      setUser(null);
      qc.clear();
    },
    reloadUser: async () => { const { user: u } = await api('/auth/me'); setUser(u); return u; },
  }), [user, ready, apply, qc]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
