import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { dbQuery } from './db.ts';
import { getTableColumnSet, pickColumn } from './introspect.ts';

let ephemeralJwtSecret: string | null = null;

function getJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  if (!ephemeralJwtSecret) {
    ephemeralJwtSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralJwtSecret;
}

export interface AuthUser {
  userId: number | string;
  username: string;
  email: string | null;
  fullName: string | null;
  roleId: number | string | null;
  roleName: string;
  storeId: number | string | null;
  storeName: string | null;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function signToken(user: AuthUser): string {
  return jwt.sign(user, getJwtSecret(), { expiresIn: '8h' });
}

export function verifyToken(token: string): AuthUser | null {
  try {
    return jwt.verify(token, getJwtSecret()) as AuthUser;
  } catch {
    return null;
  }
}

export function attachAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const user = verifyToken(token);
    if (user) {
      req.user = user;
    }
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  attachAuth(req, res, () => {
    if (!req.user) {
      res.status(401).json({
        error: 'Authentication required. Please sign in with a valid SALES STORE account.',
      });
      return;
    }
    next();
  });
}

export function requireWriteRole(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    const role = (req.user?.roleName || '').toLowerCase();
    if (role.includes('viewer') || role.includes('guest') || role.includes('read_only')) {
      res.status(403).json({
        error: `Role "${req.user?.roleName}" does not have write permissions for this action.`,
      });
      return;
    }
    next();
  });
}

export function verifyPasswordCandidate(plain: string, storedHash: string): boolean {
  if (!storedHash || !plain) return false;

  // bcrypt format ($2a$, $2b$, $2y$)
  if (/^\$2[aby]\$\d{2}\$/.test(storedHash)) {
    return bcrypt.compareSync(plain, storedHash);
  }

  // Node scrypt format (salt:hash)
  if (storedHash.includes(':') && storedHash.length > 40) {
    const [salt, keyHex] = storedHash.split(':');
    if (salt && keyHex) {
      const derived = crypto.scryptSync(plain, salt, 64);
      const keyBuf = Buffer.from(keyHex, 'hex');
      if (derived.length === keyBuf.length) {
        return crypto.timingSafeEqual(derived, keyBuf);
      }
    }
  }

  // SHA-256 hex digest fallback if academic seed used pgcrypto/sha256
  if (/^[a-f0-9]{64}$/i.test(storedHash)) {
    const sha = crypto.createHash('sha256').update(plain).digest('hex');
    return crypto.timingSafeEqual(Buffer.from(sha, 'hex'), Buffer.from(storedHash.toLowerCase(), 'hex'));
  }

  return false;
}

export async function authenticateUser(identifier: string, password: string): Promise<{
  user?: AuthUser;
  error?: string;
}> {
  const userCols = await getTableColumnSet('users');
  if (userCols.size === 0) {
    return { error: 'The users table does not exist in the connected database.' };
  }

  const idCol = pickColumn(userCols, ['user_id', 'id']) ?? 'id';
  const usernameCol = pickColumn(userCols, ['username', 'user_name', 'name']);
  const emailCol = pickColumn(userCols, ['email', 'user_email']);
  const fullNameCol = pickColumn(userCols, ['full_name', 'name', 'display_name']);
  const passCol = pickColumn(userCols, ['password_hash', 'password', 'hashed_password']);
  const roleIdCol = pickColumn(userCols, ['role_id']);
  const storeIdCol = pickColumn(userCols, ['store_id']);
  const activeCol = pickColumn(userCols, ['is_active', 'active', 'status']);

  if (!passCol || (!usernameCol && !emailCol)) {
    return { error: 'Incompatible users table structure: missing credential or identifier columns.' };
  }

  const whereParts: string[] = [];
  if (emailCol) whereParts.push(`LOWER(u."${emailCol}") = LOWER($1)`);
  if (usernameCol) whereParts.push(`LOWER(u."${usernameCol}") = LOWER($1)`);

  const roleCols = await getTableColumnSet('roles');
  const rolePk = pickColumn(roleCols, ['role_id', 'id']) ?? 'role_id';
  const roleNameCol = pickColumn(roleCols, ['role_name', 'name', 'title']) ?? 'role_name';

  const storeCols = await getTableColumnSet('stores');
  const storePk = pickColumn(storeCols, ['store_id', 'id']) ?? 'store_id';
  const storeNameCol = pickColumn(storeCols, ['store_name', 'name']) ?? 'store_name';

  const hasRoles = roleCols.size > 0 && Boolean(roleIdCol);
  const hasStores = storeCols.size > 0 && Boolean(storeIdCol);

  const sql = `
    SELECT
      u."${idCol}" AS user_id,
      ${usernameCol ? `u."${usernameCol}"` : 'NULL'} AS username,
      ${emailCol ? `u."${emailCol}"` : 'NULL'} AS email,
      ${fullNameCol ? `u."${fullNameCol}"` : 'NULL'} AS full_name,
      u."${passCol}" AS password_hash,
      ${roleIdCol ? `u."${roleIdCol}"` : 'NULL'} AS role_id,
      ${storeIdCol ? `u."${storeIdCol}"` : 'NULL'} AS store_id,
      ${activeCol ? `u."${activeCol}"` : 'true'} AS active_val,
      ${hasRoles ? `r."${roleNameCol}"` : `'Staff'`} AS role_name,
      ${hasStores ? `s."${storeNameCol}"` : 'NULL'} AS store_name
    FROM public.users u
    ${hasRoles ? `LEFT JOIN public.roles r ON r."${rolePk}" = u."${roleIdCol}"` : ''}
    ${hasStores ? `LEFT JOIN public.stores s ON s."${storePk}" = u."${storeIdCol}"` : ''}
    WHERE ${whereParts.join(' OR ')}
    LIMIT 1
  `;

  const result = await dbQuery<Record<string, unknown>>(sql, [identifier.trim()]);
  const row = result.rows[0];
  if (!row) {
    return { error: 'Invalid credentials.' };
  }

  if (row.active_val === false || row.active_val === 'inactive' || row.active_val === 'disabled') {
    return { error: 'This account is inactive. Contact a store administrator.' };
  }

  const storedHash = String(row.password_hash ?? '');
  let valid = verifyPasswordCandidate(password, storedHash);

  // If the academic seed used pgcrypto crypt() in PostgreSQL ($2a$ or $1$), verify via pgcrypto if available
  if (!valid && storedHash.startsWith('$')) {
    try {
      const cryptCheck = await dbQuery<{ matched: boolean }>(
        `SELECT (crypt($1, $2) = $2) AS matched`,
        [password, storedHash]
      );
      valid = Boolean(cryptCheck.rows[0]?.matched);
    } catch {
      // pgcrypto not installed, ignore
    }
  }

  if (!valid) {
    return { error: 'Invalid credentials.' };
  }

  const user: AuthUser = {
    userId: row.user_id as number | string,
    username: String(row.username || row.email || `user_${row.user_id}`),
    email: row.email ? String(row.email) : null,
    fullName: row.full_name ? String(row.full_name) : null,
    roleId: row.role_id as number | string | null,
    roleName: String(row.role_name || 'Staff'),
    storeId: row.store_id as number | string | null,
    storeName: row.store_name ? String(row.store_name) : null,
  };

  return { user };
}
