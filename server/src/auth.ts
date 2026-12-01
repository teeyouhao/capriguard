import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import type { Db } from "./db.js";

/**
 * Session-based authentication.
 *  - Passwords hashed with bcrypt (never stored in plaintext).
 *  - Sessions are random tokens stored server-side; the client only holds an
 *    Http-only SameSite=Lax cookie (Secure in production).
 *  - Generic error messages: never reveal whether an account exists.
 *  - Login rate-limited per IP.
 *  - Users are seeded from ADMIN_USERNAME/ADMIN_PASSWORD env vars at startup
 *    (createUsersFromEnv) — no credentials live in the repository.
 */

export type UserRole = "owner" | "supervisor" | "viewer";

export interface SessionUser {
  id: number;
  username: string;
  role: UserRole;
}

export interface UserRecord extends SessionUser {
  passwordHash: string;
}

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

export class AuthService {
  private sessions = new Map<string, { user: SessionUser; expiresAt: number }>();
  private loginAttempts = new Map<string, { count: number; windowStart: number }>();

  constructor(private db: Db) {
    // Sweep expired sessions periodically.
    setInterval(() => this.sweepExpiredSessions(), 15 * 60 * 1000).unref();
  }

  // ---- users ----

  createUser(username: string, password: string, role: UserRole): void {
    if (password.length < 8) throw new Error("Password must be at least 8 characters");
    const hash = bcrypt.hashSync(password, 10);
    this.db.insertUser({ username, passwordHash: hash, role });
  }

  verifyCredentials(username: string, password: string): SessionUser | null {
    const user = this.db.findUserByUsername(username);
    if (!user) {
      // Burn comparable time so missing accounts look like wrong passwords.
      bcrypt.compareSync(password, "$2a$10$C6UzMDM.H6dfI/f/IKcEeO7ZBkU3GnFVZqFqzZiVkFqFqFqFqFqFq");
      return null;
    }
    const ok = bcrypt.compareSync(password, user.passwordHash);
    return ok ? { id: user.id, username: user.username, role: user.role as UserRole } : null;
  }

  // ---- rate limiting ----

  isRateLimited(ip: string): boolean {
    const now = Date.now();
    const rec = this.loginAttempts.get(ip);
    if (!rec || now - rec.windowStart > 15 * 60 * 1000) {
      this.loginAttempts.set(ip, { count: 1, windowStart: now });
      return false;
    }
    rec.count += 1;
    return rec.count > 8; // 8 attempts per 15 min
  }

  clearRateLimit(ip: string): void {
    this.loginAttempts.delete(ip);
  }

  // ---- sessions ----

  createSession(user: SessionUser): { token: string; maxAgeMs: number } {
    const token = crypto.randomBytes(32).toString("hex");
    this.sessions.set(token, { user, expiresAt: Date.now() + SESSION_TTL_MS });
    return { token, maxAgeMs: SESSION_TTL_MS };
  }

  getSession(token: string | undefined): SessionUser | null {
    if (!token) return null;
    const rec = this.sessions.get(token);
    if (!rec) return null;
    if (Date.now() > rec.expiresAt) {
      this.sessions.delete(token);
      return null;
    }
    return rec.user;
  }

  destroySession(token: string | undefined): void {
    if (token) this.sessions.delete(token);
  }

  sweepExpiredSessions(): void {
    const now = Date.now();
    for (const [token, rec] of this.sessions) {
      if (now > rec.expiresAt) this.sessions.delete(token);
    }
  }
}

/** Role permission helpers — enforced on the backend.
 *  Supervisor has full owner-level access by product decision; viewer is read-only. */
export function canEditGoat(role: UserRole): boolean {
  return role === "owner" || role === "supervisor";
}

export function canOverrideHealth(role: UserRole): boolean {
  return role === "owner" || role === "supervisor";
}

export function canAcknowledgeAlerts(role: UserRole): boolean {
  return role === "owner" || role === "supervisor";
}

export function canCompleteActions(role: UserRole): boolean {
  return role === "owner" || role === "supervisor";
}

export function canVerifyPresence(role: UserRole): boolean {
  return role === "owner" || role === "supervisor";
}

export function canView(role: UserRole): boolean {
  return role === "owner" || role === "supervisor" || role === "viewer";
}
