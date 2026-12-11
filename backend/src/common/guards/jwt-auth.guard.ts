import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { ALLOW_UNVERIFIED_KEY } from '../decorators/allow-unverified.decorator';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private jwt: JwtService,
    private prisma: PrismaService,
    private reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const authHeader: string = req.headers?.authorization || '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
    if (!token) {
      throw new UnauthorizedException('Missing or invalid authorization token.');
    }

    let payload: any;
    try {
      payload = await this.jwt.verifyAsync(token, {
        secret:
          process.env.JWT_ACCESS_SECRET ||
          'academiasync-dev-secret-key-at-least-32-chars',
      });
    } catch {
      throw new UnauthorizedException('Your session has expired. Please sign in again.');
    }

    const dbUser = await this.prisma.user.findUnique({
      where: { id: Number(payload.sub) },
      select: { id: true, email: true, role: true, isActive: true, verificationStatus: true },
    });

    if (!dbUser || !dbUser.isActive) {
      throw new UnauthorizedException('User account is inactive or no longer exists.');
    }

    const allowUnverified = this.reflector.getAllAndOverride<boolean>(ALLOW_UNVERIFIED_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (
      !allowUnverified &&
      dbUser.role === 'STUDENT' &&
      dbUser.verificationStatus !== 'VERIFIED'
    ) {
      throw new ForbiddenException(
        'Account verification pending. Please wait for an administrator to verify your student identity.',
      );
    }

    req.user = {
      ...payload,
      sub: dbUser.id,
      email: dbUser.email,
      role: dbUser.role,
      verificationStatus: dbUser.verificationStatus,
    };
    return true;
  }
}
