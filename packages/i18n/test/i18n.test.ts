import { describe, it, expect } from 'vitest';
import { t, formatLocalTime, en, si } from '../src';

const keys = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => typeof v === 'string' ? [p + k] : keys(v, p + k + '.'));
describe('i18n', () => {
  it('si has every en key', () => expect(keys(si).sort()).toEqual(keys(en).sort()));
  it('renders sinhala check-in exactly as specified', () => {
    const d = new Date('2026-03-10T10:25:00Z'); // 15:55 Colombo
    expect(t('si', 'notifications.ATTENDANCE_CHECK_IN', { studentName: 'නිමල්', className: 'ගණිත', time: formatLocalTime(d, 'si') }))
      .toBe('ඔබගේ දරුවා නිමල් අද ප.ව. 3.55 ට ගණිත පන්තියට පැමිණ ඇත. – Shipsara Knowledge Hub');
    expect(formatLocalTime(d, 'en')).toBe('3:55 PM');
  });
});
