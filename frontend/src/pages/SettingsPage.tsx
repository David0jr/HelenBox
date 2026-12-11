import React, { useState, useRef } from 'react';
import {
  Lock,
  Bell,
  Moon,
  Sun,
  Check,
  Eye,
  EyeOff,
  User as UserIcon,
  Camera,
  Database,
  RefreshCw,
  UploadCloud,
} from 'lucide-react';
import type { User } from '../shared/types';
import { useAuth } from '../features/auth';
import { useApp } from '../app/context/AppContext';
import { BackButton } from '../shared/ui/BackButton';
import { useViewport } from '../shared/hooks/useViewport';
import { getSupabaseBrowserClient, isSupabaseAuthConfigured } from '../shared/api/supabaseBrowserClient';

interface SettingsPageProps {
  currentUser?: User;
  onUpdateUser?: (updated: Partial<User>) => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onGoBack?: () => void;
}

interface CorporateProfile {
  responsibleName: string;
  email: string;
  phone: string;
  avatarUrl: string;
}

const STORAGE_KEY = 'helenbox_corporate_settings';

const DEFAULT_PROFILE: CorporateProfile = {
  responsibleName: 'David Junior',
  email: 'oficialactos@gmail.com',
  phone: '+5514996665847',
  avatarUrl: '', // vazio = renderiza avatar ACTOS estilizado
};

