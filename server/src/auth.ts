import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Role, User } from '../../shared/types';

export type AuthUser = User;

type TokenPayload = {
  sub: string;
  role: Role;
  email: string;
  name: string;
  companyId?: string;
};

function secret(): string {
  return process.env.JWT_SECRET || 'mull-iron-dev-only-change-me';
}

export function hashRounds(): number {
  return process.env.NODE_ENV === 'test' ? 4 : 10;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, hashRounds());
}

export async function checkPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signToken(user: AuthUser): string {
  const payload: TokenPayload = {
    sub: user.id,
    role: user.role,
    email: user.email,
    name: user.name,
    companyId: user.companyId,
  };
  return jwt.sign(payload, secret(), { expiresIn: '30d' });
}

export function readToken(token: string): TokenPayload {
  const decoded = jwt.verify(token, secret());
  if (typeof decoded === 'string' || !decoded.sub || !decoded.role) {
    throw new Error('Invalid token');
  }
  return decoded as TokenPayload;
}
