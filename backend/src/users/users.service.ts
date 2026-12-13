import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { mapUser } from '../common/mappers';
import {
  enrollmentMatchesInstructorSection,
  generateUniqueSectionJoinCode,
  nextAvailableSectionName,
} from '../common/section.util';

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  async list(role?: string, actor?: any) {
    const where: any = role ? { role: role.toUpperCase() } : {};
    if (actor?.role === 'STUDENT') {
      where.OR = [{ role: { in: ['INSTRUCTOR', 'ADMIN'] } }, { id: actor.sub }];
    }
    const users = await this.prisma.user.findMany({
      where,
      include: {
        profile: true,
        taughtCourses: { select: { id: true, courseCode: true, title: true } },
        courseAssignments: {
          include: { course: { select: { id: true, courseCode: true, title: true } } },
        },
      },
      orderBy: { id: 'asc' },
    });
    return users.map((u) => {
      const mapped = mapUser(u)!;
      if (u.role !== 'INSTRUCTOR') return mapped;
      const items: Array<{
        course_id: number;
        course_code: string;
        title: string;
        section_id?: number;
        section_name?: string;
        join_code?: string | null;
        is_primary: boolean;
      }> = [];
      const seenCourseIds = new Set<number>();
      for (const ci of u.courseAssignments) {
        seenCourseIds.add(ci.course.id);
        items.push({
          course_id: ci.course.id,
          course_code: ci.course.courseCode,
          title: ci.course.title,
          section_id: ci.id,
          section_name: ci.sectionName,
          join_code: ci.joinCode,
          is_primary: ci.isPrimary,
        });
      }
      for (const c of u.taughtCourses) {
        if (!seenCourseIds.has(c.id)) {
          items.push({
            course_id: c.id,
            course_code: c.courseCode,
            title: c.title,
            is_primary: true,
          });
        }
      }
      return {
        ...mapped,
        assigned_courses: items.sort(
          (a, b) => a.course_id - b.course_id || (a.section_id || 0) - (b.section_id || 0),
        ),
      };
    });
  }

  async syncInstructorCourses(userId: number, dto: any) {
    const instructor = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!instructor || instructor.role !== 'INSTRUCTOR' || !instructor.isActive) {
      throw new NotFoundException('Active instructor not found.');
    }

    const rawAssignments = Array.isArray(dto.assignments) ? dto.assignments : [];
    const rawCourseIds =
      rawAssignments.length > 0
        ? rawAssignments.map((a: any) => Number(a.course_id ?? a.courseId))
        : Array.isArray(dto.course_ids)
          ? dto.course_ids
          : Array.isArray(dto.courseIds)
            ? dto.courseIds
            : [];
    const courseIds: number[] = [
      ...new Set<number>(rawCourseIds.map((id: any) => Number(id)).filter((id: number) => id > 0)),
    ];
    const rawPrimaryIds = Array.isArray(dto.primary_course_ids)
      ? dto.primary_course_ids
      : Array.isArray(dto.primaryCourseIds)
        ? dto.primaryCourseIds
        : [];
    const primarySet = new Set<number>(rawPrimaryIds.map((id: any) => Number(id)));
    const sectionNameByCourse = new Map<number, string>();
    const rawSectionNames = dto.section_names || dto.sectionNames;
    if (rawSectionNames && typeof rawSectionNames === 'object') {
      for (const [k, v] of Object.entries(rawSectionNames)) {
        const val = String(v || '').trim();
        if (val) sectionNameByCourse.set(Number(k), val);
      }
    }
    for (const a of rawAssignments) {
      const cid = Number(a.course_id ?? a.courseId);
      const val = String(a.section_name ?? a.sectionName ?? '').trim();
      if (cid > 0 && val) sectionNameByCourse.set(cid, val);
      if (cid > 0 && (a.is_primary || a.isPrimary)) primarySet.add(cid);
    }

    if (courseIds.length > 0) {
      const found = await this.prisma.course.findMany({
        where: { id: { in: courseIds } },
        select: { id: true },
      });
      if (found.length !== courseIds.length) {
        throw new BadRequestException('One or more selected courses do not exist.');
      }
    }

    const currentlyAssigned = await this.prisma.course.findMany({
      where: {
        OR: [{ instructorId: userId }, { instructors: { some: { instructorId: userId } } }],
      },
      include: {
        instructors: true,
        enrollments: { include: { section: true } },
      },
    });

    for (const course of currentlyAssigned) {
      if (!courseIds.includes(course.id)) {
        const myLinks = course.instructors.filter((ci) => ci.instructorId === userId);
        const otherLinks = course.instructors.filter((ci) => ci.instructorId !== userId);
        if (otherLinks.length === 0) {
          throw new BadRequestException(
            `Cannot unassign from ${course.courseCode} because every course must have at least one instructor. Assign a replacement instructor first.`,
          );
        }
        const activeCount = course.enrollments.filter(
          (e) =>
            ['APPROVED', 'PENDING'].includes(e.enrollmentStatus) &&
            myLinks.some((ml) => enrollmentMatchesInstructorSection(e as any, userId, ml.id)),
        ).length;
        if (activeCount > 0) {
          throw new ConflictException(
            `Cannot unassign from ${course.courseCode} (${myLinks.map((m) => m.sectionName).join(', ') || 'assigned section'}) while ${activeCount} active/pending student(s) remain in that section. Reassign those students first.`,
          );
        }
      }
    }

    const resolvedPerCourse = new Map<
      number,
      { existing?: any; sectionName: string; joinCode?: string; wantsPrimary: boolean }
    >();
    for (const cid of courseIds) {
      const links = await this.prisma.courseInstructor.findMany({ where: { courseId: cid } });
      const existing = links.find((ci) => ci.instructorId === userId);
      const otherNames = links
        .filter((ci) => ci.instructorId !== userId)
        .map((ci) => ci.sectionName);
      const requestedName = sectionNameByCourse.get(cid);
      if (requestedName) {
        const dup = otherNames.some(
          (n) => n.trim().toLowerCase() === requestedName.toLowerCase(),
        );
        if (dup) {
          throw new ConflictException(
            `Section "${requestedName}" is already assigned to another instructor in this course.`,
          );
        }
      }
      const sectionName =
        requestedName || existing?.sectionName || nextAvailableSectionName(otherNames);
      const joinCode = existing ? undefined : await generateUniqueSectionJoinCode(this.prisma);
      const wantsPrimary = primarySet.has(cid) || links.length === 0;
      resolvedPerCourse.set(cid, { existing, sectionName, joinCode, wantsPrimary });
    }

    await this.prisma.$transaction(async (tx) => {
      for (const course of currentlyAssigned) {
        if (!courseIds.includes(course.id)) {
          await tx.courseInstructor.deleteMany({
            where: { courseId: course.id, instructorId: userId },
          });
          if (course.instructorId === userId) {
            const nextPrimary = course.instructors.find((ci) => ci.instructorId !== userId);
            if (nextPrimary) {
              await tx.courseInstructor.update({
                where: { id: nextPrimary.id },
                data: { isPrimary: true },
              });
              await tx.course.update({
                where: { id: course.id },
                data: { instructorId: nextPrimary.instructorId },
              });
            }
          }
        }
      }

      for (const cid of courseIds) {
        const plan = resolvedPerCourse.get(cid)!;
        if (plan.wantsPrimary) {
          await tx.courseInstructor.updateMany({
            where: { courseId: cid },
            data: { isPrimary: false },
          });
          await tx.course.update({ where: { id: cid }, data: { instructorId: userId } });
        }

        if (!plan.existing) {
          await tx.courseInstructor.create({
            data: {
              courseId: cid,
              instructorId: userId,
              sectionName: plan.sectionName,
              joinCode: plan.joinCode!,
              isPrimary: plan.wantsPrimary,
            },
          });
        } else {
          await tx.courseInstructor.update({
            where: { id: plan.existing.id },
            data: {
              sectionName: plan.sectionName,
              ...(plan.wantsPrimary ? { isPrimary: true } : {}),
            },
          });
        }
      }
    });

    const updatedLinks = await this.prisma.courseInstructor.findMany({
      where: { instructorId: userId },
      include: { course: { select: { id: true, courseCode: true, title: true } } },
      orderBy: { courseId: 'asc' },
    });

    return {
      instructor_id: userId,
      assigned_courses: updatedLinks.map((ci) => ({
        course_id: ci.course.id,
        course_code: ci.course.courseCode,
        title: ci.course.title,
        section_id: ci.id,
        section_name: ci.sectionName,
        join_code: ci.joinCode,
        is_primary: ci.isPrimary,
      })),
    };
  }

  async create(dto: any) {
    const email = String(dto.email).toLowerCase().trim();
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException('Email is already registered.');
    }
    const instId = (dto.institutionalId || dto.institutional_id || '').trim() || null;
    if (instId) {
      const existingId = await this.prisma.profile.findFirst({
        where: { institutionalId: { equals: instId, mode: 'insensitive' } },
      });
      if (existingId) {
        throw new ConflictException(`Institutional ID "${instId}" is already in use.`);
      }
    }
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const created = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        role: dto.role,
        isActive: true,
        verificationStatus: 'VERIFIED',
        verifiedAt: new Date(),
        profile: {
          create: {
            firstName: dto.firstName || dto.first_name || 'User',
            lastName: dto.lastName || dto.last_name || '',
            institutionalId: instId,
            department: (dto.department || '').trim() || null,
            programOrTitle: dto.programOrTitle || dto.program_or_title || null,
            contactNumber: dto.contactNumber || dto.contact_number || null,
          },
        },
      },
      include: { profile: true },
    });
    const rawCourseIds = Array.isArray(dto.course_ids)
      ? dto.course_ids
      : Array.isArray(dto.courseIds)
        ? dto.courseIds
        : [];
    if (created.role === 'INSTRUCTOR' && rawCourseIds.length > 0) {
      const syncResult = await this.syncInstructorCourses(created.id, dto);
      return {
        ...mapUser(created),
        assigned_courses: syncResult.assigned_courses,
      };
    }
    return mapUser(created);
  }

  async updateUser(userId: number, dto: any, actor: any) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (!user) throw new NotFoundException('User not found.');

    const nextActive =
      dto.is_active !== undefined
        ? Boolean(dto.is_active)
        : dto.isActive !== undefined
          ? Boolean(dto.isActive)
          : user.isActive;
    if (userId === actor.sub && !nextActive) {
      throw new BadRequestException('You cannot deactivate your own administrator account.');
    }

    const nextRole = dto.role ? String(dto.role).toUpperCase() : user.role;
    if (!['ADMIN', 'INSTRUCTOR', 'STUDENT'].includes(nextRole)) {
      throw new BadRequestException('Invalid role.');
    }

    const instId =
      dto.institutional_id !== undefined || dto.institutionalId !== undefined
        ? String(dto.institutional_id ?? dto.institutionalId ?? '').trim() || null
        : user.profile?.institutionalId ?? null;
    if (instId) {
      const conflictId = await this.prisma.profile.findFirst({
        where: {
          institutionalId: { equals: instId, mode: 'insensitive' },
          userId: { not: userId },
        },
      });
      if (conflictId) {
        throw new ConflictException(`Institutional ID "${instId}" is already assigned to another user.`);
      }
    }

    let passwordHash: string | undefined;
    if (dto.password && String(dto.password).trim().length > 0) {
      const pwd = String(dto.password);
      if (pwd.length < 8 || !/[A-Z]/.test(pwd) || !/[0-9]/.test(pwd)) {
        throw new BadRequestException(
          'Password must be at least 8 characters with one uppercase letter and one number.',
        );
      }
      passwordHash = await argon2.hash(pwd, { type: argon2.argon2id });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          role: nextRole as any,
          isActive: nextActive,
          ...(passwordHash ? { passwordHash } : {}),
        },
      });
      if (!nextActive) {
        await tx.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await tx.profile.update({
        where: { userId },
        data: {
          firstName: dto.first_name ?? dto.firstName ?? user.profile?.firstName,
          lastName: dto.last_name ?? dto.lastName ?? user.profile?.lastName,
          institutionalId: instId,
          department: dto.department !== undefined ? dto.department : user.profile?.department,
          programOrTitle:
            dto.program_or_title ?? dto.programOrTitle ?? user.profile?.programOrTitle,
          contactNumber:
            dto.contact_number ?? dto.contactNumber ?? user.profile?.contactNumber,
        },
      });
    });

    const refreshed = await this.list(undefined, actor);
    return refreshed.find((u) => u.id === userId) || this.getProfile(userId);
  }

  async verifyStudent(userId: number, dto: any, actor: any) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (!user) throw new NotFoundException('User not found.');
    if (user.role !== 'STUDENT') {
      throw new BadRequestException('Only student accounts require identity verification.');
    }

    const status = String(dto.status || '').toUpperCase();
    if (!['VERIFIED', 'REJECTED'].includes(status)) {
      throw new BadRequestException('Verification status must be VERIFIED or REJECTED.');
    }
    const notes = dto.notes ? String(dto.notes).trim() : null;
    if (status === 'REJECTED' && (!notes || notes.length < 3)) {
      throw new BadRequestException('Please provide a reason when rejecting a student verification.');
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        verificationStatus: status as any,
        verificationNotes: notes,
        verifiedById: actor.sub,
        verifiedAt: new Date(),
      },
      include: { profile: true },
    });

    await this.notifications.create(userId, {
      type: 'VERIFICATION_RESULT',
      title:
        status === 'VERIFIED'
          ? 'Your student identity has been verified!'
          : 'Student identity verification requires updates',
      subtitle:
        status === 'VERIFIED'
          ? 'You can now browse courses, join with a course code, and message faculty.'
          : notes,
      link: status === 'VERIFIED' ? '/courses' : '/pending-verification',
    });

    return mapUser(updated);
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
