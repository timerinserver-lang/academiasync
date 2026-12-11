import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { mapUser } from '../common/mappers';

const FALLBACK_SECRET = 'academiasync-dev-secret-key-at-least-32-chars';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
  ) {}

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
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
    if (firstName.length < 2) throw new BadRequestException('First name must be at least 2 characters.');
    if (lastName.length < 2) throw new BadRequestException('Last name must be at least 2 characters.');

    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException('Email is already registered.');
    }
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        role: 'STUDENT',
        profile: {
          create: {
            firstName,
            lastName,
            institutionalId: dto.institutionalId || dto.institutional_id || null,
            department: dto.department || 'CCIS',
            programOrTitle: (dto.programOrTitle || dto.program_or_title || '').trim() || null,
            contactNumber: dto.contactNumber || dto.contact_number || null,
          },
        },
      },
      include: { profile: true },
    });
    const tokens = await this.issueTokens(user);
    return { message: 'Student account created.', user: mapUser(user), ...tokens };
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
