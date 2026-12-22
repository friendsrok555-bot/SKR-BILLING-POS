import { DevicePlatform, StaffPermissions, StaffRole } from '../types/pos';

export interface StaffRoleMeta {
  id: StaffRole;
  label: string;
  shortLabel: string;
  summary: string;
}

export const STAFF_ROLE_CATALOG: StaffRoleMeta[] = [
  {
    id: 'owner',
    label: 'Primary Admin (Owner)',
    shortLabel: 'Primary Admin',
    summary: 'Full company data ownership, activity audit, device & access revocation.',
  },
  {
    id: 'secondary_admin',
    label: 'Secondary Admin',
    shortLabel: 'Secondary Admin',
    summary: 'Full billing, inventory, accounting & reports without ownership transfer.',
  },
  {
    id: 'cashier',
    label: 'Salesman & Biller',
    shortLabel: 'Salesman & Biller',
    summary: 'Fast counter billing, customer collections & read-only item lookup.',
  },
  {
    id: 'accountant',
    label: 'CA / Accountant',
    shortLabel: 'CA / Accountant',
    summary: 'GST reports, Tally XML export, P&L, purchases, cash & bank audit.',
  },
  {
    id: 'stock_keeper',
    label: 'Stock Keeper',
    shortLabel: 'Stock Keeper',
    summary: 'Items, batches, godown transfers, stock adjustments & purchase entries.',
  },
  {
    id: 'salesman',
    label: 'Field Salesman',
    shortLabel: 'Field Salesman',
    summary: 'Mobile orders, customer udhar visits & live GPS route check-in.',
  },
];

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  owner: 'Primary Admin',
  secondary_admin: 'Secondary Admin',
  manager: 'Secondary Admin',
  cashier: 'Salesman & Biller',
  accountant: 'CA / Accountant',
  stock_keeper: 'Stock Keeper',
  salesman: 'Field Salesman',
};

export function getStaffRoleLabel(role: StaffRole): string {
  return STAFF_ROLE_LABELS[role] || role;
}

export function defaultPermissionsForRole(role: StaffRole): StaffPermissions {
  switch (role) {
    case 'owner':
      return {
        viewPurchaseCost: true,
        viewProfitReports: true,
        editStock: true,
        deleteDocs: true,
        manageSettings: true,
        manageAccounting: true,
        createBills: true,
        manageParties: true,
        viewActivityLogs: true,
      };
    case 'secondary_admin':
    case 'manager':
      return {
        viewPurchaseCost: true,
        viewProfitReports: true,
        editStock: true,
        deleteDocs: true,
        manageSettings: false,
        manageAccounting: true,
        createBills: true,
        manageParties: true,
        viewActivityLogs: true,
      };
    case 'accountant':
      return {
        viewPurchaseCost: true,
        viewProfitReports: true,
        editStock: false,
        deleteDocs: false,
        manageSettings: false,
        manageAccounting: true,
        createBills: false,
        manageParties: true,
        viewActivityLogs: true,
      };
    case 'stock_keeper':
      return {
        viewPurchaseCost: true,
        viewProfitReports: false,
        editStock: true,
        deleteDocs: false,
        manageSettings: false,
        manageAccounting: false,
        createBills: false,
        manageParties: false,
        viewActivityLogs: false,
      };
    case 'cashier':
      return {
        viewPurchaseCost: false,
        viewProfitReports: false,
        editStock: false,
        deleteDocs: false,
        manageSettings: false,
        manageAccounting: false,
        createBills: true,
        manageParties: true,
        viewActivityLogs: false,
      };
    case 'salesman':
    default:
      return {
        viewPurchaseCost: false,
        viewProfitReports: false,
        editStock: false,
        deleteDocs: false,
        manageSettings: false,
        manageAccounting: false,
        createBills: true,
        manageParties: true,
        viewActivityLogs: false,
      };
  }
}

export function detectCurrentDeviceInfo(): {
  deviceId: string;
  deviceName: string;
  platform: DevicePlatform;
} {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      deviceId: 'dev_server',
      deviceName: 'Desktop Counter',
      platform: 'desktop',
    };
  }

  let deviceId = '';
  try {
    deviceId = localStorage.getItem('kiranasetu_device_id_v1') || '';
    if (!deviceId) {
      deviceId = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      localStorage.setItem('kiranasetu_device_id_v1', deviceId);
    }
  } catch {
    deviceId = `dev_${Math.random().toString(36).slice(2, 9)}`;
  }

  const ua = navigator.userAgent || '';
  let platform: DevicePlatform = 'desktop';
  let osLabel = 'Desktop';
  if (/iPad|Tablet/i.test(ua)) {
    platform = 'tablet';
    osLabel = 'Tablet';
  } else if (/Android/i.test(ua)) {
    platform = 'android';
    osLabel = 'Android Mobile';
  } else if (/iPhone|iPod/i.test(ua)) {
    platform = 'ios';
    osLabel = 'iOS iPhone';
  } else if (/Windows/i.test(ua)) {
    osLabel = 'Windows Desktop';
  } else if (/Mac/i.test(ua)) {
    osLabel = 'Mac Desktop';
  } else if (/Linux/i.test(ua)) {
    osLabel = 'Linux Desktop';
  }

  let browser = 'Browser';
  if (/Edg/i.test(ua)) browser = 'Edge';
  else if (/Chrome/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';
  else if (/Firefox/i.test(ua)) browser = 'Firefox';

  return {
    deviceId,
    deviceName: `${osLabel} · ${browser}`,
    platform,
  };
}
