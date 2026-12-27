import { describe, it, expect } from 'vitest';
import type { Request } from 'express';
import { clientKey } from './rateLimit';

function request(headers: Record<string, string | string[]>, ip?: string): Request {
  return { headers, ip } as unknown as Request;
}

describe('clientKey', () => {
  it('берёт адрес из X-Forwarded-For, когда req.ip пуст (nginx через unix-сокет)', () => {
    expect(clientKey(request({ 'x-forwarded-for': '203.0.113.7' }))).toBe('203.0.113.7');
  });

  it('берёт последний хоп, а не подделанный клиентом первый', () => {
    // Клиент прислал свой X-Forwarded-For, nginx дописал реальный адрес справа.
    expect(clientKey(request({ 'x-forwarded-for': '1.1.1.1, 203.0.113.7' }))).toBe('203.0.113.7');
  });

  it('понимает заголовок, пришедший массивом', () => {
    expect(clientKey(request({ 'x-forwarded-for': ['1.1.1.1', '203.0.113.7'] }))).toBe('203.0.113.7');
  });

  it('без заголовка использует req.ip', () => {
    expect(clientKey(request({}, '198.51.100.4'))).toBe('198.51.100.4');
  });

  it('без адреса вовсе даёт один общий ключ, а не падает', () => {
    expect(clientKey(request({}))).toBe('unknown');
  });

  it('разные адреса разводятся по разным ключам', () => {
    expect(clientKey(request({ 'x-forwarded-for': '203.0.113.7' }))).not.toBe(
      clientKey(request({ 'x-forwarded-for': '203.0.113.8' })),
    );
  });

  it('IPv6 из одной /64 считается одним клиентом', () => {
    const first = clientKey(request({ 'x-forwarded-for': '2001:db8:1234:5678::1' }));
    const second = clientKey(request({ 'x-forwarded-for': '2001:db8:1234:5678::99' }));
    expect(first).toBe(second);
    expect(clientKey(request({ 'x-forwarded-for': '2001:db8:1234:9999::1' }))).not.toBe(first);
  });
});
