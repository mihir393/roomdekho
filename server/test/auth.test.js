import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startDb, stopDb, clearDb, api, makeUser, login, auth } from './helpers.js';
import { User, OwnerProfile } from '../src/models/index.js';
import { seedAdmin } from '../scripts/seedAdmin.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

describe('auth', () => {
  it('registers a seeker, never returns the password hash, and sets an httpOnly refresh cookie', async () => {
    const res = await api().post('/api/v1/auth/register').send({ name: 'Asha', email: 'ASHA@Example.com', password: 'secret123' });
    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.user.email).toBe('asha@example.com');
    expect(res.body.user.role).toBe('seeker');
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenVersion/);
    const cookie = res.headers['set-cookie'].join(';');
    expect(cookie).toMatch(/rd_refresh=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it('validates password strength and email with field errors in the standard format', async () => {
    const res = await api().post('/api/v1/auth/register').send({ name: 'A', email: 'nope', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.fields).toHaveProperty('email');
    expect(res.body.error.fields).toHaveProperty('password');
    const r2 = await api().post('/api/v1/auth/register').send({ name: 'Asha', email: 'a@b.co', password: 'onlyletters' });
    expect(r2.body.error.fields.password).toMatch(/number/);
  });

  it('registers an owner as pending with an E.164 WhatsApp number', async () => {
    const res = await api().post('/api/v1/auth/register-owner').send({
      name: 'Ravi Kumar', email: 'ravi@test.dev', phone: '98765 43210', whatsappNumber: '098765-43211', password: 'Password1',
    });
    expect(res.status).toBe(201);
    expect(res.body.user.ownerProfile.verificationStatus).toBe('pending');
    const profile = await OwnerProfile.findOne({ userId: res.body.user._id });
    expect(profile.whatsappNumber).toBe('+919876543211');
    const user = await User.findById(res.body.user._id);
    expect(user.phone).toBe('+919876543210');
  });

  it('rejects duplicate emails', async () => {
    await makeUser('seeker');
    const { email } = await makeUser('seeker');
    const res = await api().post('/api/v1/auth/register').send({ name: 'Dup', email, password: 'Password1' });
    expect(res.status).toBe(409);
  });

  it('logs in, returns /me, refreshes via cookie and logs out', async () => {
    const { email } = await makeUser('seeker');
    const agent = (await import('supertest')).default.agent((await import('./helpers.js')).app);
    const login1 = await agent.post('/api/v1/auth/login').send({ email, password: 'Password123' });
    expect(login1.status).toBe(200);
    const me = await agent.get('/api/v1/auth/me').set(auth(login1.body.accessToken));
    expect(me.body.user.email).toBe(email);
    const refreshed = await agent.post('/api/v1/auth/refresh');
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.accessToken).toBeTruthy();
    await agent.post('/api/v1/auth/logout');
    const after = await agent.post('/api/v1/auth/refresh');
    expect(after.status).toBe(401);
  });

  it('rejects wrong passwords', async () => {
    const { email } = await makeUser('seeker');
    const res = await api().post('/api/v1/auth/login').send({ email, password: 'Wrong1234' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('blocks suspended users at login and rejects their existing tokens', async () => {
    const { user, email } = await makeUser('seeker');
    const token = await login(email);
    await User.updateOne({ _id: user._id }, { status: 'suspended' });
    const me = await api().get('/api/v1/auth/me').set(auth(token));
    expect(me.status).toBe(403);
    const res = await api().post('/api/v1/auth/login').send({ email, password: 'Password123' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('rejects requests with missing or tampered tokens', async () => {
    expect((await api().get('/api/v1/auth/me')).status).toBe(401);
    expect((await api().get('/api/v1/auth/me').set(auth('abc.def.ghi'))).status).toBe(401);
  });

  it('admin login is separate: non-admins are rejected there and admins cannot use the main login', async () => {
    const { email: seekerEmail } = await makeUser('seeker');
    const r1 = await api().post('/api/v1/admin/auth/login').send({ email: seekerEmail, password: 'Password123' });
    expect(r1.status).toBe(403);
    await seedAdmin({ email: 'root@test.dev', password: 'Admin12345' });
    const r2 = await api().post('/api/v1/admin/auth/login').send({ email: 'root@test.dev', password: 'Admin12345' });
    expect(r2.status).toBe(200);
    expect(r2.body.user.role).toBe('admin');
    const r3 = await api().post('/api/v1/auth/login').send({ email: 'root@test.dev', password: 'Admin12345' });
    expect(r3.status).toBe(403);
  });

  it('seed:admin is idempotent and refuses weak passwords', async () => {
    const a = await seedAdmin({ email: 'boss@test.dev', password: 'Admin12345' });
    const b = await seedAdmin({ email: 'boss@test.dev', password: 'Admin12345' });
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    await expect(seedAdmin({ email: 'x@test.dev', password: 'weak' })).rejects.toThrow();
  });

  it('has no public admin signup', async () => {
    const res = await api().post('/api/v1/auth/register').send({ name: 'Hacker', email: 'h@test.dev', password: 'Password1', role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('seeker');
  });
});
