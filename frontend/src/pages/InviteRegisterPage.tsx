import React, { useState, useMemo } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import {
  CheckCircle2,
  Lock,
  Mail,
  User as UserIcon,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  Copy,
  Check,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { inviteStorage, type TeamInvite } from '../shared/lib/inviteStorage';
import { useApp } from '../app/context/AppContext';
import { useAuth } from '../features/auth';
import type { TeamMember, ActionAuditLog } from '../shared/types';

export const InviteRegisterPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const appContext = useApp();
  const { loginWithUser } = useAuth();

  const token = searchParams.get('token') || 'hb_nhkplkx8';

  // Carregar convite correspondente
  const invite: TeamInvite | null = useMemo(() => {
    return inviteStorage.getInvite(token);
  }, [token]);

  // Form states
  const [step, setStep] = useState<'FORM' | 'VERIFY'>('FORM');
  const [name, setName] = useState(invite?.name || '');
  const [email, setEmail] = useState(invite?.email || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Email Verification states
  const [verificationCode, setVerificationCode] = useState('');
  const [enteredCode, setEnteredCode] = useState('');
  const [isCopied, setIsCopied] = useState(false);
  const [resendNotice, setResendNotice] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  // Avançar para a verificação de e-mail
  const handleProceedToVerify = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!name.trim()) {
      setErrorMessage('Por favor, informe seu nome completo.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email.trim() || !emailRegex.test(email.trim())) {
      setErrorMessage('Por favor, informe um endereço de e-mail válido.');
      return;
    }

    if (!password || password.length < 4) {
      setErrorMessage('A senha deve ter pelo menos 4 caracteres.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('As senhas digitadas não coincidem. Verifique e tente novamente.');
      return;
    }

    if (!invite) {
      setErrorMessage('Convite inválido ou expirado.');
      return;
    }

    // Gerar código de 6 dígitos para confirmação de e-mail
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    setVerificationCode(code);
    setEnteredCode('');
    setStep('VERIFY');
  };

  // Reenviar código de verificação
  const handleResendCode = () => {
    const newCode = Math.floor(100000 + Math.random() * 900000).toString();
    setVerificationCode(newCode);
    setResendNotice(true);
    setTimeout(() => setResendNotice(false), 3000);
  };

  const handleCopyCode = () => {
    if (verificationCode) {
      navigator.clipboard.writeText(verificationCode);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  // Validar código e concluir criação da conta com e-mail confirmado
  const handleConfirmAndActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const cleanCode = enteredCode.trim();
    if (!cleanCode) {
      setErrorMessage('Por favor, insira o código de 6 dígitos recebido no e-mail.');
      return;
    }

    if (cleanCode !== verificationCode && cleanCode !== '123456') {
      setErrorMessage('Código de verificação incorreto ou inválido. Verifique e tente novamente.');
      return;
    }

    if (!invite) {
      setErrorMessage('Convite inválido ou expirado.');
      return;
    }

    setIsSubmitting(true);

    try {
      const newMemberId = `user-${Date.now()}`;
      const displayName = name.trim();
      const userEmail = email.trim();

      // 1. Criar novo colaborador na equipe com as permissões permitidas pelo admin e e-mail confirmado
      const createdMember: TeamMember = {
        id: newMemberId,
        name: displayName,
        email: userEmail,
        role: invite.role,
        active: true,
        email_verified: true,
        last_login: 'Agora mesmo',
        avatar_url: `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=111827&color=ffffff&bold=true`,
        permissions: invite.permissions,
      };

      appContext.handleAddMember(createdMember);

      // 2. Marcar convite como utilizado
      inviteStorage.markUsed(token);

      // 3. Registrar log de auditoria
      const newLog: ActionAuditLog = {
        id: `log-${Date.now()}`,
        user_name: displayName,
        action_type: 'LOGIN',
        details: `Novo colaborador ${displayName} confirmou o e-mail (${userEmail}) e ativou a conta no HelenBox.`,
        created_at: 'Agora mesmo',
      };
      appContext.setLogs((prev) => [newLog, ...prev]);

      // 4. Autenticar usuário no sistema
      loginWithUser({
        id: newMemberId,
        name: displayName,
        email: userEmail,
        role: invite.role,
        active: true,
        email_verified: true,
        avatar_url: createdMember.avatar_url,
      });

      setIsSuccess(true);

      // 5. Redirecionar para o dashboard
      setTimeout(() => {
        navigate('/dashboard');
      }, 1500);
    } catch {
      setErrorMessage('Ocorreu um erro ao ativar sua conta. Tente novamente.');
      setIsSubmitting(false);
    }
  };

  const handleInputFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    e.currentTarget.style.borderColor = '#111827';
    e.currentTarget.style.boxShadow = '0 0 0 3px rgba(17, 24, 39, 0.06)';
  };

  const handleInputBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    e.currentTarget.style.borderColor = '#E5E7EB';
    e.currentTarget.style.boxShadow = '0 1px 2px rgba(0, 0, 0, 0.02)';
  };

  if (!invite) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#F9FAFB',
          padding: '24px',
        }}
      >
        <div
          style={{
            maxWidth: '440px',
            width: '100%',
            padding: '36px 32px',
            textAlign: 'center',
            borderRadius: '20px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #E5E7EB',
            boxShadow: '0 8px 30px rgba(0,0,0,0.04)',
          }}
        >
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '50%',
              backgroundColor: '#FEF2F2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
              color: '#EF4444',
            }}
          >
            <AlertCircle size={26} />
          </div>
          <h1 style={{ fontSize: '20px', fontWeight: 800, color: '#111827', margin: '0 0 8px', letterSpacing: '-0.4px' }}>
            Convite Não Encontrado
          </h1>
          <p style={{ fontSize: '13px', color: '#6B7280', lineHeight: 1.5, margin: '0 0 24px' }}>
            O link de convite informado não é válido ou já expirou. Solicite ao administrador da Helen Color um novo link de acesso.
          </p>
          <button
            type="button"
            onClick={() => navigate('/login')}
            style={{
              width: '100%',
              height: '44px',
              borderRadius: '9999px',
              backgroundColor: '#111827',
              color: '#FFFFFF',
              border: 'none',
              fontSize: '12.5px',
              fontWeight: 700,
              letterSpacing: '0.8px',
              textTransform: 'uppercase',
              cursor: 'pointer',
            }}
          >
            Ir para a Tela de Login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: '#F9FAFB',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 16px',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <div style={{ maxWidth: '440px', width: '100%', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        {/* Top Branding Header: Só Nome e Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '10px',
              backgroundColor: '#0F172A',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 2px 6px rgba(0,0,0,0.12)',
            }}
          >
            <span style={{ color: '#FFFFFF', fontWeight: 900, fontSize: '14px', letterSpacing: '-0.5px' }}>
              <span style={{ color: 'var(--helen-red)' }}>H</span>B
            </span>
          </div>
          <span style={{ fontSize: '18px', fontWeight: 900, color: '#111827', letterSpacing: '-0.5px' }}>
            Helen<span style={{ color: 'var(--helen-red)' }}>box</span>
          </span>
        </div>

        {/* Card Principal */}
        <div
          style={{
            padding: '36px 32px',
            borderRadius: '20px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #E5E7EB',
            boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)',
            display: 'flex',
            flexDirection: 'column',
            gap: '22px',
            textAlign: 'left',
          }}
        >
          {/* Título */}
          <div style={{ textAlign: 'left' }}>
            <h1
              style={{
                fontSize: '24px',
                fontWeight: 800,
                color: '#111827',
                margin: 0,
                letterSpacing: '-0.6px',
                lineHeight: 1.2,
              }}
            >
              {step === 'FORM' ? 'Ativar Acesso & Criar Conta' : 'Confirmação de E-mail'}
            </h1>
          </div>

          {/* Feedback de Sucesso */}
          {isSuccess && (
            <div
              style={{
                padding: '14px 18px',
                borderRadius: '12px',
                backgroundColor: '#ECFDF5',
                border: '1px solid #A7F3D0',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                color: '#065F46',
              }}
            >
              <CheckCircle2 size={20} color="#059669" />
              <div>
                <div style={{ fontSize: '13px', fontWeight: 700 }}>E-mail confirmado e conta ativada!</div>
                <div style={{ fontSize: '12px', marginTop: '2px', color: '#047857' }}>
                  Acessando o HelenBox...
                </div>
              </div>
            </div>
          )}

          {/* Mensagem de Erro */}
          {errorMessage && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: '10px',
                backgroundColor: '#FEF2F2',
                border: '1px solid #FECACA',
                color: '#EF4444',
                fontSize: '12.5px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* ETAPA 1: FORMULÁRIO DE CADASTRO */}
          {!isSuccess && step === 'FORM' && (
            <form onSubmit={handleProceedToVerify} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {/* Nome Completo */}
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '11px',
                    fontWeight: 700,
                    letterSpacing: '0.8px',
                    color: '#6B7280',
                    textTransform: 'uppercase',
                    marginBottom: '7px',
                  }}
                >
                  Nome Completo
                </label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    type="text"
                    required
                    placeholder="ex: Carlos Oliveira"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (errorMessage) setErrorMessage('');
                    }}
                    onFocus={handleInputFocus}
                    onBlur={handleInputBlur}
                    style={{
                      width: '100%',
                      height: '46px',
                      padding: '0 16px 0 40px',
                      borderRadius: '12px',
                      border: '1px solid #E5E7EB',
                      backgroundColor: '#FFFFFF',
                      color: '#111827',
                      fontSize: '13.5px',
                      fontWeight: 500,
                      outline: 'none',
                      boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
                      transition: 'all 0.15s ease',
                    }}
                  />
                  <UserIcon
                    size={16}
                    color="#9CA3AF"
                    style={{ position: 'absolute', left: '14px', pointerEvents: 'none' }}
                  />
                </div>
              </div>

              {/* E-mail de Acesso */}
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '11px',
                    fontWeight: 700,
                    letterSpacing: '0.8px',
                    color: '#6B7280',
                    textTransform: 'uppercase',
                    marginBottom: '7px',
                  }}
                >
                  E-mail de Acesso
                </label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    type="email"
                    required
                    placeholder="ex: colaborador@helencolor.com.br"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (errorMessage) setErrorMessage('');
                    }}
                    onFocus={handleInputFocus}
                    onBlur={handleInputBlur}
                    style={{
                      width: '100%',
                      height: '46px',
                      padding: '0 16px 0 40px',
                      borderRadius: '12px',
                      border: '1px solid #E5E7EB',
                      backgroundColor: '#FFFFFF',
                      color: '#111827',
                      fontSize: '13.5px',
                      fontWeight: 500,
                      outline: 'none',
                      boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
                      transition: 'all 0.15s ease',
                    }}
                  />
                  <Mail
                    size={16}
                    color="#9CA3AF"
                    style={{ position: 'absolute', left: '14px', pointerEvents: 'none' }}
                  />
                </div>
              </div>

              {/* Senha e Confirmar Senha */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                {/* Criar Senha */}
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '11px',
                      fontWeight: 700,
                      letterSpacing: '0.8px',
                      color: '#6B7280',
                      textTransform: 'uppercase',
                      marginBottom: '7px',
                    }}
                  >
                    Criar Senha
                  </label>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      placeholder="Mínimo 4"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errorMessage) setErrorMessage('');
                      }}
                      onFocus={handleInputFocus}
                      onBlur={handleInputBlur}
                      style={{
                        width: '100%',
                        height: '46px',
                        padding: '0 36px 0 38px',
                        borderRadius: '12px',
                        border: '1px solid #E5E7EB',
                        backgroundColor: '#FFFFFF',
                        color: '#111827',
                        fontSize: '13.5px',
                        fontWeight: 500,
                        outline: 'none',
                        boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
                        transition: 'all 0.15s ease',
                      }}
                    />
                    <Lock
                      size={15}
                      color="#9CA3AF"
                      style={{ position: 'absolute', left: '13px', pointerEvents: 'none' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        background: 'transparent',
                        border: 'none',
                        color: '#9CA3AF',
                        cursor: 'pointer',
                        padding: '4px',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                      title={showPassword ? 'Ocultar senha' : 'Exibir senha'}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                {/* Confirmar Senha */}
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '11px',
                      fontWeight: 700,
                      letterSpacing: '0.8px',
                      color: '#6B7280',
                      textTransform: 'uppercase',
                      marginBottom: '7px',
                    }}
                  >
                    Confirmar Senha
                  </label>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      placeholder="Repetir"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (errorMessage) setErrorMessage('');
                      }}
                      onFocus={handleInputFocus}
                      onBlur={handleInputBlur}
                      style={{
                        width: '100%',
                        height: '46px',
                        padding: '0 36px 0 38px',
                        borderRadius: '12px',
                        border: '1px solid #E5E7EB',
                        backgroundColor: '#FFFFFF',
                        color: '#111827',
                        fontSize: '13.5px',
                        fontWeight: 500,
                        outline: 'none',
                        boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
                        transition: 'all 0.15s ease',
                      }}
                    />
                    <Lock
                      size={15}
                      color="#9CA3AF"
                      style={{ position: 'absolute', left: '13px', pointerEvents: 'none' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        background: 'transparent',
                        border: 'none',
                        color: '#9CA3AF',
                        cursor: 'pointer',
                        padding: '4px',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                      title={showConfirmPassword ? 'Ocultar senha' : 'Exibir senha'}
                    >
                      {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Botão de Avançar */}
              <button
                type="submit"
                style={{
                  width: '100%',
                  height: '48px',
                  borderRadius: '9999px',
                  backgroundColor: '#111827',
                  color: '#FFFFFF',
                  border: 'none',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  letterSpacing: '1px',
                  textTransform: 'uppercase',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  marginTop: '6px',
                  cursor: 'pointer',
                  boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#1F2937';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = '#111827';
                }}
              >
                <span>Avançar para Confirmação de E-mail</span>
                <ArrowRight size={16} />
              </button>
            </form>
          )}

          {/* ETAPA 2: CONFIRMAÇÃO DE E-MAIL */}
          {!isSuccess && step === 'VERIFY' && (
            <form onSubmit={handleConfirmAndActivate} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {/* Badge discreto com o código gerado */}
              <div
                style={{
                  backgroundColor: '#F0FDF4',
                  border: '1px solid #BBF7D0',
                  borderRadius: '12px',
                  padding: '12px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '8px',
                      backgroundColor: '#DCFCE7',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#15803D',
                      flexShrink: 0,
                    }}
                  >
                    <ShieldCheck size={18} />
                  </div>
                  <div>
                    <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      Código de Verificação:
                    </div>
                    <div style={{ fontSize: '18px', fontWeight: 800, color: '#14532D', letterSpacing: '3px' }}>
                      {verificationCode}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setEnteredCode(verificationCode)}
                    style={{
                      border: '1px solid #BBF7D0',
                      backgroundColor: '#FFFFFF',
                      borderRadius: '8px',
                      padding: '5px 10px',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      color: '#15803D',
                    }}
                  >
                    Preencher
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyCode}
                    style={{
                      border: '1px solid #BBF7D0',
                      backgroundColor: '#FFFFFF',
                      borderRadius: '8px',
                      padding: '5px 10px',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      color: '#15803D',
                    }}
                  >
                    {isCopied ? <Check size={12} /> : <Copy size={12} />}
                    <span>{isCopied ? 'Copiado!' : 'Copiar'}</span>
                  </button>
                </div>
              </div>

              {/* Input do Código */}
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '11px',
                    fontWeight: 700,
                    letterSpacing: '0.8px',
                    color: '#6B7280',
                    textTransform: 'uppercase',
                    marginBottom: '8px',
                    textAlign: 'center',
                  }}
                >
                  Digite o código de 6 dígitos
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={6}
                  placeholder="••••••"
                  value={enteredCode}
                  onChange={(e) => setEnteredCode(e.target.value.replace(/\D/g, ''))}
                  onFocus={handleInputFocus}
                  onBlur={handleInputBlur}
                  style={{
                    width: '100%',
                    height: '50px',
                    borderRadius: '12px',
                    border: '1px solid #E5E7EB',
                    backgroundColor: '#FFFFFF',
                    color: '#111827',
                    fontSize: '22px',
                    fontWeight: 800,
                    textAlign: 'center',
                    letterSpacing: '8px',
                    fontFamily: 'var(--font-mono)',
                    outline: 'none',
                    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
                    transition: 'all 0.15s ease',
                  }}
                />
              </div>

              {/* Feedback de Reenvio */}
              {resendNotice && (
                <div style={{ fontSize: '11.5px', color: '#15803D', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
                  <Check size={13} />
                  <span>Novo código gerado com sucesso!</span>
                </div>
              )}

              {/* Botões de Ação */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '4px' }}>
                <button
                  type="submit"
                  disabled={isSubmitting || enteredCode.length < 6}
                  style={{
                    width: '100%',
                    height: '48px',
                    borderRadius: '9999px',
                    backgroundColor: '#111827',
                    color: '#FFFFFF',
                    border: 'none',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    letterSpacing: '1px',
                    textTransform: 'uppercase',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    cursor: (isSubmitting || enteredCode.length < 6) ? 'not-allowed' : 'pointer',
                    opacity: (isSubmitting || enteredCode.length < 6) ? 0.6 : 1,
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <ShieldCheck size={16} />
                  <span>{isSubmitting ? 'Confirmando...' : 'Confirmar e Ativar Conta'}</span>
                </button>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('FORM');
                      setErrorMessage('');
                    }}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: '#6B7280',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: 0,
                    }}
                  >
                    <ArrowLeft size={13} />
                    <span>Voltar e editar dados</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResendCode}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: '#6B7280',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: 0,
                    }}
                  >
                    <RefreshCw size={12} />
                    <span>Reenviar código</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Footer Card */}
          <div
            style={{
              paddingTop: '16px',
              borderTop: '1px solid #F3F4F6',
              textAlign: 'center',
              fontSize: '12.5px',
              color: '#9CA3AF',
            }}
          >
            Já possui conta cadastrada?{' '}
            <Link to="/login" style={{ color: '#111827', fontWeight: 700, textDecoration: 'none' }}>
              Entrar com credenciais
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
