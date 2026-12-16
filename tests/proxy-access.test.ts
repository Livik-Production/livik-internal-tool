import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/session', () => ({
  SESSION_COOKIE: 'auth_session',
  verifySession: async (v: string) => JSON.parse(v),
}));

import { NextRequest } from 'next/server';
import { proxy } from '../proxy';

async function status(method: string, path: string, rights: string[]) {
  const session = { employeeId: 'e1', roleId: 'r1', roleName: 'Staff', rights };
  const req = new NextRequest(`http://localhost${path}`, {
    method,
    headers: { cookie: `auth_session=${encodeURIComponent(JSON.stringify(session))}` },
  });
  return (await proxy(req)).status;
}

const finance = ['finance_view_quotations'];
const adminView = ['admin_view_customers'];
const adminControl = ['admin_control_customers'];
const none = ['hr_view'];

describe('enquiry customer access', () => {
  it('lets finance and admin read, but nobody else', async () => {
    expect(await status('GET', '/api/temporary-customers', finance)).toBe(200);
    expect(await status('GET', '/api/temporary-customers', adminView)).toBe(200);
    expect(await status('GET', '/api/temporary-customers', none)).toBe(403);
  });

  it('only lets admin control create, edit or convert', async () => {
    for (const [method, path] of [
      ['POST', '/api/temporary-customers'],
      ['PUT', '/api/temporary-customers/t1'],
      ['POST', '/api/temporary-customers/t1/convert'],
    ]) {
      expect(await status(method, path, adminControl)).toBe(200);
      expect(await status(method, path, adminView)).toBe(403);
      expect(await status(method, path, finance)).toBe(403);
    }
  });
});

describe('quotation access', () => {
  it('requires finance rights', async () => {
    expect(await status('GET', '/api/quotations', finance)).toBe(200);
    expect(await status('POST', '/api/quotations', none)).toBe(403);
    expect(await status('GET', '/api/quotation-pdf', none)).toBe(403);
  });

  it('lets finance search customers without opening the customers API', async () => {
    expect(await status('GET', '/api/customers/search', finance)).toBe(200);
    expect(await status('GET', '/api/customers', finance)).toBe(403);
  });
});
