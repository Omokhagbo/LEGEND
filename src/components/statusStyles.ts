import type { FrontOfficeStatus, HousekeepingStatus } from '../../shared/hotel.ts';

export interface StatusVisualStyle {
  label: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  dotClass: string;
}

export const HOUSEKEEPING_STYLES: Record<HousekeepingStatus, StatusVisualStyle> = {
  Dirty: {
    label: 'Dirty',
    bgClass: 'bg-[#FEF2F2]',
    textClass: 'text-[#991B1B]',
    borderClass: 'border-[#FCA5A5]',
    dotClass: 'bg-[#DC2626]',
  },
  Clean: {
    label: 'Clean',
    bgClass: 'bg-[#EFF6FF]',
    textClass: 'text-[#1E40AF]',
    borderClass: 'border-[#93C5FD]',
    dotClass: 'bg-[#2563EB]',
  },
  Inspected: {
    label: 'Inspected',
    bgClass: 'bg-[#F0FDF4]',
    textClass: 'text-[#166534]',
    borderClass: 'border-[#86EFAC]',
    dotClass: 'bg-[#16A34A]',
  },
  Pickup: {
    label: 'Pickup',
    bgClass: 'bg-[#FFFBEB]',
    textClass: 'text-[#92400E]',
    borderClass: 'border-[#FCD34D]',
    dotClass: 'bg-[#D97706]',
  },
};

export const FRONT_OFFICE_STYLES: Record<FrontOfficeStatus, StatusVisualStyle> = {
  Occupied: {
    label: 'Occupied',
    bgClass: 'bg-[#F5F3FF]',
    textClass: 'text-[#5B21B6]',
    borderClass: 'border-[#C4B5FD]',
    dotClass: 'bg-[#7C3AED]',
  },
  Vacant: {
    label: 'Vacant',
    bgClass: 'bg-[#F0FDFA]',
    textClass: 'text-[#115E59]',
    borderClass: 'border-[#5EEAD4]',
    dotClass: 'bg-[#0D9488]',
  },
};

export const UNSET_STYLE: StatusVisualStyle = {
  label: '—',
  bgClass: 'bg-[#F8FAFC]',
  textClass: 'text-[#475569]',
  borderClass: 'border-[#CBD5E1]',
  dotClass: 'bg-[#94A3B8]',
};

export function getStatusStyle(value: string | null | undefined): StatusVisualStyle {
  if (!value) return UNSET_STYLE;
  if (value in HOUSEKEEPING_STYLES) {
    return HOUSEKEEPING_STYLES[value as HousekeepingStatus];
  }
  if (value in FRONT_OFFICE_STYLES) {
    return FRONT_OFFICE_STYLES[value as FrontOfficeStatus];
  }
  return UNSET_STYLE;
}
