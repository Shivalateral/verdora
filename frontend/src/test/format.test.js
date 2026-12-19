import { describe, it, expect } from 'vitest';
import { formatINR, statusLabel } from '../lib/format';

describe('Verdora formatting utilities (JavaScript)', () => {
  it('formats INR currency properly in en-IN locale', () => {
    expect(formatINR(720.4)).toContain('720.40');
    expect(formatINR(1250)).toContain('1,250');
  });

  it('formats order status labels cleanly', () => {
    expect(statusLabel('OUT_FOR_DELIVERY')).toBe('Out For Delivery');
    expect(statusLabel('ORDER_PLACED')).toBe('Order Placed');
  });
});
