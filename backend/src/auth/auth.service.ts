import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { mapUser } from '../common/mappers';

const FALLBACK_SECRET = 'academiasync-dev-secret-key-at-least-32-chars';
const STUDENT_ID_REGEX = /^[A-Za-z0-9-]{4,30}$/;

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private notifications: NotificationsService,
  ) {}

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  getRegistrationPolicy() {
    const raw = process.env.ALLOWED_STUDENT_EMAIL_DOMAINS || '';
    const allowed_email_domains = raw
      .split(',')
      .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
      .filter(Boolean);
    return {
      allowed_email_domains,
      student_id_required: true,
    };
  }

  private async issueTokens(user: any) {
    const secret = process.env.JWT_ACCESS_SECRET || FALLBACK_SECRET;
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email, role: user.role },
      { secret, expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '8h' },
    );
    const refreshToken = randomBytes(48).toString('hex');
    const days = Number(process.env.REFRESH_TOKEN_DAYS || 7);
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(refreshToken),
        expiresAt: new Date(Date.now() + days * 86400000),
      },
    });
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
    };
  }

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase().trim();
    const firstName = (dto.firstName || dto.first_name || '').trim();
    const lastName = (dto.lastName || dto.last_name || '').trim();
    const institutionalId = (dto.institutionalId || dto.institutional_id || '').trim();
    const verificationProofUrl =
      (dto.verificationProofUrl || dto.verification_proof_url || '').trim() || null;
    const verificationProofName =
      (dto.verificationProofName || dto.verification_proof_name || '').trim() || null;

    if (firstName.length < 2) throw new BadRequestException('First name must be at least 2 characters.');
    if (lastName.length < 2) throw new BadRequestException('Last name must be at least 2 characters.');
    if (!institutionalId || !STUDENT_ID_REGEX.test(institutionalId)) {
      throw new BadRequestException(
        'A valid Student ID is required (4–30 letters, numbers, or hyphens, e.g. 2026-01234).',
      );
    }

    const policy = this.getRegistrationPolicy();
    if (policy.allowed_email_domains.length > 0) {
      const domain = email.split('@')[1] || '';
      if (!policy.allowed_email_domains.includes(domain)) {
        throw new BadRequestException(
          `Student registration requires an institutional email (${policy.allowed_email_domains.map((d) => '@' + d).join(', ')}).`,
        );
      }
    }

    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException('Email is already registered.');
    }
    const existingId = await this.prisma.profile.findFirst({
      where: { institutionalId: { equals: institutionalId, mode: 'insensitive' } },
    });
    if (existingId) {
      throw new ConflictException(`Student ID "${institutionalId}" is already registered.`);
    }

    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        role: 'STUDENT',
        verificationStatus: 'PENDING_VERIFICATION',
        verificationProofUrl,
        verificationProofName,
        profile: {
          create: {
            firstName,
            lastName,
            institutionalId,
            department: (dto.department || '').trim() || null,
            programOrTitle: (dto.programOrTitle || dto.program_or_title || '').trim() || null,
            contactNumber: dto.contactNumber || dto.contact_number || null,
          },
        },
      },
      include: { profile: true },
    });

    const admins = await this.prisma.user.findMany({
      where: { role: 'ADMIN', isActive: true },
      select: { id: true },
    });
    await this.notifications.createForMany(
      admins.map((a) => a.id),
      {
        type: 'STUDENT_VERIFICATION',
        title: `New student verification request: ${firstName} ${lastName}`,
        subtitle: `Student ID ${institutionalId} (${email}) is awaiting identity verification.`,
        link: '/admin/users?filter=PENDING_VERIFICATION',
      },
    );

    const tokens = await this.issueTokens(user);
    return {
      message: 'Student account created. Pending administrator verification.',
      user: mapUser(user),
      ...tokens,
    };
  }

  async updateVerificationProof(userId: number, dto: any) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (!user || user.role !== 'STUDENT') {
      throw new ForbiddenException('Only student accounts can submit student verification proofs.');
    }
    if (user.verificationStatus === 'VERIFIED') {
      throw new BadRequestException('Your student account is already verified.');
    }

    const nextId = String(dto.institutional_id ?? dto.institutionalId ?? '').trim();
    if (nextId) {
      if (!STUDENT_ID_REGEX.test(nextId)) {
        throw new BadRequestException(
          'Student ID must be 4–30 letters, numbers, or hyphens (e.g. 2026-01234).',
        );
      }
      const conflictProfile = await this.prisma.profile.findFirst({
        where: {
          institutionalId: { equals: nextId, mode: 'insensitive' },
          userId: { not: userId },
        },
      });
      if (conflictProfile) {
        throw new ConflictException(`Student ID "${nextId}" is already registered to another account.`);
      }
      await this.prisma.profile.update({
        where: { userId },
        data: { institutionalId: nextId },
      });
    }

    const proofUrl = String(dto.verification_proof_url ?? dto.verificationProofUrl ?? '').trim() || user.verificationProofUrl;
    const proofName = String(dto.verification_proof_name ?? dto.verificationProofName ?? '').trim() || user.verificationProofName;

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        verificationStatus: 'PENDING_VERIFICATION',
        verificationProofUrl: proofUrl,
        verificationProofName: proofName,
        verificationNotes: null,
      },
      include: { profile: true },
    });

    const admins = await this.prisma.user.findMany({
      where: { role: 'ADMIN', isActive: true },
      select: { id: true },
    });
    await this.notifications.createForMany(
      admins.map((a) => a.id),
      {
        type: 'STUDENT_VERIFICATION',
        title: `Verification proof updated: ${updated.profile?.firstName || ''} ${updated.profile?.lastName || ''}`.trim(),
        subtitle: `Student ID ${updated.profile?.institutionalId || '—'} resubmitted for review.`,
        link: '/admin/users?filter=PENDING_VERIFICATION',
      },
    );

    return mapUser(updated);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
      include: { profile: true },
    });
    if (!user || !user.isActive || !(await argon2.verify(user.passwordHash, dto.password))) {
      throw new UnauthorizedException('Invalid email or password.');
    }
    const tokens = await this.issueTokens(user);
    return { user: mapUser(user), ...tokens };
  }

  async refresh(token: string) {
    if (!token) throw new BadRequestException('refresh_token is required.');
    const tokenHash = this.hashToken(token);
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { include: { profile: true } } },
    });
    if (!record || record.revokedAt || record.expiresAt <= new Date() || !record.user.isActive) {
      throw new UnauthorizedException('Refresh token is invalid, expired, or revoked.');
    }
    const secret = process.env.JWT_ACCESS_SECRET || FALLBACK_SECRET;
    return this.prisma.$transaction(async (tx) => {
      await tx.refreshToken.update({
        where: { id: record.id },
        data: { revokedAt: new Date() },
      });
      const accessToken = await this.jwt.signAsync(
        { sub: record.user.id, email: record.user.email, role: record.user.role },
        { secret, expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '8h' },
      );
      const refreshToken = randomBytes(48).toString('hex');
      await tx.refreshToken.create({
        data: {
          userId: record.user.id,
          tokenHash: this.hashToken(refreshToken),
          expiresAt: new Date(Date.now() + Number(process.env.REFRESH_TOKEN_DAYS || 7) * 86400000),
        },
      });
      return {
        access_token: accessToken,
        refresh_token: refreshToken,
        accessToken,
        refreshToken,
        tokenType: 'Bearer',
        user: mapUser(record.user),
      };
    });
  }

  async logout(token?: string) {
    if (token) {
      const tokenHash = this.hashToken(token);
      const record = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
      if (record && !record.revokedAt) {
        await this.prisma.refreshToken.update({
          where: { id: record.id },
          data: { revokedAt: new Date() },
        });
      }
    }
    return { message: 'Session revoked.' };
  }

  async me(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (!user) throw new UnauthorizedException();
    return mapUser(user);
  }
}
