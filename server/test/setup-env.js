// Tests run against a throwaway database on a local Postgres (TEST_DATABASE_URL points at the server).
const base = process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:5432/postgres';
const url = new URL(base);
url.pathname = `/roomdekho_test_${process.pid}`;
process.env.TEST_ADMIN_DATABASE_URL = base;
process.env.DATABASE_URL = url.toString();
process.env.NODE_ENV = 'test';
process.env.BCRYPT_COST = '4';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.AUTH_PROVIDER = 'local';
process.env.STORAGE_PROVIDER = 'local';
process.env.LOCAL_UPLOAD_BASE_URL = 'http://localhost:4000';
process.env.SITE_URL = 'http://localhost:5173';
