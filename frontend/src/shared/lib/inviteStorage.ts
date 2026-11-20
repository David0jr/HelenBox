import type { ModulePermissions, UserRole } from '../types';

export interface TeamInvite {
  token: string;
  email?: string;
  name?: string;
  role: UserRole;
  profileKey: 'OPERATOR' | 'SALES' | 'ADMIN' | 'CUSTOM';
  profileTitle: string;
  permissions: Record<string, ModulePermissions>;
  createdAt: string;
  expiresAt?: string;
  invitedBy?: string;
  used?: boolean;
}

const STORAGE_KEY = 'helenbox_pending_invites';

export const inviteStorage = {
  getInvites(): Record<string, TeamInvite> {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      return data ? JSON.parse(data) : {};
    } catch {
      return {};
    }
  },

  saveInvite(invite: TeamInvite): void {
    try {
      const all = inviteStorage.getInvites();
      all[invite.token] = invite;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    } catch (e) {
      console.error('Error saving invite to storage', e);
    }
  },

  getInvite(token: string): TeamInvite | null {
    if (!token) return null;
    const cleanToken = token.trim();
    const all = inviteStorage.getInvites();
    if (all[cleanToken]) {
      return all[cleanToken];
    }

    // Default Fallback demo invite for any hb_ token (e.g. hb_nhkplkx8)
    if (cleanToken.startsWith('hb_') || cleanToken.length > 3) {
      return inviteStorage.getDefaultDemoInvite(cleanToken);
    }

    return null;
  },

  markUsed(token: string): void {
    try {
      const all = inviteStorage.getInvites();
      if (all[token]) {
        all[token].used = true;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
      }
    } catch {
      // Ignore
    }
  },

  getDefaultDemoInvite(token = 'hb_nhkplkx8'): TeamInvite {
    return {
      token,
      email: '',
      name: '',
      role: 'OPERATOR',
      profileKey: 'OPERATOR',
      profileTitle: 'Estoque / Galpão',
      createdAt: new Date().toLocaleDateString('pt-BR'),
      invitedBy: 'David Junior (Administrador)',
      permissions: {
        dashboard: { view: false, create: false, edit_relocate: false, scan_picking: false, delete: false },
        products: { view: true, create: true, edit_relocate: true, scan_picking: true, delete: false },
        invoices: { view: false, create: false, edit_relocate: false, scan_picking: false, delete: false },
        warehouse: { view: true, create: true, edit_relocate: true, scan_picking: true, delete: false },
        picking: { view: true, create: false, edit_relocate: false, scan_picking: true, delete: false },
        orders: { view: true, create: false, edit_relocate: false, scan_picking: false, delete: false },
        logs: { view: false, create: false, edit_relocate: false, scan_picking: false, delete: false },
      },
    };
  },
};