export const SettingsPage: React.FC<SettingsPageProps> = ({
  currentUser: propUser,
  onUpdateUser: propOnUpdateUser,
  theme: propTheme,
  onToggleTheme: propOnToggleTheme,
  onGoBack,
}) => {
  const { user: authUser, updateUserProfile } = useAuth();
  const appContext = useApp();
  const { isMobile } = useViewport();

  const currentUser: User = propUser || authUser || {
    id: 'user-admin',
    name: 'David Junior',
    email: 'oficialactos@gmail.com',
    role: 'ADMIN',
    active: true,
  };

  const onUpdateUser = propOnUpdateUser || updateUserProfile;
  const theme = propTheme || appContext.theme;
  const onToggleTheme = propOnToggleTheme || appContext.toggleTheme;

  // Profile state (prioriza dados reais do Supabase Auth quando conectado)
  const [profile, setProfile] = useState<CorporateProfile>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_PROFILE,
          ...parsed,
          responsibleName: authUser?.name || parsed.responsibleName || DEFAULT_PROFILE.responsibleName,
          email: authUser?.email || parsed.email || DEFAULT_PROFILE.email,
        };
      }
    } catch {
      // fallback
    }
    return {
      ...DEFAULT_PROFILE,
      responsibleName: authUser?.name || DEFAULT_PROFILE.responsibleName,
      email: authUser?.email || DEFAULT_PROFILE.email,
    };
  });

  // Password State
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Alerts State
  const [beepEnabled, setBeepEnabled] = useState(true);
  const [criticalStockAlert, setCriticalStockAlert] = useState(true);
  const [webhooksActive, setWebhooksActive] = useState(false);

  // Status feedback
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [syncFeedback, setSyncFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isMigratingLocal, setIsMigratingLocal] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const handleTestBackendConnection = async () => {
    setSyncFeedback(null);
    const ok = await appContext.refreshFromBackend();
    if (ok) {
      setSyncFeedback({
        type: 'success',
        text: 'Conexão com o servidor confirmada e dados atualizados.',
      });
    } else {
      setSyncFeedback({
        type: 'error',
        text: appContext.backendUrl
          ? 'Não foi possível alcançar o servidor. Os dados locais deste aparelho continuam preservados.'
          : 'Modo local ativo. Configure VITE_API_URL para conectar ao servidor.',
      });
    }
  };

  const handleSyncPhoneDataToDatabase = async () => {
    setSyncFeedback(null);
    setIsMigratingLocal(true);
    try {
      const summary = await appContext.syncLocalPhoneDataToBackend();
      setSyncFeedback({
        type: 'success',
        text: `Sincronizado com sucesso: ${summary.warehousesSynced} galpões, ${summary.floorsSynced} pisos, ${summary.aislesSynced} ruas e ${summary.barcodesLinked} códigos de barras enviados para o banco.`,
      });
    } catch (err) {
      setSyncFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao sincronizar dados locais.',
      });
    } finally {
      setIsMigratingLocal(false);
    }
  };

  // Salvar tudo em uma ação unificada (incluindo troca real de senha no Supabase Auth)
  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    // Validar senha caso tenha sido preenchida
    if (newPassword) {
      if (newPassword.length < 6) {
        setErrorMessage('A nova senha deve ter pelo menos 6 caracteres.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setErrorMessage('As senhas digitadas não coincidem.');
        return;
      }
    }

    try {
      if (newPassword && isSupabaseAuthConfigured) {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          const { error } = await sb.auth.updateUser({ password: newPassword });
          if (error) {
            setErrorMessage(`Erro ao atualizar senha no Supabase: ${error.message}`);
            return;
          }
        }
      }

      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
      onUpdateUser({
        name: profile.responsibleName,
        email: profile.email,
        avatar_url: profile.avatarUrl,
      });

      setNewPassword('');
      setConfirmPassword('');
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error('Erro ao salvar ajustes', err);
      setErrorMessage('Ocorreu um erro ao salvar as configurações.');
    }
  };

  // Reverter alterações
  const handleCancel = () => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        setProfile({ ...DEFAULT_PROFILE, ...JSON.parse(saved) });
      } else {
        setProfile(DEFAULT_PROFILE);
      }
    } catch {
      setProfile(DEFAULT_PROFILE);
    }
    setNewPassword('');
    setConfirmPassword('');
    setErrorMessage('');
  };

  // Alterar foto acessando a galeria ou câmera do dispositivo
  const handleChangePhoto = () => {
    photoInputRef.current?.click();
  };

  // Processa e otimiza imagem selecionada da galeria/câmera (crop quadrado 256x256 leve para localStorage)
  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMessage('');
    if (!file.type.startsWith('image/')) {
      setErrorMessage('Por favor, selecione um arquivo de imagem válido (JPG, PNG ou WebP).');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const targetSize = 256;
          const canvas = document.createElement('canvas');
          canvas.width = targetSize;
          canvas.height = targetSize;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;

          // Center square crop so portrait/landscape camera photos fit cleanly in circular avatar
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;

          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.85);

          const nextProfile = { ...profile, avatarUrl: compressedDataUrl };
          setProfile(nextProfile);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(nextProfile));
          } catch {
            // ignore quota warning
          }
          onUpdateUser({ avatar_url: compressedDataUrl });
          setSaveSuccess(true);
          setTimeout(() => setSaveSuccess(false), 2500);
        } catch {
          setErrorMessage('Não foi possível processar a imagem selecionada.');
        }
      };
      img.onerror = () => {
        setErrorMessage('Não foi possível ler a imagem selecionada.');
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Excluir foto
  const handleDeletePhoto = () => {
    const nextProfile = { ...profile, avatarUrl: '' };
    setProfile(nextProfile);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextProfile));
    } catch {
      // ignore
    }
    onUpdateUser({ avatar_url: '' });
  };

  // Renderizador do Avatar ACTOS fiel ao padrão do sistema
  const renderAvatar = (size = 64, fontSize = 15) => {
    if (profile.avatarUrl) {
      return (
        <img
          src={profile.avatarUrl}
          alt={profile.responsibleName}
          style={{
            width: `${size}px`,
            height: `${size}px`,
            borderRadius: '50%',
            objectFit: 'cover',
            border: '1px solid var(--border-light)',
            flexShrink: 0,
          }}
        />
      );
    }

    return (
      <div
        style={{
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: '50%',
          background: 'radial-gradient(circle at 40% 40%, #2b3d42 0%, #172428 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: 'inset 0 1px 3px rgba(255,255,255,0.15), 0 2px 6px rgba(0,0,0,0.12)',
          border: '1px solid #3a4f55',
          flexShrink: 0,
          userSelect: 'none',
        }}
      >
        <span
          style={{
            fontFamily: 'var(--font-sans)',
            fontSize: `${fontSize}px`,
            fontWeight: 800,
            letterSpacing: '1px',
            background: 'linear-gradient(180deg, #f5d485 0%, #c49942 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            textShadow: '0 1px 2px rgba(0,0,0,0.4)',
          }}
        >
          ACTOS
        </span>
      </div>
    );
  };

  // Input padrão do sistema (limpo, moderno e profissional)
  const standardInputStyle: React.CSSProperties = {
    width: '100%',
    height: '42px',
    borderRadius: '10px',
    border: '1px solid var(--border-light)',
    backgroundColor: 'var(--bg-input)',
    color: 'var(--text-primary)',
    padding: '0 14px',
    fontSize: '13.5px',
    fontWeight: 500,
    outline: 'none',
    transition: 'border-color var(--transition-fast), box-shadow var(--transition-fast)',
  };

  const handleInputFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    e.currentTarget.style.borderColor = 'var(--helen-black)';
    e.currentTarget.style.boxShadow = '0 0 0 3px rgba(17, 24, 39, 0.06)';
  };

  const handleInputBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    e.currentTarget.style.borderColor = 'var(--border-light)';
    e.currentTarget.style.boxShadow = 'none';
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '24px',
        width: '100%',
        paddingBottom: '40px',
        textAlign: 'left',
      }}
    >
      {/* Header da Página (oculto no mobile pois a App Bar já mostra Configurações) */}
      {!isMobile && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {onGoBack && <BackButton onClick={onGoBack} />}
          <h1
            style={{
              fontSize: '20px',
              fontWeight: 600,
              color: 'var(--text-primary)',
              letterSpacing: '-0.025em',
              margin: 0,
            }}
          >
            Configurações
          </h1>
        </div>
      )}

      {/* Feedback de Sucesso */}
      {saveSuccess && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '10px',
            backgroundColor: 'var(--color-success-bg)',
            border: '1px solid var(--color-success-border)',
            color: '#065F46',
            fontSize: '13px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Check size={16} color="#059669" />
          <span>Configurações salvas com sucesso!</span>
        </div>
      )}

      {/* Feedback de Erro */}
      {errorMessage && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '10px',
            backgroundColor: 'var(--color-danger-bg)',
            border: '1px solid var(--color-danger-border)',
            color: 'var(--color-danger)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          {errorMessage}
        </div>
      )}

      {/* FORMULÁRIO PRINCIPAL INTEGRADO NA PÁGINA */}
      <form onSubmit={handleSaveAll} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(360px, 1fr))',
            gap: isMobile ? '14px' : '20px',
          }}
        >
          {/* COLUNA 1: PERFIL & SEGURANÇA */}
          <div
            className="card"
            style={{
              padding: isMobile ? '16px' : '24px',
              borderRadius: isMobile ? '12px' : '16px',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
            }}
          >
            {/* Bloco: Foto e Informações de Identificação */}
            <div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoFileChange}
                style={{ display: 'none' }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
                <button
                  type="button"
                  onClick={handleChangePhoto}
                  aria-label="Selecionar foto da galeria ou câmera"
                  style={{
                    position: 'relative',
                    padding: 0,
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    borderRadius: '50%',
                    flexShrink: 0,
                  }}
                >
                  {renderAvatar(64, 15)}
                  <span
                    style={{
                      position: 'absolute',
                      right: '-2px',
                      bottom: '-2px',
                      width: '24px',
                      height: '24px',
                      borderRadius: '50%',
                      backgroundColor: 'var(--helen-black)',
                      color: '#FFFFFF',
                      border: '2px solid var(--bg-card)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Camera size={12} />
                  </span>
                </button>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={handleChangePhoto}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 14px',
                        borderRadius: 'var(--radius-pill)',
                        backgroundColor: 'var(--bg-surface-hover)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-light)',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        transition: 'all var(--transition-fast)',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = 'var(--border-light)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = 'var(--bg-surface-hover)';
                      }}
                    >
                      <Camera size={13} />
                      <span>Alterar Foto</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDeletePhoto}
                      style={{
                        padding: '8px 14px',
                        borderRadius: 'var(--radius-pill)',
                        backgroundColor: 'var(--color-danger-bg)',
                        color: 'var(--color-danger)',
                        border: '1px solid var(--color-danger-border)',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        transition: 'all var(--transition-fast)',
                      }}
                    >
                      Excluir
                    </button>
                  </div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    Escolha da galeria ou tire uma foto
                  </span>
                </div>
              </div>
            </div>

            <div style={{ height: '1px', backgroundColor: 'var(--border-subtle)' }} />

            {/* Bloco: Dados Pessoais */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <UserIcon size={16} color="var(--text-primary)" />
                <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Dados do Usuário
                </span>
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    color: 'var(--text-secondary)',
                    marginBottom: '6px',
                    textTransform: 'uppercase',
                    letterSpacing: '0.4px',
                  }}
                >
                  E-mail de Acesso
                </label>
                <input
                  type="email"
                  required
                  value={profile.email}
                  onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                  style={standardInputStyle}
                  onFocus={handleInputFocus}
                  onBlur={handleInputBlur}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: 'var(--text-secondary)',
                      marginBottom: '6px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.4px',
                    }}
                  >
                    Nome do Responsável
                  </label>
                  <input
                    type="text"
                    required
                    value={profile.responsibleName}
                    onChange={(e) => setProfile({ ...profile, responsibleName: e.target.value })}
                    style={standardInputStyle}
                    onFocus={handleInputFocus}
                    onBlur={handleInputBlur}
                  />
                </div>

                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: 'var(--text-secondary)',
                      marginBottom: '6px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.4px',
                    }}
                  >
                    Telefone
                  </label>
                  <input
                    type="text"
                    required
                    value={profile.phone}
                    onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                    style={standardInputStyle}
                    onFocus={handleInputFocus}
                    onBlur={handleInputBlur}
                  />
                </div>
              </div>
            </div>

            <div style={{ height: '1px', backgroundColor: 'var(--border-subtle)' }} />

            {/* Bloco: Segurança & Senha (Limpo e sem textos desnecessários) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Lock size={16} color="var(--text-primary)" />
                <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Segurança
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: 'var(--text-secondary)',
                      marginBottom: '6px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.4px',
                    }}
                  >
                    Nova Senha
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      placeholder="••••••••"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      style={{ ...standardInputStyle, paddingRight: '40px' }}
                      onFocus={handleInputFocus}
                      onBlur={handleInputBlur}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      style={{
                        position: 'absolute',
                        right: '12px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-muted)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        padding: 0,
                      }}
                      title={showPassword ? 'Ocultar' : 'Exibir'}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: 'var(--text-secondary)',
                      marginBottom: '6px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.4px',
                    }}
                  >
                    Confirmar Senha
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    style={standardInputStyle}
                    onFocus={handleInputFocus}
                    onBlur={handleInputBlur}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* COLUNA 2: PREFERÊNCIAS (ALERTAS & APARÊNCIA) */}
          <div
            className="card"
            style={{
              padding: '24px',
              borderRadius: '16px',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              display: 'flex',
              flexDirection: 'column',
              gap: '22px',
            }}
          >
            {/* Bloco: Alertas do Sistema */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Bell size={16} color="var(--text-primary)" />
                <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Alertas
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 0',
                    borderBottom: '1px solid var(--border-subtle)',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>
                    Bip sonoro do leitor
                  </span>
                  <input
                    type="checkbox"
                    checked={beepEnabled}
                    onChange={(e) => setBeepEnabled(e.target.checked)}
                    style={{ width: '18px', height: '18px', accentColor: 'var(--helen-black)', cursor: 'pointer' }}
                  />
                </label>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 0',
                    borderBottom: '1px solid var(--border-subtle)',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>
                    Alerta de estoque mínimo
                  </span>
                  <input
                    type="checkbox"
                    checked={criticalStockAlert}
                    onChange={(e) => setCriticalStockAlert(e.target.checked)}
                    style={{ width: '18px', height: '18px', accentColor: 'var(--helen-black)', cursor: 'pointer' }}
                  />
                </label>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 0',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>
                    Webhooks de integração
                  </span>
                  <input
                    type="checkbox"
                    checked={webhooksActive}
                    onChange={(e) => setWebhooksActive(e.target.checked)}
                    style={{ width: '18px', height: '18px', accentColor: 'var(--helen-black)', cursor: 'pointer' }}
                  />
                </label>
              </div>
            </div>

            <div style={{ height: '1px', backgroundColor: 'var(--border-subtle)' }} />

            {/* Bloco: Aparência Visual */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Moon size={16} color="var(--text-primary)" />
                <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Aparência
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => {
                    if (theme === 'dark' && onToggleTheme) onToggleTheme();
                  }}
                  style={{
                    height: '42px',
                    borderRadius: '10px',
                    border: theme === 'light' ? '2px solid var(--helen-black)' : '1px solid var(--border-light)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: '13px',
                    transition: 'all var(--transition-fast)',
                  }}
                >
                  <Sun size={16} color="#F59E0B" />
                  <span>Modo Claro</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (theme === 'light' && onToggleTheme) onToggleTheme();
                  }}
                  style={{
                    height: '42px',
                    borderRadius: '10px',
                    border: theme === 'dark' ? '2px solid #8B5CF6' : '1px solid var(--border-light)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: '13px',
                    transition: 'all var(--transition-fast)',
                  }}
                >
                  <Moon size={16} color="#8B5CF6" />
                  <span>Modo Escuro</span>
                </button>
              </div>
            </div>

            <div style={{ height: '1px', backgroundColor: 'var(--border-subtle)' }} />

            {/* Bloco: Servidor e Banco de Dados */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Database size={16} color="var(--text-primary)" />
                  <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Servidor e Banco de Dados
                  </span>
                </div>
                <span
                  style={{
                    fontSize: '11.5px',
                    fontWeight: 600,
                    color:
                      appContext.backendStatus === 'CONNECTED'
                        ? 'var(--text-primary)'
                        : 'var(--text-secondary)',
                    padding: '4px 10px',
                    borderRadius: '999px',
                    border: '1px solid var(--border-light)',
                    backgroundColor: 'var(--bg-surface)',
                  }}
                >
                  {appContext.backendStatus === 'CONNECTED'
                    ? 'Conectado'
                    : appContext.backendStatus === 'OFFLINE'
                    ? 'Offline'
                    : 'Modo Local'}
                </span>
              </div>

              {appContext.backendUrl && (
                <div
                  style={{
                    fontSize: '12px',
                    color: 'var(--text-muted)',
                    wordBreak: 'break-all',
                  }}
                >
                  {appContext.backendUrl}
                </div>
              )}

              {syncFeedback && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    backgroundColor: 'var(--bg-surface)',
                    color: syncFeedback.type === 'error' ? '#B91C1C' : 'var(--text-primary)',
                    fontSize: '12.5px',
                    fontWeight: 500,
                    lineHeight: 1.4,
                  }}
                >
                  {syncFeedback.text}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <button
                  type="button"
                  onClick={handleSyncPhoneDataToDatabase}
                  disabled={isMigratingLocal || appContext.backendStatus !== 'CONNECTED'}
                  style={{
                    height: '42px',
                    padding: '0 16px',
                    borderRadius: '10px',
                    border: 'none',
                    backgroundColor:
                      appContext.backendStatus === 'CONNECTED'
                        ? 'var(--helen-black)'
                        : 'var(--bg-surface)',
                    color:
                      appContext.backendStatus === 'CONNECTED'
                        ? '#FFFFFF'
                        : 'var(--text-muted)',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor:
                      isMigratingLocal || appContext.backendStatus !== 'CONNECTED'
                        ? 'not-allowed'
                        : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                  }}
                >
                  <UploadCloud size={15} />
                  <span>
                    {isMigratingLocal
                      ? 'Sincronizando aparelho...'
                      : 'Sincronizar dados deste aparelho'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleTestBackendConnection}
                  disabled={appContext.isSyncingBackend}
                  style={{
                    height: '38px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    cursor: appContext.isSyncingBackend ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                  }}
                >
                  <RefreshCw size={14} />
                  <span>{appContext.isSyncingBackend ? 'Verificando...' : 'Testar conexão'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* BARRA DE AÇÃO INFERIOR */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '12px',
            paddingTop: '8px',
          }}
        >
          <button
            type="button"
            onClick={handleCancel}
            style={{
              height: '42px',
              padding: '0 20px',
              borderRadius: 'var(--radius-pill)',
              border: '1px solid var(--border-light)',
              backgroundColor: 'var(--bg-card)',
              color: 'var(--text-secondary)',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all var(--transition-fast)',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--bg-surface-hover)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--bg-card)';
            }}
          >
            Cancelar
          </button>

          <button
            type="submit"
            style={{
              height: '42px',
              padding: '0 24px',
              borderRadius: 'var(--radius-pill)',
              backgroundColor: 'var(--helen-black)',
              color: '#FFFFFF',
              border: 'none',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
              transition: 'all var(--transition-fast)',
            }}
          >
            <Check size={16} />
            <span>Salvar Alterações</span>
          </button>
        </div>
      </form>
    </div>
  );
};
