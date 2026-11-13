import type { Role, Module, Action, Scope, MeContext } from '@/types';

interface ModulePolicy {
  scope: Scope;
  actions: Action[];
}

type RBACPolicy = Record<Role, Partial<Record<Module, ModulePolicy>>>;

const GROUP_ELEVATED_MODULES: Module[] = [
  'dashboard',
  'proposals',
  'deals',
  'customers',
  'email_log',
  'executive_performance',
];

export const RBAC_POLICY: RBACPolicy = {
  super_admin: {
    dashboard: { scope: 'ALL', actions: ['view'] },
    proposals: { scope: 'ALL', actions: ['view', 'create', 'update', 'delete', 'approve', 'reject', 'send', 'export', 'override_final_value'] },
    deals: { scope: 'ALL', actions: ['view', 'create', 'update', 'delete', 'export'] },
    customers: { scope: 'ALL', actions: ['view', 'create', 'update', 'delete', 'export', 'manage_tickets'] },
    automation: { scope: 'ALL', actions: ['view', 'create', 'update', 'delete', 'test'] },
    users: { scope: 'ALL', actions: ['view', 'create', 'update', 'delete'] },
    teams: { scope: 'ALL', actions: ['view', 'create', 'update', 'delete'] },
    regions: { scope: 'ALL', actions: ['view', 'create', 'update', 'delete'] },
    masters: { scope: 'ALL', actions: ['view', 'create', 'update', 'delete'] },
    email_log: { scope: 'ALL', actions: ['view'] },
    inventory: { scope: 'ALL', actions: ['view', 'create', 'update', 'delete', 'export'] },
    payments: { scope: 'ALL', actions: ['view', 'create', 'update', 'delete', 'export'] },
    delivery: { scope: 'ALL', actions: ['view', 'update'] },
    data_control_center: { scope: 'ALL', actions: ['view', 'update', 'export'] },
    executive_performance: { scope: 'ALL', actions: ['view', 'export'] },
    analytics_api: { scope: 'ALL', actions: ['view', 'create', 'delete'] },
  },
  finance: {
    dashboard: { scope: 'ALL', actions: ['view'] },
    proposals: { scope: 'ALL', actions: ['view', 'export'] },
    deals: { scope: 'ALL', actions: ['view', 'export'] },
    customers: { scope: 'ALL', actions: ['view', 'export'] },
    automation: { scope: 'ALL', actions: ['view'] },
    email_log: { scope: 'ALL', actions: ['view'] },
    inventory: { scope: 'ALL', actions: ['view', 'export'] },
    payments: { scope: 'ALL', actions: ['view', 'create', 'update', 'delete', 'export'] },
    delivery: { scope: 'ALL', actions: ['view', 'update'] },
  },
  sales_manager: {
    dashboard: { scope: 'TEAM', actions: ['view'] },
    proposals: { scope: 'TEAM', actions: ['view', 'create', 'update', 'approve', 'reject', 'send', 'export', 'override_final_value'] },
    /** Deals: create + view only; updates/deletes are super_admin-only (enforced in UI + API). */
    deals: { scope: 'TEAM', actions: ['view', 'create', 'export'] },
    customers: { scope: 'REGION', actions: ['view', 'create', 'update', 'export', 'manage_tickets'] },
    automation: { scope: 'TEAM', actions: ['view', 'create', 'update', 'test'] },
    inventory: { scope: 'ALL', actions: ['view', 'create', 'update', 'export'] },
    payments: { scope: 'ALL', actions: ['view', 'create', 'update', 'delete', 'export'] },
    delivery: { scope: 'TEAM', actions: ['view'] },
  },
  sales_rep: {
    dashboard: { scope: 'SELF', actions: ['view'] },
    proposals: { scope: 'SELF', actions: ['view', 'create', 'update', 'request_approval', 'send'] },
    deals: { scope: 'SELF', actions: ['view', 'create'] },
    customers: { scope: 'SELF', actions: ['view', 'create', 'update'] },
    automation: { scope: 'SELF', actions: ['view'] },
    email_log: { scope: 'SELF', actions: ['view'] },
    inventory: { scope: 'ALL', actions: ['view'] },
  },
  support: {
    dashboard: { scope: 'REGION', actions: ['view'] },
    proposals: { scope: 'REGION', actions: ['view'] },
    deals: { scope: 'REGION', actions: ['view'] },
    customers: { scope: 'REGION', actions: ['view', 'manage_tickets'] },
    email_log: { scope: 'REGION', actions: ['view'] },
    inventory: { scope: 'ALL', actions: ['view'] },
    payments: { scope: 'ALL', actions: ['view'] },
  },
  delivery_manager: {
    dashboard: { scope: 'TEAM', actions: ['view'] },
    deals: { scope: 'TEAM', actions: ['view'] },
    delivery: { scope: 'TEAM', actions: ['view', 'update'] },
    customers: { scope: 'TEAM', actions: ['view', 'manage_tickets'] },
    payments: { scope: 'ALL', actions: ['view'] },
  },
};

export function isGroupAdmin(me?: MeContext | null): boolean {
  return Boolean(me?.adminGroupIds?.length);
}

export function getModulePolicy(role: Role, module: Module): ModulePolicy | null {
  return RBAC_POLICY[role]?.[module] ?? null;
}

export function getScope(role: Role, module: Module, me?: MeContext): Scope {
  const base = getModulePolicy(role, module)?.scope ?? 'NONE';
  if (!isGroupAdmin(me) || !GROUP_ELEVATED_MODULES.includes(module)) return base;
  // Group admins see their members (and themselves) instead of only SELF/TEAM/REGION.
  if (base === 'SELF' || base === 'TEAM' || base === 'REGION') return 'GROUP';
  if (base === 'NONE' && module === 'executive_performance') return 'GROUP';
  return base;
}

export function can(role: Role, module: Module, action: Action, me?: MeContext): boolean {
  if (module === 'executive_performance' && isGroupAdmin(me) && (action === 'view' || action === 'export')) {
    return true;
  }
  const policy = getModulePolicy(role, module);
  if (!policy) return false;
  return policy.actions.includes(action);
}

export function hasModuleAccess(role: Role, module: Module, me?: MeContext): boolean {
  if (module === 'executive_performance' && isGroupAdmin(me)) return true;
  const policy = getModulePolicy(role, module);
  return policy !== null && policy.scope !== 'NONE';
}

export function visibleWithScope<T extends { ownerUserId?: string; assignedTo?: string; teamId?: string; regionId?: string }>(
  scope: Scope,
  me: MeContext,
  records: T[]
): T[] {
  const memberIds = new Set(me.groupMemberUserIds ?? []);
  switch (scope) {
    case 'ALL': return records;
    case 'SELF': return records.filter(r => (r.ownerUserId ?? r.assignedTo) === me.id);
    case 'TEAM': return records.filter(r => r.teamId === me.teamId);
    case 'REGION': return records.filter(r => r.regionId === me.regionId);
    case 'GROUP':
      return records.filter((r) => {
        const owner = r.ownerUserId ?? r.assignedTo;
        if (!owner) return false;
        return owner === me.id || memberIds.has(owner);
      });
    case 'NONE': return [];
  }
}

export function formatINR(value: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(value);
}
