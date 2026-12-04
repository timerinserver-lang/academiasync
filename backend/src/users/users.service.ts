import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { mapUser } from '../common/mappers';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async list(role?: string, actor?: any) {
    const where: any = role ? { role: role.toUpperCase() } : {};
    if (actor?.role === 'STUDENT') {
      where.OR = [{ role: { in: ['INSTRUCTOR', 'ADMIN'] } }, { id: actor.sub }];
    }
    const users = await this.prisma.user.findMany({
      where,
      include: { profile: true },
      orderBy: { id: 'asc' },
    });
    return users.map(mapUser);
  }

  async create(dto: any) {
    const email = String(dto.email).toLowerCase().trim();
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException('Email is already registered.');
    }
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const created = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        role: dto.role,
        isActive: true,
        profile: {
          create: {
            firstName: dto.firstName || dto.first_name || 'User',
            lastName: dto.lastName || dto.last_name || '',
            institutionalId: dto.institutionalId || dto.institutional_id || null,
            department: dto.department || 'CCIS',
            programOrTitle: dto.programOrTitle || dto.program_or_title || null,
            contactNumber: dto.contactNumber || dto.contact_number || null,
          },
        },
      },
      include: { profile: true },
    });
    return mapUser(created);
  }

  async getProfile(id: number) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { profile: true },
    });
    if (!user) throw new NotFoundException('Profile not found.');
    return mapUser(user);
  }

  async updateProfile(id: number, data: any) {
    await this.getProfile(id);
    await this.prisma.profile.update({
      where: { userId: id },
      data: {
        firstName: data.firstName ?? data.first_name,
        lastName: data.lastName ?? data.last_name,
        institutionalId: data.institutionalId ?? data.institutional_id,
        department: data.department,
        programOrTitle: data.programOrTitle ?? data.program_or_title,
        contactNumber: data.contactNumber ?? data.contact_number,
      },
    });
    return this.getProfile(id);
  }
}
