import { describe, it, expect } from 'vitest';
import { formatUnitForTripPdf } from '../formatUnitDisplay';

describe('formatUnitForTripPdf', () => {
  it('strips multiple leading brand/model prefixes and appends plate number', () => {
    expect(formatUnitForTripPdf('Toyota Innova Zenix Q', 'L 1045 AFA')).toBe(
      'Zenix Q (L 1045 AFA)',
    );
    expect(formatUnitForTripPdf('Toyota Kijang Innova Reborn', 'L 1379 LN')).toBe(
      'Reborn (L 1379 LN)',
    );
  });

  it('strips single leading model prefix case-insensitively', () => {
    expect(formatUnitForTripPdf('Innova Reborn', 'L 1379 LN')).toBe('Reborn (L 1379 LN)');
    expect(formatUnitForTripPdf('honda brio satya', 'B 1234 XYZ')).toBe('brio satya (B 1234 XYZ)');
    expect(formatUnitForTripPdf('  HYUNDAI   Stargazer  ', ' L 9999 AA ')).toBe(
      'Stargazer (L 9999 AA)',
    );
  });

  it('handles Mercedes-Benz before Mercedes and all supported brands', () => {
    expect(formatUnitForTripPdf('Mercedes-Benz Sprinter', 'B 1001 MB')).toBe(
      'Sprinter (B 1001 MB)',
    );
    expect(formatUnitForTripPdf('Mercedes V-Class', 'B 2002 MB')).toBe('V-Class (B 2002 MB)');
    expect(formatUnitForTripPdf('Mitsubishi Xpander', 'L 1111 XX')).toBe('Xpander (L 1111 XX)');
    expect(formatUnitForTripPdf('Daihatsu Terios')).toBe('Terios');
    expect(formatUnitForTripPdf('Suzuki Ertiga')).toBe('Ertiga');
    expect(formatUnitForTripPdf('Wuling Air EV')).toBe('Air EV');
    expect(formatUnitForTripPdf('Nissan Serena')).toBe('Serena');
    expect(formatUnitForTripPdf('Mazda CX-5')).toBe('CX-5');
    expect(formatUnitForTripPdf('Isuzu Elf')).toBe('Elf');
    expect(formatUnitForTripPdf('Hino Dutro')).toBe('Dutro');
  });

  it('falls back to trimmed name when stripping leaves an empty string', () => {
    expect(formatUnitForTripPdf('  Toyota  ', 'L 1234 AB')).toBe('Toyota (L 1234 AB)');
    expect(formatUnitForTripPdf('Toyota Innova')).toBe('Toyota Innova');
  });

  it('omits parentheses when plateNumber is undefined or whitespace', () => {
    expect(formatUnitForTripPdf('Toyota Innova Zenix Q')).toBe('Zenix Q');
    expect(formatUnitForTripPdf('Toyota Innova Zenix Q', '')).toBe('Zenix Q');
    expect(formatUnitForTripPdf('Toyota Innova Zenix Q', '   ')).toBe('Zenix Q');
  });
});
