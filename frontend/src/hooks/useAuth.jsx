import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [activeBusiness, setActiveBusiness] = useState(null);
  const [agentRuntime, setAgentRuntime] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    const token = localStorage.getItem('paisaproof_token');
    if (!token) {
      setUser(null);
      setActiveBusiness(null);
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
      setActiveBusiness(data.activeBusiness);
      setAgentRuntime(data.agentRuntime);
      if (data.activeBusiness?.id) {
        localStorage.setItem('paisaproof_business_id', data.activeBusiness.id);
      }
    } catch {
      localStorage.removeItem('paisaproof_token');
      localStorage.removeItem('paisaproof_business_id');
      setUser(null);
      setActiveBusiness(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem('paisaproof_token', data.token);
    if (data.user.memberships?.[0]?.businessId) {
      localStorage.setItem('paisaproof_business_id', data.user.memberships[0].businessId);
    }
    await refreshMe();
    return data;
  };

  const register = async (payload) => {
    const { data } = await api.post('/auth/register', payload);
    localStorage.setItem('paisaproof_token', data.token);
    if (data.user.memberships?.[0]?.businessId) {
      localStorage.setItem('paisaproof_business_id', data.user.memberships[0].businessId);
    }
    await refreshMe();
    return data;
  };

  const logout = () => {
    localStorage.removeItem('paisaproof_token');
    localStorage.removeItem('paisaproof_business_id');
    setUser(null);
    setActiveBusiness(null);
  };

  const switchBusiness = async (businessId) => {
    localStorage.setItem('paisaproof_business_id', businessId);
    await refreshMe();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        activeBusiness,
        agentRuntime,
        loading,
        login,
        register,
        logout,
        refreshMe,
        switchBusiness,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
