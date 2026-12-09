import React, { useState, useMemo } from 'react';
import {
  Users,
  Plus,
  Search,
  ChevronDown,
  ChevronUp,
  Edit2,
  Trash2,
  Check,
  ArrowLeft,
  Mail,
  Link as LinkIcon,
  Copy,
} from 'lucide-react';
import type { TeamMember, ModulePermissions, UserRole } from '../shared/types';
import { useApp } from '../app/context/AppContext';
import { inviteStorage } from '../shared/lib/inviteStorage';
import { useViewport } from '../shared/hooks/useViewport';

interface TeamPermissionsPageProps {
  teamMembers?: TeamMember[];
  onUpdateMember?: (member: TeamMember) => void;
  onAddMember?: (newMember: TeamMember) => void;
  onGoBack?: () => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Proprietário',
  OPERATOR: 'Operador de Estoque',
  VIEWER: 'Visualizador / Vendas',
};

import { MODULE_SECTIONS, type FeatureItem } from '../shared/constants/permissionModules';

type PresetProfile = 'OPERATOR' | 'SALES' | 'ADMIN' | 'CUSTOM';

export const TeamPermissionsPage: React.FC<TeamPermissionsPageProps> = ({
  teamMembers: propTeamMembers,
  onUpdateMember: propOnUpdateMember,
  onAddMember: propOnAddMember,
  onGoBack,
}) => {
  const appContext = useApp();
  const { isMobile } = useViewport();
  const teamMembers = propTeamMembers || appContext.teamMembers;
  const onUpdateMember = propOnUpdateMember || appContext.handleUpdateMember;
  const onAddMember = propOnAddMember || appContext.handleAddMember;
  const onDeleteMember = appContext.handleDeleteMember;

  // Visualização: 'list' (tabela de colaboradores) ou 'form' (página Novo Colaborador / Editar)
  const [viewMode, setViewMode] = useState<'list' | 'form'>('list');

  // Filtro de busca textual e filtro de cargo da lista
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');

  // Colaborador em edição / exclusão
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [deletingMember, setDeletingMember] = useState<TeamMember | null>(null);

  // Estados do formulário de Novo Colaborador
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [activeProfile, setActiveProfile] = useState<PresetProfile>('OPERATOR');
  const [inviteLink, setInviteLink] = useState('');
  const [linkCopied, setLinkCopied] = useState(false);

  // Mapeamento de seções expandidas/recolhidas
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    dashboard: true,
    products: true,
    invoices: true,
    warehouse: true,
    picking: true,
    orders: true,
    logs: false,
  });

  // Permissões detalhadas por módulo
  const [formPermissions, setFormPermissions] = useState<Record<string, ModulePermissions>>({});

  // Preset Generator
  const getPresetPermissions = (profile: PresetProfile): Record<string, ModulePermissions> => {
    const res: Record<string, ModulePermissions> = {};

    if (profile === 'ADMIN') {
      MODULE_SECTIONS.forEach((m) => {
        res[m.key] = { view: true, create: true, edit_relocate: true, scan_picking: true, delete: true };
      });
    } else if (profile === 'OPERATOR') {
      MODULE_SECTIONS.forEach((m) => {
        if (m.key === 'warehouse' || m.key === 'picking' || m.key === 'products') {
          res[m.key] = { view: true, create: true, edit_relocate: true, scan_picking: true, delete: false };
        } else if (m.key === 'orders') {
          res[m.key] = { view: true, create: false, edit_relocate: false, scan_picking: false, delete: false };
        } else {
          res[m.key] = { view: false, create: false, edit_relocate: false, scan_picking: false, delete: false };
        }
      });
    } else if (profile === 'SALES') {
      MODULE_SECTIONS.forEach((m) => {
        if (m.key === 'dashboard' || m.key === 'products' || m.key === 'orders') {
          res[m.key] = { view: true, create: false, edit_relocate: false, scan_picking: false, delete: false };
        } else {
          res[m.key] = { view: false, create: false, edit_relocate: false, scan_picking: false, delete: false };
        }
      });
    } else {
      MODULE_SECTIONS.forEach((m) => {
        res[m.key] = { view: true, create: false, edit_relocate: false, scan_picking: false, delete: false };
      });
    }
    return res;
  };

  // Abrir página de criação de colaborador
  const openCreatePage = () => {
    setEditingMember(null);
    setFormName('');
    setFormEmail('');
    setActiveProfile('OPERATOR');
    setInviteLink('');
    setLinkCopied(false);
    setFormPermissions(getPresetPermissions('OPERATOR'));
    setViewMode('form');
  };

  // Abrir página de edição de colaborador
  const openEditPage = (member: TeamMember) => {
    setEditingMember(member);
    setFormName(member.name);
    setFormEmail(member.email);
    setInviteLink('');
    setLinkCopied(false);

    if (member.role === 'ADMIN') {
      setActiveProfile('ADMIN');
    } else if (member.role === 'OPERATOR') {
      setActiveProfile('OPERATOR');
    } else if (member.role === 'VIEWER') {
      setActiveProfile('SALES');
    } else {
      setActiveProfile('CUSTOM');
    }

    setFormPermissions(member.permissions || getPresetPermissions('OPERATOR'));
    setViewMode('form');
  };

  // Mudar Perfil de Acesso Preset
  const handleSelectProfile = (preset: PresetProfile) => {
    setActiveProfile(preset);
    if (preset !== 'CUSTOM') {
      setFormPermissions(getPresetPermissions(preset));
    }
  };

  // Toggle de permissão individual
  const toggleFeaturePermission = (moduleKey: string, actionKey: keyof ModulePermissions) => {
    const currentModule = formPermissions[moduleKey] || {
      view: false,
      create: false,
      edit_relocate: false,
      scan_picking: false,
      delete: false,
    };

    const nextValue = !currentModule[actionKey];
    setFormPermissions((prev) => ({
      ...prev,
      [moduleKey]: {
        ...currentModule,
        [actionKey]: nextValue,
      },
    }));
    setActiveProfile('CUSTOM');
  };

  // Toggle de todas as permissões do módulo
  const toggleModuleAll = (moduleKey: string, features: FeatureItem[]) => {
    const currentModule = formPermissions[moduleKey] || {
      view: false,
      create: false,
      edit_relocate: false,
      scan_picking: false,
      delete: false,
    };

    const allChecked = features.every((f) => currentModule[f.actionKey]);
    const nextBool = !allChecked;

    const nextModule = { ...currentModule };
    features.forEach((f) => {
      nextModule[f.actionKey] = nextBool;
    });

    setFormPermissions((prev) => ({
      ...prev,
      [moduleKey]: nextModule,
    }));
    setActiveProfile('CUSTOM');
  };

  // Contagem total de permissões ativas
  const totalFeaturesCount = useMemo(() => {
    return MODULE_SECTIONS.reduce((acc, curr) => acc + curr.features.length, 0);
  }, []);

  const activeFeaturesCount = useMemo(() => {
    let count = 0;
    MODULE_SECTIONS.forEach((section) => {
      const modulePerms = formPermissions[section.key];
      if (modulePerms) {
        section.features.forEach((f) => {
          if (modulePerms[f.actionKey]) count++;
        });
      }
    });
    return count;
  }, [formPermissions]);

  // Gerar link de convite e persistir configurações de permissões
  const handleGenerateInviteLink = () => {
    const code = Math.random().toString(36).substring(2, 10);
    const token = `hb_${code}`;
    const generated = `${window.location.origin}/convite?token=${token}`;
    setInviteLink(generated);

    let profileTitle = 'Acesso Personalizado';
    if (activeProfile === 'OPERATOR') profileTitle = 'Estoque / Galpão';
    else if (activeProfile === 'SALES') profileTitle = 'Vendas & Comercial';
    else if (activeProfile === 'ADMIN') profileTitle = 'Administrador Total';

    let role: UserRole = 'OPERATOR';
    if (activeProfile === 'ADMIN') role = 'ADMIN';
    else if (activeProfile === 'SALES') role = 'VIEWER';

    inviteStorage.saveInvite({
      token,
      email: formEmail.trim(),
      name: formName.trim(),
      role,
      profileKey: activeProfile,
      profileTitle,
      permissions: formPermissions,
      createdAt: new Date().toLocaleDateString('pt-BR'),
      invitedBy: 'David Junior (Administrador)',
    });
  };

  // Manter convite sincronizado com as permissões permitidas pelo admin
  React.useEffect(() => {
    if (!inviteLink) return;
    try {
      const url = new URL(inviteLink);
      const token = url.searchParams.get('token');
      if (token) {
        let profileTitle = 'Acesso Personalizado';
        if (activeProfile === 'OPERATOR') profileTitle = 'Estoque / Galpão';
        else if (activeProfile === 'SALES') profileTitle = 'Vendas & Comercial';
        else if (activeProfile === 'ADMIN') profileTitle = 'Administrador Total';

        let role: UserRole = 'OPERATOR';
        if (activeProfile === 'ADMIN') role = 'ADMIN';
        else if (activeProfile === 'SALES') role = 'VIEWER';

        inviteStorage.saveInvite({
          token,
          email: formEmail.trim(),
          name: formName.trim(),
          role,
          profileKey: activeProfile,
          profileTitle,
          permissions: formPermissions,
          createdAt: new Date().toLocaleDateString('pt-BR'),
          invitedBy: 'David Junior (Administrador)',
        });
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, [formPermissions, activeProfile, formEmail, formName, inviteLink]);

  // Salvar colaborador
  const handleSaveMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formEmail.trim()) return;

    let role: UserRole = 'OPERATOR';
    if (activeProfile === 'ADMIN') role = 'ADMIN';
    else if (activeProfile === 'SALES') role = 'VIEWER';

    const displayName = formName.trim() || formEmail.split('@')[0];

    if (editingMember) {
      const updated: TeamMember = {
        ...editingMember,
        name: displayName,
        email: formEmail.trim(),
        role,
        permissions: formPermissions,
      };
      onUpdateMember(updated);
    } else {
      const created: TeamMember = {
        id: `user-${Date.now()}`,
        name: displayName,
        email: formEmail.trim(),
        role,
        active: true,
        last_login: 'Nunca',
        avatar_url: `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=111827&color=ffffff&bold=true`,
        permissions: formPermissions,
      };
      onAddMember(created);
    }

    setViewMode('list');
  };

  const handleConfirmDelete = () => {
    if (!deletingMember) return;
    onDeleteMember(deletingMember.id);
    setDeletingMember(null);
  };

  // Filtragem de colaboradores para a tabela
  const filteredMembers = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return teamMembers.filter((m) => {
      const matchesSearch =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q);
      const matchesRole = roleFilter === 'ALL' || m.role === roleFilter;
      return matchesSearch && matchesRole;
    });
  }, [teamMembers, searchTerm, roleFilter]);

  // =========================================================================
  // VIEW: FORMULÁRIO DE NOVO COLABORADOR / PERMISSÕES (PÁGINA DEDICADA)
  // =========================================================================
  if (viewMode === 'form') {
    return (
      <form onSubmit={handleSaveMember} style={{ display: 'flex', flexDirection: 'column', gap: '20px', textAlign: 'left' }}>
        {/* Barra Superior: ← Voltar + Título + Botões Cancelar & Enviar Convite */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px' }}>
          <div>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer',
                padding: 0,
                marginBottom: '6px',
              }}
            >
              <ArrowLeft size={14} />
              <span>Voltar</span>
            </button>
            <h1 style={{ fontSize: '24px', fontWeight: 800, margin: 0, color: 'var(--text-primary)', letterSpacing: '-0.4px' }}>
              {editingMember ? 'Editar Colaborador' : 'Novo Colaborador'}
            </h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setViewMode('list')}
              style={{ height: '40px', padding: '0 20px', borderRadius: 'var(--radius-pill)', fontSize: '13px' }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              style={{
                height: '40px',
                padding: '0 22px',
                borderRadius: 'var(--radius-pill)',
                fontSize: '13px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                background: 'var(--helen-black)',
              }}
            >
              <Mail size={15} />
              <span>{editingMember ? 'Salvar Alterações' : 'Enviar Convite'}</span>
            </button>
          </div>
        </div>

        {/* Card: Enviar Convite (E-mail Corporativo & Link de Acesso) */}
        <div className="card" style={{ padding: '22px 24px', borderRadius: '16px', background: 'var(--bg-card)' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '14px' }}>
            ENVIAR CONVITE
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1.2fr) minmax(0, 1fr)', gap: '16px', alignItems: 'flex-start' }}>
            {/* Input E-mail Corporativo */}
            <div>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                E-mail corporativo <span style={{ color: 'var(--helen-red)' }}>*</span>
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type="email"
                  required
                  placeholder="colaborador@helencolor.com.br"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '0 14px 0 38px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '13px',
                    fontWeight: 600,
                    outline: 'none',
                  }}
                />
                <Mail
                  size={15}
                  color="var(--text-muted)"
                  style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)' }}
                />
              </div>
            </div>

            {/* Gerador de Link de Convite */}
            <div>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Link de acesso
              </label>
              {inviteLink ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    type="text"
                    readOnly
                    value={inviteLink}
                    style={{
                      flex: 1,
                      height: '42px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-surface-hover)',
                      fontSize: '12px',
                      color: 'var(--text-primary)',
                      fontFamily: 'var(--font-mono)',
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      navigator.clipboard.writeText(inviteLink);
                      setLinkCopied(true);
                      setTimeout(() => setLinkCopied(false), 2000);
                    }}
                    style={{ height: '42px', padding: '0 14px', borderRadius: '10px', fontSize: '12px' }}
                  >
                    {linkCopied ? <Check size={14} color="#10B981" /> : <Copy size={14} />}
                    <span>{linkCopied ? 'Copiado!' : 'Copiar'}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleGenerateInviteLink}
                  style={{
                    width: '100%',
                    height: '42px',
                    borderRadius: '10px',
                    border: '1px dashed var(--border-medium)',
                    background: 'var(--bg-surface-hover)',
                    color: 'var(--text-primary)',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    transition: 'all var(--transition-fast)',
                    boxShadow: 'none',
                  }}
                >
                  <LinkIcon size={14} />
                  <span>Gerar Link de Convite</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Seletor Pílula de Perfil de Acesso */}
        <div>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
            PERFIL DE ACESSO
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: '10px',
            }}
          >
            {[
              { id: 'OPERATOR' as PresetProfile, label: 'Estoque / Galpão' },
              { id: 'SALES' as PresetProfile, label: 'Vendas & Catálogo' },
              { id: 'ADMIN' as PresetProfile, label: 'Administrador Geral' },
              { id: 'CUSTOM' as PresetProfile, label: 'Personalizado' },
            ].map((p) => {
              const isSelected = activeProfile === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectProfile(p.id)}
                  style={{
                    height: '42px',
                    borderRadius: 'var(--radius-pill)',
                    border: isSelected ? '1px solid var(--helen-black)' : '1px solid var(--border-light)',
                    background: isSelected ? 'var(--helen-black)' : 'var(--bg-card)',
                    color: isSelected ? '#FFFFFF' : 'var(--text-secondary)',
                    fontWeight: isSelected ? 700 : 500,
                    fontSize: '13px',
                    cursor: 'pointer',
                    transition: 'all var(--transition-fast)',
                    boxShadow: 'none',
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tabela Acordeon de Funcionalidades & Permissões */}
        <div
          className="card"
          style={{
            padding: 0,
            borderRadius: '16px',
            background: 'var(--bg-card)',
            overflow: 'hidden',
          }}
        >
          {/* Header da Tabela */}
          <div
            style={{
              padding: '16px 22px',
              borderBottom: '1px solid var(--border-light)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
              Funcionalidades & Permissões
            </span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: 'var(--radius-pill)',
                background: '#FFFBEB',
                color: '#D97706',
                border: '1px solid #FDE68A',
              }}
            >
              {activeFeaturesCount} de {totalFeaturesCount} ativas
            </span>
          </div>

          {/* Subcabeçalho de Colunas */}
          <div
            style={{
              padding: '10px 22px',
              background: 'var(--bg-surface)',
              borderBottom: '1px solid var(--border-light)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '11px',
              fontWeight: 700,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}
          >
            <span>MÓDULO // FUNCIONALIDADE</span>
            <span>PERMISSÃO</span>
          </div>

          {/* Lista de Módulos Expansíveis */}
          <div>
            {MODULE_SECTIONS.map((section) => {
              const isExpanded = expandedSections[section.key] ?? true;
              const modulePerms = formPermissions[section.key] || {
                view: false,
                create: false,
                edit_relocate: false,
                scan_picking: false,
                delete: false,
              };

              const allChecked = section.features.every((f) => modulePerms[f.actionKey]);
              const someChecked = section.features.some((f) => modulePerms[f.actionKey]);

              return (
                <div key={section.key} style={{ borderBottom: '1px solid var(--border-light)' }}>
                  {/* Linha Cabeçalho do Módulo */}
                  <div
                    style={{
                      padding: '14px 22px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: 'var(--bg-surface-hover)',
                      cursor: 'pointer',
                    }}
                    onClick={() =>
                      setExpandedSections((prev) => ({
                        ...prev,
                        [section.key]: !isExpanded,
                      }))
                    }
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {isExpanded ? <ChevronUp size={15} color="var(--text-muted)" /> : <ChevronDown size={15} color="var(--text-muted)" />}
                      <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                        {section.title}
                      </span>
                    </div>

                    <div onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={allChecked}
                        ref={(el) => {
                          if (el) el.indeterminate = !allChecked && someChecked;
                        }}
                        onChange={() => toggleModuleAll(section.key, section.features)}
                        style={{
                          width: '18px',
                          height: '18px',
                          cursor: 'pointer',
                          accentColor: 'var(--helen-black)',
                        }}
                      />
                    </div>
                  </div>

                  {/* Subitens / Ações detalhadas dentro do módulo */}
                  {isExpanded && (
                    <div>
                      {section.features.map((feature) => {
                        const isChecked = Boolean(modulePerms[feature.actionKey]);

                        return (
                          <div
                            key={feature.id}
                            style={{
                              padding: '12px 22px 12px 42px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              borderTop: '1px solid var(--border-subtle)',
                              background: 'var(--bg-card)',
                            }}
                          >
                            <span style={{ fontSize: '12.5px', color: 'var(--text-secondary)', fontWeight: 500 }}>
                              {feature.name}
                            </span>

                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleFeaturePermission(section.key, feature.actionKey)}
                              style={{
                                width: '18px',
                                height: '18px',
                                cursor: 'pointer',
                                accentColor: 'var(--helen-black)',
                              }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </form>
    );
  }

  // =========================================================================
  // VIEW: TABELA PRINCIPAL DE COLABORADORES DA EMPRESA
  // =========================================================================
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '22px', textAlign: 'left' }}>
      {/* 1. TOPO: LINK VOLTAR + TÍTULO COM ÍCONE + BOTÃO NOVO COLABORADOR */}
      <div>
        <button
          type="button"
          onClick={() => (onGoBack ? onGoBack() : window.history.back())}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: 'transparent',
            border: 'none',
            color: 'var(--text-muted)',
            fontSize: '12.5px',
            fontWeight: 600,
            cursor: 'pointer',
            padding: 0,
            marginBottom: '10px',
            transition: 'color var(--transition-fast)',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-primary)')}
          onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-muted)')}
        >
          <ArrowLeft size={14} />
          <span>Ajustes</span>
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '16px',
          }}
        >
          {/* Lado Esquerdo: Ícone Amarelo/Dourado Arredondado + Meu Time + Descrição */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div
              style={{
                width: '46px',
                height: '46px',
                borderRadius: '50%',
                background: '#FFFBEB',
                border: '1px solid #FDE68A',
                color: '#D97706',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Users size={22} />
            </div>

            <div>
              <h1
                style={{
                  fontSize: '20px',
                  fontWeight: 600,
                  margin: 0,
                  color: 'var(--text-primary)',
                  letterSpacing: '-0.025em',
                }}
              >
                Meu Time
              </h1>
            </div>
          </div>

          {/* Lado Direito: Botão Novo Colaborador */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={openCreatePage}
              style={{
                height: '42px',
                padding: '0 20px',
                borderRadius: 'var(--radius-pill)',
                fontSize: '13px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                background: 'var(--helen-black)',
                boxShadow: 'none',
              }}
            >
              <Plus size={16} />
              <span>Novo Colaborador</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. BARRA DE FILTROS: CAMPO DE BUSCA + SELECT DE CARGOS */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '14px',
          flexWrap: 'wrap',
        }}
      >
        {/* Campo de Busca Redondo */}
        <div style={{ position: 'relative', flex: isMobile ? '1 1 100%' : '1 1 320px', maxWidth: isMobile ? '100%' : '420px' }}>
          <input
            type="text"
            placeholder="Buscar colaborador por nome ou e-mail..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              width: '100%',
              height: '42px',
              padding: '0 16px 0 38px',
              borderRadius: 'var(--radius-pill)',
              border: '1px solid var(--border-light)',
              background: 'var(--bg-input)',
              color: 'var(--text-primary)',
              fontSize: '12.5px',
              fontWeight: 500,
              outline: 'none',
              boxShadow: 'none',
            }}
          />
          <Search
            size={15}
            color="var(--text-muted)"
            style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)' }}
          />
        </div>

        {/* Dropdown de Cargos */}
        <div style={{ position: 'relative', minWidth: '180px', width: isMobile ? '100%' : 'auto' }}>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            style={{
              width: '100%',
              height: '42px',
              padding: '0 34px 0 16px',
              borderRadius: 'var(--radius-pill)',
              border: '1px solid var(--border-light)',
              background: 'var(--bg-card)',
              color: 'var(--text-primary)',
              fontSize: '12.5px',
              fontWeight: 600,
              outline: 'none',
              appearance: 'none',
              WebkitAppearance: 'none',
              cursor: 'pointer',
              boxShadow: 'none',
            }}
          >
            <option value="ALL">Todos os Cargos</option>
            <option value="ADMIN">Proprietário / Admin</option>
            <option value="OPERATOR">Operador de Estoque</option>
            <option value="VIEWER">Visualizador / Vendas</option>
          </select>
          <ChevronDown
            size={14}
            color="var(--text-muted)"
            style={{ position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
          />
        </div>
      </div>

      {/* 3. TABELA / CARDS DE COLABORADORES */}
      {isMobile ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {filteredMembers.length === 0 ? (
            <div className="card" style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
              Nenhum colaborador encontrado com os filtros selecionados.
            </div>
          ) : (
            filteredMembers.map((member) => {
              const roleLabel = ROLE_LABELS[member.role] || member.role;
              const isOwner = member.role === 'ADMIN';
              return (
                <div
                  key={member.id}
                  className="card"
                  style={{
                    padding: '14px',
                    borderRadius: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div
                      style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '50%',
                        overflow: 'hidden',
                        background: '#111827',
                        border: '1px solid var(--border-light)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {member.avatar_url ? (
                        <img src={member.avatar_url} alt={member.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <span style={{ color: '#FFFFFF', fontWeight: 800, fontSize: '13px' }}>
                          {member.name.charAt(0).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {member.name}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {member.email}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', paddingTop: '8px', borderTop: '1px dashed var(--border-light)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 600,
                          padding: '3px 9px',
                          borderRadius: 'var(--radius-pill)',
                          background: 'var(--bg-surface-hover)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--border-light)',
                        }}
                      >
                        {roleLabel}
                      </span>
                      <span
                        style={{
                          fontSize: '10.5px',
                          fontWeight: 700,
                          color: member.active ? '#10B981' : 'var(--text-muted)',
                        }}
                      >
                        {member.active ? '● Ativo' : '● Inativo'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={() => openEditPage(member)}
                        style={{ padding: '5px 10px', fontSize: '11.5px', borderRadius: 'var(--radius-pill)' }}
                      >
                        <Edit2 size={12} />
                        <span>Editar</span>
                      </button>
                      {!isOwner && (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => setDeletingMember(member)}
                          style={{ width: '30px', height: '30px', padding: 0, color: 'var(--color-danger)' }}
                          title="Remover colaborador"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
      <div
        className="card"
        style={{
          padding: 0,
          borderRadius: '16px',
          background: 'var(--bg-card)',
          overflow: 'hidden',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-light)', background: 'var(--bg-surface)' }}>
                <th style={{ padding: '14px 20px', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Colaborador
                </th>
                <th style={{ padding: '14px 20px', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Função / Cargo
                </th>
                <th style={{ padding: '14px 20px', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Permissões & Módulos
                </th>
                <th style={{ padding: '14px 20px', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Status
                </th>
                <th style={{ padding: '14px 20px', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right' }}>
                  Ações
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredMembers.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '36px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                    Nenhum colaborador encontrado com os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filteredMembers.map((member) => {
                  const roleLabel = ROLE_LABELS[member.role] || member.role;
                  const isOwner = member.role === 'ADMIN';

                  return (
                    <tr key={member.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                      {/* Colaborador */}
                      <td style={{ padding: '16px 20px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div
                            style={{
                              width: '40px',
                              height: '40px',
                              borderRadius: '50%',
                              overflow: 'hidden',
                              background: '#111827',
                              border: '1px solid var(--border-light)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {member.avatar_url ? (
                              <img src={member.avatar_url} alt={member.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              <span style={{ color: '#FFFFFF', fontWeight: 800, fontSize: '13px' }}>
                                {member.name.charAt(0).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
                              {member.name}
                            </div>
                            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                              {member.email}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Função / Cargo */}
                      <td style={{ padding: '16px 20px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '4px 12px',
                            borderRadius: 'var(--radius-pill)',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            background: isOwner ? '#FFFBEB' : 'var(--bg-surface-hover)',
                            color: isOwner ? '#D97706' : 'var(--text-secondary)',
                            border: isOwner ? '1px solid #FDE68A' : '1px solid var(--border-light)',
                          }}
                        >
                          <span
                            style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              background: isOwner ? '#D97706' : 'var(--text-muted)',
                            }}
                          />
                          <span>{roleLabel}</span>
                        </span>
                      </td>

                      {/* Permissões & Módulos */}
                      <td style={{ padding: '16px 20px' }}>
                        <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 500 }}>
                          {isOwner ? 'Acesso Total (Irrestrito)' : 'Bipagem, Estoque & Pedidos'}
                        </span>
                      </td>

                      {/* Status */}
                      <td style={{ padding: '16px 20px' }}>
                        {member.active ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              padding: '3px 10px',
                              borderRadius: 'var(--radius-pill)',
                              fontSize: '11px',
                              fontWeight: 700,
                              background: 'rgba(16, 185, 129, 0.1)',
                              color: '#10B981',
                            }}
                          >
                            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10B981' }} />
                            <span>ATIVO</span>
                          </span>
                        ) : (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              padding: '3px 10px',
                              borderRadius: 'var(--radius-pill)',
                              fontSize: '11px',
                              fontWeight: 700,
                              background: 'var(--bg-surface-hover)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--text-muted)' }} />
                            <span>INATIVO</span>
                          </span>
                        )}
                      </td>

                      {/* Ações */}
                      <td style={{ padding: '16px 20px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => openEditPage(member)}
                            style={{ width: '30px', height: '30px', padding: 0, borderRadius: '50%' }}
                            title="Editar colaborador e permissões"
                          >
                            <Edit2 size={13} />
                          </button>

                          {member.id !== 'user-admin' && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setDeletingMember(member)}
                              style={{ width: '30px', height: '30px', padding: 0, borderRadius: '50%', color: 'var(--color-danger)' }}
                              title="Remover colaborador"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO DE EXCLUSÃO */}
      {deletingMember && (
        <div
          className="modal-overlay"
          onClick={() => setDeletingMember(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 130,
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '440px',
              padding: '26px',
              borderRadius: '20px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              boxShadow: '0 25px 60px -10px rgba(0, 0, 0, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              textAlign: 'left',
            }}
          >
            <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)' }}>
              Remover Colaborador?
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Tem certeza que deseja remover <strong>{deletingMember.name}</strong> ({deletingMember.email}) da equipe? O acesso deste usuário será revogado imediatamente.
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px', paddingTop: '14px', borderTop: '1px solid var(--border-light)' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setDeletingMember(null)}
                style={{ height: '38px', padding: '0 18px', borderRadius: 'var(--radius-pill)', fontSize: '12.5px' }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmDelete}
                style={{
                  height: '38px',
                  padding: '0 20px',
                  borderRadius: 'var(--radius-pill)',
                  fontSize: '12.5px',
                  background: 'var(--color-danger)',
                  borderColor: 'var(--color-danger)',
                }}
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
