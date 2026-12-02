import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { UserRepository } from '../repositories/userRepository';
import { UserSessionRepository } from '../repositories/userSessionRepository';
import { AuditLogRepository } from '../repositories/auditLogRepository';
import { IUser } from '../models/User';

const JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'room_default_jwt_access_secret_development_only';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'room_default_jwt_refresh_secret_development_only';
const JWT_ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRY || process.env.JWT_ACCESS_EXPIRES_IN || '15m';
const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRY || process.env.JWT_REFRESH_EXPIRES_IN || '7d';

export interface TokenPayload {
  uid: string;
  sub: string;
  email: string;
  username: string;
  displayName: string;
  role: 'user' | 'standard' | 'admin';
}

export class AuthService {
  static async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, 12);
  }

  static async verifyPassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  static generateAccessToken(user: IUser): string {
    const payload: TokenPayload = {
      uid: user._id.toString(),
      sub: user._id.toString(),
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
    };
    return jwt.sign(payload, JWT_ACCESS_SECRET, { expiresIn: JWT_ACCESS_EXPIRES_IN as any });
  }

  static generateRefreshToken(user: IUser): string {
    const payload = {
      uid: user._id.toString(),
      sub: user._id.toString(),
      type: 'refresh',
    };
    return jwt.sign(payload, JWT_REFRESH_SECRET, { expiresIn: JWT_REFRESH_EXPIRES_IN as any });
  }

  static hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  static verifyAccessToken(token: string): TokenPayload | null {
    try {
      return jwt.verify(token, JWT_ACCESS_SECRET) as TokenPayload;
    } catch {
      return null;
    }
  }

  static verifyRefreshToken(token: string): { uid: string; sub: string } | null {
    try {
      return jwt.verify(token, JWT_REFRESH_SECRET) as { uid: string; sub: string };
    } catch {
      return null;
    }
  }

  static async register(params: {
    email: string;
    password: string;
    displayName: string;
    username?: string;
    ipAddress?: string;
  }): Promise<{ user: IUser; accessToken: string; refreshToken: string }> {
    const { email, password, displayName, username, ipAddress } = params;

    const existingEmail = await UserRepository.findByEmail(email);
    if (existingEmail) {
      throw new Error('An account already exists with this email. Sign in instead.');
    }

    const cleanUsername = (username || displayName.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'member').trim();
    const existingUsername = await UserRepository.findByUsernameLower(cleanUsername.toLowerCase());
    if (existingUsername) {
      throw new Error('This username is already taken. Please choose another.');
    }

    const passwordHash = await this.hashPassword(password);
    const user = await UserRepository.create({
      email,
      username: cleanUsername,
      usernameLower: cleanUsername.toLowerCase(),
      displayName,
      passwordHash,
      role: 'user',
      accountStatus: 'active',
      emailVerified: true, // Seamless UX for demo / production
    });

    const accessToken = this.generateAccessToken(user);
    const refreshToken = this.generateRefreshToken(user);
    const refreshTokenHash = this.hashToken(refreshToken);

    const refreshExpiryDate = new Date();
    refreshExpiryDate.setDate(refreshExpiryDate.getDate() + 30);

    await UserSessionRepository.createSession({
      userId: user._id.toString(),
      refreshTokenHash,
      ipAddress,
      expiresAt: refreshExpiryDate,
    });

    await AuditLogRepository.log({
      userId: user._id.toString(),
      action: 'USER_REGISTER',
      collectionName: 'users',
      documentId: user._id.toString(),
      ipAddress,
    });

    return { user, accessToken, refreshToken };
  }

  static async login(params: {
    email: string;
    password: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{ user: IUser; accessToken: string; refreshToken: string }> {
    const { email, password, ipAddress, userAgent } = params;

    const user = await UserRepository.findByEmail(email);
    if (!user) {
      throw new Error('The email or password is incorrect.');
    }

    const isValidPassword = await this.verifyPassword(password, user.passwordHash);
    if (!isValidPassword) {
      await AuditLogRepository.log({
        action: 'LOGIN_FAILURE',
        collectionName: 'users',
        status: 'failure',
        details: { email },
        ipAddress,
      });
      throw new Error('The email or password is incorrect.');
    }

    if (user.accountStatus === 'suspended') {
      throw new Error('This user account has been suspended. Please contact support.');
    }

    await UserRepository.updateLastActive(user._id.toString());

    const accessToken = this.generateAccessToken(user);
    const refreshToken = this.generateRefreshToken(user);
    const refreshTokenHash = this.hashToken(refreshToken);

    const refreshExpiryDate = new Date();
    refreshExpiryDate.setDate(refreshExpiryDate.getDate() + 30);

    await UserSessionRepository.createSession({
      userId: user._id.toString(),
      refreshTokenHash,
      ipAddress,
      userAgent,
      expiresAt: refreshExpiryDate,
    });

    await AuditLogRepository.log({
      userId: user._id.toString(),
      action: 'LOGIN_SUCCESS',
      collectionName: 'users',
      documentId: user._id.toString(),
      ipAddress,
    });

    return { user, accessToken, refreshToken };
  }

  static async refreshToken(refreshTokenString: string): Promise<{ accessToken: string; newRefreshToken?: string }> {
    const decoded = this.verifyRefreshToken(refreshTokenString);
    if (!decoded || !decoded.uid) {
      throw new Error('Invalid or expired refresh token');
    }

    const tokenHash = this.hashToken(refreshTokenString);
    const session = await UserSessionRepository.findValidSession(decoded.uid, tokenHash);
    if (!session) {
      throw new Error('Session has been revoked or expired');
    }

    const user = await UserRepository.findById(decoded.uid);
    if (!user || user.accountStatus === 'suspended') {
      throw new Error('User account not found or suspended');
    }

    await UserSessionRepository.touchSession(session._id.toString());
    const accessToken = this.generateAccessToken(user);

    return { accessToken };
  }

  static async logout(userId: string, refreshTokenString?: string): Promise<void> {
    if (refreshTokenString) {
      const tokenHash = this.hashToken(refreshTokenString);
      const session = await UserSessionRepository.findValidSession(userId, tokenHash);
      if (session) {
        await UserSessionRepository.revokeSession(session._id.toString());
      }
    } else {
      await UserSessionRepository.revokeAllUserSessions(userId);
    }

    await AuditLogRepository.log({
      userId,
      action: 'LOGOUT',
      collectionName: 'userSessions',
    });
  }

  static async requestPasswordReset(email: string): Promise<{ token: string; expiresAt: Date }> {
    const user = await UserRepository.findByEmail(email);
    if (!user) {
      // Return dummy token without revealing if email exists for security
      return { token: crypto.randomBytes(32).toString('hex'), expiresAt: new Date(Date.now() + 3600000) };
    }

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 3600000); // 1 hour

    await UserRepository.update(user._id.toString(), {
      passwordResetToken: token,
      passwordResetExpires: expiresAt,
    });

    await AuditLogRepository.log({
      userId: user._id.toString(),
      action: 'PASSWORD_RESET_REQUESTED',
      collectionName: 'users',
    });

    return { token, expiresAt };
  }

  static async confirmPasswordReset(token: string, newPass: string): Promise<boolean> {
    const user = await UserRepository.update(token, {}); // Will check token below
    const foundUser = await (await import('../models/User')).UserModel.findOne({
      passwordResetToken: token,
      passwordResetExpires: { $gt: new Date() },
    });

    if (!foundUser) {
      throw new Error('Invalid or expired password reset token');
    }

    const passwordHash = await this.hashPassword(newPass);
    foundUser.passwordHash = passwordHash;
    foundUser.passwordResetToken = null;
    foundUser.passwordResetExpires = null;
    await foundUser.save();

    await UserSessionRepository.revokeAllUserSessions(foundUser._id.toString());

    await AuditLogRepository.log({
      userId: foundUser._id.toString(),
      action: 'PASSWORD_RESET_COMPLETED',
      collectionName: 'users',
    });

    return true;
  }
}
