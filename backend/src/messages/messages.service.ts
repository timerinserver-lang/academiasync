import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { fullNameOf } from '../common/mappers';

@Injectable()
export class MessagesService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  private mapMessage(m: any) {
    return {
      id: m.id,
      sender_id: m.senderId,
      recipient_id: m.recipientId,
      course_id: m.courseId,
      subject: m.subject,
      body: m.body,
      is_read: m.isRead,
      sent_at: m.sentAt,
      sender_name: fullNameOf(m.sender),
      sender_role: m.sender?.role,
      recipient_name: fullNameOf(m.recipient),
      recipient_role: m.recipient?.role,
      course_code: m.course?.courseCode ?? null,
    };
  }

  async list(actor: any) {
    const rows = await this.prisma.message.findMany({
      where: { OR: [{ senderId: actor.sub }, { recipientId: actor.sub }] },
      include: {
        sender: { include: { profile: true } },
        recipient: { include: { profile: true } },
        course: true,
      },
      orderBy: { sentAt: 'desc' },
    });
    return rows.map((m) => this.mapMessage(m));
  }

  async send(dto: any, actor: any) {
    const recipientId = Number(dto.recipientId || dto.recipient_id);
    const courseId = dto.courseId || dto.course_id ? Number(dto.courseId || dto.course_id) : null;
    const subject = String(dto.subject || '').trim();
    const body = String(dto.body || '').trim();

    if (!recipientId) throw new BadRequestException('recipient_id is required.');
    if (recipientId === actor.sub) throw new BadRequestException('You cannot message yourself.');
    if (subject.length < 3) throw new BadRequestException('Subject must be at least 3 characters.');
    if (body.length < 5) throw new BadRequestException('Message body must be at least 5 characters.');

    const recipient = await this.prisma.user.findUnique({ where: { id: recipientId } });
    if (!recipient || !recipient.isActive) throw new NotFoundException('Recipient not found.');
    if (actor.role === 'STUDENT' && recipient.role === 'STUDENT') {
      throw new ForbiddenException('Students can only message instructors and administrators.');
    }

    const created = await this.prisma.message.create({
      data: { senderId: actor.sub, recipientId, courseId, subject, body },
      include: {
        sender: { include: { profile: true } },
        recipient: { include: { profile: true } },
        course: true,
      },
    });
    await this.notifications.create(recipientId, {
      type: 'MESSAGE',
      title: subject,
      subtitle: `From ${fullNameOf(created.sender)}${created.course ? ` (${created.course.courseCode})` : ''}`,
      link: '/messages',
    });
    return this.mapMessage(created);
  }

  async markRead(id: number, actor: any) {
    const msg = await this.prisma.message.findUnique({ where: { id } });
    if (!msg) throw new NotFoundException('Message not found.');
    if (msg.recipientId !== actor.sub && actor.role !== 'ADMIN') {
      throw new ForbiddenException('Only the recipient can mark this message as read.');
    }
    return this.prisma.message.update({ where: { id }, data: { isRead: true } });
  }
}
