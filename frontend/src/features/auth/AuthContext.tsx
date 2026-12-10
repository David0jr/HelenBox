import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { User } from '../../shared/types';
import type { AuthContextValue, LoginCredentials } from './types';
import { generateMockJWT, decodeAndValidateJWT } from './jwt';
import { authStorage } from './authStorage';
import { resolveMockUser } from './mockAccounts';
import { getSupabaseBrowserClient, isSupabaseAuthConfigured } from '../../shared/api/supabaseBrowserClient';

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [lastSimulatedCode, setLastSimulatedCode] = useState<string | null>(null);

  // Initialize auth from Supabase session (when configured) or local storage fallback
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (supabase && isSupabaseAuthConfigured) {
      let mounted = true;
      const syncSession = async () => {
        const { data } = await supabase.auth.getSession();
        if (!mounted) return;
        const session = data.session;
        if (session?.user) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('name, email, role, avatar_url, active')
            .eq('id', session.user.id)
            .maybeSingle();
          if (!mounted) return;
          const mapped: User = {
            id: session.user.id,
            name: profile?.name || (session.user.user_metadata?.name as string) || session.user.email || 'Operador',
            email: profile?.email || session.user.email || '',
            role: profile?.role === 'ADMIN' ? 'ADMIN' : 'OPERATOR',
            active: profile?.active !== false,
            avatar_url: profile?.avatar_url || undefined,
          };
          setToken(session.access_token);
          setUser(mapped);
        }
        setIsLoading(false);
      };
      syncSession();

      const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!session?.user) {
          setToken(null);
          setUser(null);
        } else {
          setToken(session.access_token);
        }
      });

      return () => {
        mounted = false;
        sub.subscription.unsubscribe();
      };
    }

    const storedToken = authStorage.getToken();
    const storedUser = authStorage.getUser();

    if (storedToken) {
      const validation = decodeAndValidateJWT(storedToken);
      if (validation.valid && validation.payload) {
        setToken(storedToken);
        if (storedUser) {
          setUser(storedUser);
        } else {
          setUser({
            id: validation.payload.sub,
            name: validation.payload.name,
            email: validation.payload.email,
            role: validation.payload.role,
            active: true,
            avatar_url: validation.payload.avatar_url,
          });
        }
      } else {
        authStorage.clear();
        setToken(null);
        setUser(null);
      }
    }
    setIsLoading(false);
  }, []);

  const login = useCallback(async ({ email, password, rememberMe = true }: LoginCredentials) => {
    setIsLoading(true);

    if (!email || !password) {
      setIsLoading(false);
      throw new Error('Informe o e-mail e a senha.');
    }

    const supabase = getSupabaseBrowserClient();
    if (supabase && isSupabaseAuthConfigured) {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error || !data.session || !data.user) {
        setIsLoading(false);
        throw new Error(error?.message || 'E-mail ou senha inválidos.');
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('name, email, role, avatar_url, active')
        .eq('id', data.user.id)
        .maybeSingle();

      const resolvedUser: User = {
        id: data.user.id,
        name: profile?.name || (data.user.user_metadata?.name as string) || email.split('@')[0],
        email: profile?.email || data.user.email || email,
        role: profile?.role === 'ADMIN' ? 'ADMIN' : 'OPERATOR',
        active: profile?.active !== false,
        avatar_url: profile?.avatar_url || undefined,
      };
      setToken(data.session.access_token);
      setUser(resolvedUser);
      setIsLoading(false);
      return;
    }

    // Local fallback when Supabase env vars are not configured
    await new Promise((resolve) => setTimeout(resolve, 250));
    const resolvedUser = resolveMockUser(email);
    const mockToken = generateMockJWT(resolvedUser);

    authStorage.setToken(mockToken, rememberMe);
    authStorage.setUser(resolvedUser, rememberMe);

    setToken(mockToken);
    setUser(resolvedUser);
    setIsLoading(false);
  }, []);

  const loginWithUser = useCallback((userToLogin: User, rememberMe = true) => {
    const mockToken = generateMockJWT(userToLogin);
    authStorage.setToken(mockToken, rememberMe);
    authStorage.setUser(userToLogin, rememberMe);
    setToken(mockToken);
    setUser(userToLogin);
  }, []);

  const logout = useCallback(() => {
    const supabase = getSupabaseBrowserClient();
    if (supabase && isSupabaseAuthConfigured) {
      supabase.auth.signOut().catch(() => {});
    }
    authStorage.clear();
    setToken(null);
    setUser(null);
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      return {
        success: false,
        message: 'Por favor, insira um formato de e-mail válido.',
      };
    }

    // Generate random 6-digit mock code (e.g. "849201")
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    setLastSimulatedCode(code);

    // Save in session storage for verification step
    sessionStorage.setItem('helenbox_reset_code', code);
    sessionStorage.setItem('helenbox_reset_email', email);

    // Simulated network delay
    await new Promise((resolve) => setTimeout(resolve, 400));

    return {
      success: true,
      message: `Código de verificação enviado para ${email}.`,
      resetCode: code,
    };
  }, []);

  const resetPasswordWithCode = useCallback(async (codeOrToken: string, newPassword: string) => {
    if (!newPassword || newPassword.length < 4) {
      return {
        success: false,
        message: 'A nova senha deve possuir pelo menos 4 caracteres.',
      };
    }

    const savedCode = sessionStorage.getItem('helenbox_reset_code') || '123456';
    const cleanInput = codeOrToken.trim().replace('#', '').replace('HB-', '');

    // Allow mock code match or master demo code "123456"
    if (cleanInput !== savedCode && cleanInput !== '123456') {
      return {
        success: false,
        message: 'Código de verificação incorreto ou expirado.',
      };
    }

    // Clean session
    sessionStorage.removeItem('helenbox_reset_code');

    await new Promise((resolve) => setTimeout(resolve, 400));

    return {
      success: true,
      message: 'Senha alterada com sucesso! Você já pode fazer login com as novas credenciais.',
    };
  }, []);

  const updateUserProfile = useCallback((updates: Partial<User>) => {
    setUser((prev) => {
      if (!prev) return null;
      const updated = { ...prev, ...updates };
      authStorage.setUser(updated, authStorage.isRemembered());
      return updated;
    });
  }, []);

  const isAuthenticated = Boolean(user && token);

  const value: AuthContextValue = {
    user,
    token,
    isAuthenticated,
    isLoading,
    login,
    loginWithUser,
    logout,
    requestPasswordReset,
    resetPasswordWithCode,
    updateUserProfile,
    lastSimulatedCode,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
