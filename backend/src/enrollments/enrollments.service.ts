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
import { enrollmentMatchesInstructorSection } from '../common/section.util';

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
      section_id: e.sectionId ?? e.section?.id ?? null,
      section_name: e.section?.sectionName ?? null,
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
        { section: { instructorId: actor.sub } },
        { sectionId: null, facultyInChargeId: actor.sub },
      ];
    }
    const rows = await this.prisma.enrollment.findMany({
      where,
      include: {
        student: { include: { profile: true } },
        course: true,
        section: true,
        facultyInCharge: { include: { profile: true } },
        gradedBy: { include: { profile: true } },
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((e) => this.mapEnrollment(e));
  }

  async requestEnrollment(dto: any, actor: any) {
    const courseId = Number(dto.courseId || dto.course_id);
    const studentId =
      actor.role === 'STUDENT' ? actor.sub : Number(dto.studentId || dto.student_id);
    const requestedSectionId =
      dto.sectionId || dto.section_id ? Number(dto.sectionId || dto.section_id) : null;
    if (!courseId || !studentId) {
      throw new BadRequestException('course_id and student_id are required.');
    }

    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: { instructors: { include: { instructor: { include: { profile: true } } } } },
    });
    if (!course) throw new NotFoundException('Course not found.');

    let targetSection: any = null;
    if (actor.role === 'INSTRUCTOR') {
      const ownedSections = course.instructors.filter((ci) => ci.instructorId === actor.sub);
      if (ownedSections.length === 0) {
        throw new ForbiddenException(
          'Only an assigned faculty-in-charge can enroll students in this course.',
        );
      }
      if (requestedSectionId) {
        targetSection = ownedSections.find((ci) => ci.id === requestedSectionId) || null;
        if (!targetSection) {
          throw new ForbiddenException(
            'Instructors can only enroll students into sections they handle.',
          );
        }
      } else {
        targetSection = ownedSections.find((ci) => ci.isPrimary) || ownedSections[0];
      }
    } else if (requestedSectionId) {
      targetSection = course.instructors.find((ci) => ci.id === requestedSectionId) || null;
      if (!targetSection) {
        throw new BadRequestException('Selected section does not belong to this course.');
      }
    } else {
      targetSection =
        course.instructors.find((ci) => ci.isPrimary) || course.instructors[0] || null;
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
      include: { section: true, facultyInCharge: { include: { profile: true } } },
    });

    const targetFacultyId = targetSection?.instructorId ?? course.instructorId;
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
            sectionId: targetSection?.id ?? null,
            facultyInChargeId: targetFacultyId,
            enrolledAt: new Date(),
          },
          include: {
            student: { include: { profile: true } },
            course: true,
            section: true,
            facultyInCharge: { include: { profile: true } },
          },
        });
      } else {
        const secLabel = existing.section?.sectionName ? ` (${existing.section.sectionName})` : '';
        throw new ConflictException(
          existing.enrollmentStatus === 'PENDING'
            ? `An enrollment request${secLabel} is already pending approval.`
            : `Student is already enrolled in ${course.courseCode}${secLabel}. A student can only belong to one section per course.`,
        );
      }
    } else {
      saved = await this.prisma.enrollment.create({
        data: {
          studentId,
          courseId,
          sectionId: targetSection?.id ?? null,
          facultyInChargeId: targetFacultyId,
          enrollmentStatus: nextStatus,
        },
        include: {
          student: { include: { profile: true } },
          course: true,
          section: true,
          facultyInCharge: { include: { profile: true } },
        },
      });
    }

    if (actor.role === 'STUDENT') {
      await this.notifications.create(targetFacultyId, {
        type: 'ENROLLMENT_REQUEST',
        title: `Enrollment request: ${fullNameOf(student)}`,
        subtitle: `${course.courseCode}${targetSection ? ` · ${targetSection.sectionName}` : ''} · Awaiting your approval`,
        link: `/courses/${courseId}?tab=roster`,
      });
    } else {
      await this.notifications.create(studentId, {
        type: 'ENROLLMENT_APPROVED',
        title: `Assigned to ${course.courseCode}${targetSection ? ` (${targetSection.sectionName})` : ''}`,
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

    const matchedSection = await this.prisma.courseInstructor.findUnique({
      where: { joinCode: code },
      include: {
        course: true,
        instructor: { include: { profile: true } },
      },
    });

    let course: any = matchedSection?.course ?? null;
    let targetSection: any = matchedSection ?? null;

    if (!course) {
      const foundCourse = await this.prisma.course.findUnique({
        where: { joinCode: code },
        include: { instructors: { include: { instructor: { include: { profile: true } } } } },
      });
      if (!foundCourse) {
        throw new NotFoundException(`No course or section matches join code "${code}".`);
      }
      course = foundCourse;
      targetSection =
        foundCourse.instructors.find((ci) => ci.isPrimary) || foundCourse.instructors[0] || null;
    }

    const targetFacultyId = targetSection?.instructorId ?? course.instructorId;

    const student = await this.prisma.user.findUnique({
      where: { id: actor.sub },
      include: { profile: true },
    });

    const existing = await this.prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: actor.sub, courseId: course.id } },
      include: { section: true },
    });

    let saved: any;
    if (existing) {
      if (existing.enrollmentStatus === 'APPROVED') {
        const curSec = existing.section?.sectionName ? ` (${existing.section.sectionName})` : '';
        throw new ConflictException(
          `You are already enrolled in ${course.courseCode}${curSec}. A student can only join one section per course.`,
        );
      }
      if (existing.finalGradeStatus) {
        throw new ConflictException('Enrollment status cannot be changed after a final grade is recorded.');
      }
      saved = await this.prisma.enrollment.update({
        where: { id: existing.id },
        data: {
          enrollmentStatus: 'APPROVED',
          statusReason: targetSection
            ? `Joined ${targetSection.sectionName} via section join code.`
            : 'Joined via course join code.',
          sectionId: targetSection?.id ?? null,
          facultyInChargeId: targetFacultyId,
          enrolledAt: new Date(),
        },
        include: {
          student: { include: { profile: true } },
          course: true,
          section: true,
          facultyInCharge: { include: { profile: true } },
        },
      });
    } else {
      saved = await this.prisma.enrollment.create({
        data: {
          studentId: actor.sub,
          courseId: course.id,
          sectionId: targetSection?.id ?? null,
          facultyInChargeId: targetFacultyId,
          enrollmentStatus: 'APPROVED',
          statusReason: targetSection
            ? `Joined ${targetSection.sectionName} via section join code.`
            : 'Joined via course join code.',
        },
        include: {
          student: { include: { profile: true } },
          course: true,
          section: true,
          facultyInCharge: { include: { profile: true } },
        },
      });
    }

    await this.notifications.create(targetFacultyId, {
      type: 'ENROLLMENT_JOIN_CODE',
      title: `${fullNameOf(student)} joined ${course.courseCode}${targetSection ? ` (${targetSection.sectionName})` : ''}`,
      subtitle: 'Enrolled directly using section join code.',
      link: `/courses/${course.id}?tab=roster`,
    });

    return this.mapEnrollment(saved);
  }

  async updateStatus(id: number, dto: any, actor: any) {
    const enr = await this.prisma.enrollment.findUnique({
      where: { id },
      include: { course: { include: { instructors: true } }, section: true },
    });
    if (!enr) throw new NotFoundException('Enrollment record not found.');
    const mySection = enr.course.instructors.find((ci) => ci.instructorId === actor.sub) || null;
    const isAssignedToCourse =
      enr.course.instructorId === actor.sub || Boolean(mySection);
    const matchesSection =
      enrollmentMatchesInstructorSection(enr as any, actor.sub, mySection?.id) ||
      (!enr.sectionId && !enr.facultyInChargeId && enr.course.instructorId === actor.sub);
    if (actor.role !== 'INSTRUCTOR' || !isAssignedToCourse || !matchesSection) {
      throw new ForbiddenException(
        'Only the faculty-in-charge of this student’s section can update this enrollment status.',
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
        sectionId: enr.sectionId ?? mySection?.id ?? null,
        facultyInChargeId: actor.sub,
      },
      include: {
        student: { include: { profile: true } },
        course: true,
        section: true,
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

  async assignSection(id: number, dto: any, _actor: any) {
    const enr = await this.prisma.enrollment.findUnique({
      where: { id },
      include: {
        course: { include: { instructors: { include: { instructor: { include: { profile: true } } } } } },
        section: true,
        student: { include: { profile: true } },
      },
    });
    if (!enr) throw new NotFoundException('Enrollment record not found.');
    if (enr.finalGradeStatus) {
      throw new ConflictException('Cannot reassign section after a final course grade is recorded.');
    }

    const sectionId = Number(dto.section_id ?? dto.sectionId);
    if (!sectionId) throw new BadRequestException('section_id is required.');
    const targetSection = enr.course.instructors.find((ci) => ci.id === sectionId);
    if (!targetSection) {
      throw new BadRequestException('Target section does not belong to this course.');
    }

    const updated = await this.prisma.enrollment.update({
      where: { id },
      data: {
        sectionId: targetSection.id,
        facultyInChargeId: targetSection.instructorId,
      },
      include: {
        student: { include: { profile: true } },
        course: true,
        section: true,
        facultyInCharge: { include: { profile: true } },
        gradedBy: { include: { profile: true } },
      },
    });

    const instructorName = fullNameOf(targetSection.instructor);
    await this.notifications.create(enr.studentId, {
      type: 'SECTION_ASSIGNED',
      title: `${enr.course.courseCode}: Assigned to ${targetSection.sectionName}`,
      subtitle: `Faculty-in-charge: ${instructorName}`,
      link: `/courses/${enr.courseId}`,
    });
    await this.notifications.create(targetSection.instructorId, {
      type: 'SECTION_STUDENT_ASSIGNED',
      title: `${fullNameOf(enr.student)} assigned to ${targetSection.sectionName}`,
      subtitle: `${enr.course.courseCode} · Assigned by Administrator`,
      link: `/courses/${enr.courseId}?tab=roster`,
    });

    return this.mapEnrollment(updated);
  }

  async withdraw(id: number, dto: any, actor: any) {
    const enr = await this.prisma.enrollment.findUnique({
      where: { id },
      include: { course: true, section: true, student: { include: { profile: true } } },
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
        section: true,
        facultyInCharge: { include: { profile: true } },
      },
    });

    await this.notifications.create(enr.facultyInChargeId || enr.course.instructorId, {
      type: 'ENROLLMENT_WITHDRAWN',
      title: `${fullNameOf(enr.student)} withdrew from ${enr.course.courseCode}${enr.section ? ` (${enr.section.sectionName})` : ''}`,
      subtitle: reason,
      link: `/courses/${enr.courseId}?tab=roster`,
    });

    return this.mapEnrollment(updated);
  }

  async recordFinalGrade(id: number, dto: any, actor: any) {
    const enr = await this.prisma.enrollment.findUnique({
      where: { id },
      include: { course: { include: { instructors: true } }, section: true },
    });
    if (!enr) throw new NotFoundException('Enrollment record not found.');
    const mySection = enr.course.instructors.find((ci) => ci.instructorId === actor.sub) || null;
    const isAssigned =
      enr.course.instructorId === actor.sub || Boolean(mySection);
    const matchesSection =
      enrollmentMatchesInstructorSection(enr as any, actor.sub, mySection?.id) ||
      (!enr.sectionId && !enr.facultyInChargeId && enr.course.instructorId === actor.sub);
    if (actor.role !== 'INSTRUCTOR' || !isAssigned || !matchesSection) {
      throw new ForbiddenException(
        'Only the faculty-in-charge of this student’s section can record a final grade.',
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
        section: true,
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
