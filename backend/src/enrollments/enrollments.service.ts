import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { fullNameOf } from '../common/mappers';

@Injectable()
export class EnrollmentsService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  private mapEnrollment(e: any) {
    return {
      id: e.id,
      student_id: e.studentId,
      course_id: e.courseId,
      faculty_in_charge_id: e.facultyInChargeId,
      enrollment_status: e.enrollmentStatus,
      status_reason: e.statusReason ?? null,
      enrolled_at: e.enrolledAt,
      final_grade: e.finalGrade ? Number(e.finalGrade) : null,
      final_grade_status: e.finalGradeStatus ?? null,
      grade_remarks: e.gradeRemarks ?? null,
      graded_by_id: e.gradedById ?? null,
      graded_at: e.gradedAt ?? null,
      student_name: e.student ? fullNameOf(e.student) : undefined,
      student_email: e.student?.email,
      student_institutional_id: e.student?.profile?.institutionalId ?? null,
      student_program: e.student?.profile?.programOrTitle ?? null,
      course_code: e.course?.courseCode,
      course_title: e.course?.title,
      faculty_name: e.facultyInCharge ? fullNameOf(e.facultyInCharge) : null,
      graded_by_name: e.gradedBy ? fullNameOf(e.gradedBy) : null,
    };
  }

  async list(actor: any, courseId?: number) {
    const where: any = {};
    if (courseId) where.courseId = courseId;
    if (actor.role === 'STUDENT') {
      where.studentId = actor.sub;
    } else if (actor.role === 'INSTRUCTOR') {
      where.OR = [
        { course: { instructorId: actor.sub } },
        { course: { instructors: { some: { instructorId: actor.sub } } } },
        { facultyInChargeId: actor.sub },
      ];
    }
    const rows = await this.prisma.enrollment.findMany({
      where,
      include: {
        student: { include: { profile: true } },
        course: true,
        facultyInCharge: { include: { profile: true } },
        gradedBy: { include: { profile: true } },
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((e) => this.mapEnrollment(e));
  }

  async requestEnrollment(dto: any, actor: any) {
    if (actor.role === 'ADMIN') {
      throw new ForbiddenException(
        'Administrators operate in governance and read-only audit mode; assigned instructors manage course enrollments.',
      );
    }
    const courseId = Number(dto.courseId || dto.course_id);
    const studentId =
      actor.role === 'STUDENT' ? actor.sub : Number(dto.studentId || dto.student_id);
    if (!courseId || !studentId) {
      throw new BadRequestException('course_id and student_id are required.');
    }

    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: { instructors: true },
    });
    if (!course) throw new NotFoundException('Course not found.');
    const isAssigned =
      course.instructorId === actor.sub ||
      course.instructors.some((ci) => ci.instructorId === actor.sub);
    if (actor.role === 'INSTRUCTOR' && !isAssigned) {
      throw new ForbiddenException(
        'Only an assigned faculty-in-charge can enroll students in this course.',
      );
    }

    const student = await this.prisma.user.findUnique({
      where: { id: studentId },
      include: { profile: true },
    });
    if (!student || student.role !== 'STUDENT' || !student.isActive || student.verificationStatus !== 'VERIFIED') {
      throw new BadRequestException('Target user must be an active, verified STUDENT.');
    }

    const existing = await this.prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
    });

    const nextStatus = actor.role === 'STUDENT' ? 'PENDING' : 'APPROVED';
    let saved: any;
    if (existing) {
      if (existing.finalGradeStatus) {
        throw new ConflictException('Enrollment status cannot be changed after a final grade is recorded.');
      }
      if (['REJECTED', 'DROPPED', 'WITHDRAWN'].includes(existing.enrollmentStatus)) {
        saved = await this.prisma.enrollment.update({
          where: { id: existing.id },
          data: {
            enrollmentStatus: nextStatus,
            statusReason: null,
            facultyInChargeId: course.instructorId,
            enrolledAt: new Date(),
          },
          include: {
            student: { include: { profile: true } },
            course: true,
            facultyInCharge: { include: { profile: true } },
          },
        });
      } else {
        throw new ConflictException(
          existing.enrollmentStatus === 'PENDING'
            ? 'An enrollment request is already pending approval.'
            : 'Student is already enrolled in this course.',
        );
      }
    } else {
      saved = await this.prisma.enrollment.create({
        data: {
          studentId,
          courseId,
          facultyInChargeId: course.instructorId,
          enrollmentStatus: nextStatus,
        },
        include: {
          student: { include: { profile: true } },
          course: true,
          facultyInCharge: { include: { profile: true } },
        },
      });
    }

    if (actor.role === 'STUDENT') {
      await this.notifications.create(course.instructorId, {
        type: 'ENROLLMENT_REQUEST',
        title: `Enrollment request: ${fullNameOf(student)}`,
        subtitle: `${course.courseCode} · Awaiting your approval`,
        link: `/courses/${courseId}?tab=roster`,
      });
    } else {
      await this.notifications.create(studentId, {
        type: 'ENROLLMENT_APPROVED',
        title: `Enrolled in ${course.courseCode}`,
        subtitle: `${course.title} — You now have full access to course materials.`,
        link: `/courses/${courseId}`,
      });
    }

    return this.mapEnrollment(saved);
  }

  async joinByCode(dto: any, actor: any) {
    const code = String(dto.join_code ?? dto.joinCode ?? '').trim().toUpperCase();
    if (!code || code.length < 4) {
      throw new BadRequestException('Please enter a valid course join code.');
    }

    const course = await this.prisma.course.findUnique({ where: { joinCode: code } });
    if (!course) {
      throw new NotFoundException(`No course matches join code "${code}".`);
    }

    const student = await this.prisma.user.findUnique({
      where: { id: actor.sub },
      include: { profile: true },
    });

    const existing = await this.prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: actor.sub, courseId: course.id } },
    });

    let saved: any;
    if (existing) {
      if (existing.enrollmentStatus === 'APPROVED') {
        throw new ConflictException(`You are already enrolled in ${course.courseCode}.`);
      }
      if (existing.finalGradeStatus) {
        throw new ConflictException('Enrollment status cannot be changed after a final grade is recorded.');
      }
      saved = await this.prisma.enrollment.update({
        where: { id: existing.id },
        data: {
          enrollmentStatus: 'APPROVED',
          statusReason: 'Joined via course join code.',
          facultyInChargeId: course.instructorId,
          enrolledAt: new Date(),
        },
        include: {
          student: { include: { profile: true } },
          course: true,
          facultyInCharge: { include: { profile: true } },
        },
      });
    } else {
      saved = await this.prisma.enrollment.create({
        data: {
          studentId: actor.sub,
          courseId: course.id,
          facultyInChargeId: course.instructorId,
          enrollmentStatus: 'APPROVED',
          statusReason: 'Joined via course join code.',
        },
        include: {
          student: { include: { profile: true } },
          course: true,
          facultyInCharge: { include: { profile: true } },
        },
      });
    }

    await this.notifications.create(course.instructorId, {
      type: 'ENROLLMENT_JOIN_CODE',
      title: `${fullNameOf(student)} joined ${course.courseCode}`,
      subtitle: 'Enrolled directly using course join code.',
      link: `/courses/${course.id}?tab=roster`,
    });

    return this.mapEnrollment(saved);
  }

  async updateStatus(id: number, dto: any, actor: any) {
    const enr = await this.prisma.enrollment.findUnique({
      where: { id },
      include: { course: { include: { instructors: true } } },
    });
    if (!enr) throw new NotFoundException('Enrollment record not found.');
    const isAssigned =
      enr.course.instructorId === actor.sub ||
      enr.course.instructors.some((ci) => ci.instructorId === actor.sub);
    if (actor.role !== 'INSTRUCTOR' || !isAssigned) {
      throw new ForbiddenException(
        'Only an assigned faculty-in-charge can update course enrollment statuses.',
      );
    }
    if (enr.finalGradeStatus) {
      throw new ConflictException('Enrollment status cannot be changed after a final grade is recorded.');
    }

    const nextStatus = String(
      dto.enrollmentStatus || dto.enrollment_status || 'APPROVED',
    ).toUpperCase();
    if (!['PENDING', 'APPROVED', 'REJECTED', 'DROPPED', 'WITHDRAWN'].includes(nextStatus)) {
      throw new BadRequestException(
        'enrollment_status must be PENDING, APPROVED, REJECTED, DROPPED, or WITHDRAWN.',
      );
    }
    const statusReason =
      dto.status_reason !== undefined || dto.statusReason !== undefined
        ? String(dto.status_reason ?? dto.statusReason ?? '').trim() || null
        : null;

    const updated = await this.prisma.enrollment.update({
      where: { id },
      data: {
        enrollmentStatus: nextStatus as any,
        statusReason,
        facultyInChargeId: actor.sub,
      },
      include: {
        student: { include: { profile: true } },
        course: true,
        facultyInCharge: { include: { profile: true } },
      },
    });

    await this.notifications.create(enr.studentId, {
      type: `ENROLLMENT_${nextStatus}`,
      title: `${enr.course.courseCode}: Enrollment ${nextStatus.toLowerCase()}`,
      subtitle: statusReason || `Updated by ${fullNameOf(updated.facultyInCharge)}`,
      link: `/courses/${enr.courseId}`,
    });

    return this.mapEnrollment(updated);
  }

  async withdraw(id: number, dto: any, actor: any) {
    const enr = await this.prisma.enrollment.findUnique({
      where: { id },
      include: { course: true, student: { include: { profile: true } } },
    });
    if (!enr) throw new NotFoundException('Enrollment record not found.');
    if (enr.studentId !== actor.sub) {
      throw new ForbiddenException('You can only withdraw your own enrollment.');
    }
    if (enr.enrollmentStatus !== 'APPROVED') {
      throw new BadRequestException('Only active (APPROVED) enrollments can be withdrawn.');
    }
    if (enr.finalGradeStatus) {
      throw new ConflictException('Cannot withdraw after a final course grade has been recorded.');
    }

    const reason = String(dto?.status_reason ?? dto?.reason ?? '').trim() || 'Student initiated withdrawal.';
    const updated = await this.prisma.enrollment.update({
      where: { id },
      data: {
        enrollmentStatus: 'WITHDRAWN',
        statusReason: reason,
      },
      include: {
        student: { include: { profile: true } },
        course: true,
        facultyInCharge: { include: { profile: true } },
      },
    });

    await this.notifications.create(enr.course.instructorId, {
      type: 'ENROLLMENT_WITHDRAWN',
      title: `${fullNameOf(enr.student)} withdrew from ${enr.course.courseCode}`,
      subtitle: reason,
      link: `/courses/${enr.courseId}?tab=roster`,
    });

    return this.mapEnrollment(updated);
  }

  async recordFinalGrade(id: number, dto: any, actor: any) {
    const enr = await this.prisma.enrollment.findUnique({
      where: { id },
      include: { course: { include: { instructors: true } } },
    });
    if (!enr) throw new NotFoundException('Enrollment record not found.');
    const isAssigned =
      enr.course.instructorId === actor.sub ||
      enr.course.instructors.some((ci) => ci.instructorId === actor.sub);
    if (actor.role !== 'INSTRUCTOR' || !isAssigned) {
      throw new ForbiddenException(
        'Only an assigned course instructor can record a final grade.',
      );
    }
    if (enr.enrollmentStatus !== 'APPROVED') {
      throw new BadRequestException('Final grades can only be recorded for APPROVED enrollments.');
    }

    const status = String(dto.status || dto.final_grade_status || '').toUpperCase();
    const rawGrade = dto.finalGrade ?? dto.final_grade;
    const gradeRemarks = dto.gradeRemarks ?? dto.grade_remarks ?? null;

    if (!['GRADED', 'INC'].includes(status)) {
      throw new BadRequestException('status must be GRADED or INC.');
    }

    let finalGrade: number | null = null;
    if (status === 'GRADED') {
      finalGrade = Number(rawGrade);
      if (rawGrade === undefined || rawGrade === null || Number.isNaN(finalGrade) || finalGrade < 1.0 || finalGrade > 5.0) {
        throw new BadRequestException('A numerical final grade between 1.00 and 5.00 is required for GRADED.');
      }
    } else if (rawGrade !== undefined && rawGrade !== null && rawGrade !== '') {
      throw new BadRequestException('INC status must not include a numerical final grade.');
    }

    const updated = await this.prisma.enrollment.update({
      where: { id },
      data: {
        finalGradeStatus: status as any,
        finalGrade,
        gradeRemarks: gradeRemarks ? String(gradeRemarks).trim() : null,
        gradedById: actor.sub,
        gradedAt: new Date(),
      },
      include: {
        student: { include: { profile: true } },
        course: true,
        facultyInCharge: { include: { profile: true } },
        gradedBy: { include: { profile: true } },
      },
    });

    await this.notifications.create(enr.studentId, {
      type: 'FINAL_GRADE',
      title: `${enr.course.courseCode}: Official Final Grade Recorded`,
      subtitle:
        status === 'GRADED'
          ? `Final Grade: ${Number(finalGrade).toFixed(2)}`
          : 'Status: INC (Incomplete)',
      link: `/courses/${enr.courseId}?tab=attainment`,
    });

    return this.mapEnrollment(updated);
  }
}
