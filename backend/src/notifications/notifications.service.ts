import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class NotificationsService {
  constructor(private prisma: PrismaService) {}

  private mapNotification(n: any) {
    return {
      id: n.id,
      user_id: n.userId,
      type: n.type,
      title: n.title,
      subtitle: n.subtitle ?? null,
      link: n.link ?? null,
      is_read: n.isRead,
      created_at: n.createdAt,
    };
  }

  async create(
    userId: number,
    payload: { type: string; title: string; subtitle?: string | null; link?: string | null },
  ) {
    const created = await this.prisma.notification.create({
      data: {
        userId,
        type: payload.type,
        title: payload.title,
        subtitle: payload.subtitle ?? null,
        link: payload.link ?? null,
      },
    });
    return this.mapNotification(created);
  }

  async createForMany(
    userIds: number[],
    payload: { type: string; title: string; subtitle?: string | null; link?: string | null },
  ) {
    const uniqueIds = [...new Set(userIds.filter((id) => id > 0))];
    if (uniqueIds.length === 0) return;
    await this.prisma.notification.createMany({
      data: uniqueIds.map((userId) => ({
        userId,
        type: payload.type,
        title: payload.title,
        subtitle: payload.subtitle ?? null,
        link: payload.link ?? null,
      })),
    });
  }

  async listForUser(userId: number) {
    const [items, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.prisma.notification.count({
        where: { userId, isRead: false },
      }),
    ]);
    return {
      items: items.map((n) => this.mapNotification(n)),
      unread_count: unreadCount,
    };
  }

  async markRead(id: number, userId: number) {
    const existing = await this.prisma.notification.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Notification not found.');
    if (existing.userId !== userId) throw new ForbiddenException('Access denied.');
    const updated = await this.prisma.notification.update({
      where: { id },
      data: { isRead: true },
    });
    return this.mapNotification(updated);
  }

  async markAllRead(userId: number) {
    await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return { message: 'All notifications marked as read.' };
  }
}
