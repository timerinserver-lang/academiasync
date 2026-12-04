import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { avatarForEmail, fullNameOf } from '../common/mappers';

@Injectable()
export class CoursesService {
  constructor(private prisma: PrismaService) {}

  private async ensureCourseManager(courseId: number, actor: any) {
    const course = await this.prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new NotFoundException('Course not found.');
    if (actor.role === 'INSTRUCTOR' && course.instructorId !== actor.sub) {
      throw new ForbiddenException(
        'Only the assigned course instructor or an administrator can manage this course.',
      );
    }
    return course;
  }

  async listCourses(actor: any) {
    const courses = await this.prisma.course.findMany({
      include: {
        instructor: { include: { profile: true } },
        enrollments: true,
        outcomes: true,
        assignments: {
          include: {
            submissions: actor.role === 'STUDENT' ? { where: { studentId: actor.sub } } : false,
          },
        },
      },
      orderBy: { id: 'asc' },
    });

    return courses.map((c) => {
      const myEnr =
        actor.role === 'STUDENT'
          ? c.enrollments.find((e) => e.studentId === actor.sub)
          : undefined;
      const enrollment_status =
        actor.role === 'STUDENT' ? (myEnr ? myEnr.enrollmentStatus : 'UNENROLLED') : undefined;

      // Compute student's live CO attainment % for enrolled courses
      let co_attainment_pct: number | null = null;
      let co_attained_count = 0;
      if (actor.role === 'STUDENT' && enrollment_status === 'APPROVED' && c.outcomes.length > 0) {
        const scores: number[] = [];
        for (const co of c.outcomes) {
          const coAssigns = c.assignments.filter((a) => a.coId === co.id);
          let earned = 0;
          let possible = 0;
          for (const a of coAssigns) {
            const sub = (a as any).submissions?.[0];
            if (sub && sub.submissionStatus === 'GRADED' && sub.rawScore !== null) {
              earned += sub.rawScore;
              possible += a.maxScore;
            }
          }
          if (possible > 0) {
            const pct = Number(((earned / possible) * 100).toFixed(1));
            scores.push(pct);
            if (pct >= Number(co.targetPct)) co_attained_count++;
          }
        }
        if (scores.length > 0) {
          co_attainment_pct = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
        }
      }

      return {
        id: c.id,
        course_code: c.courseCode,
        title: c.title,
        description: c.description,
        instructor_id: c.instructorId,
        instructor_name: fullNameOf(c.instructor),
        instructor_title: c.instructor?.profile?.programOrTitle ?? null,
        instructor_avatar: avatarForEmail(c.instructor?.email),
        created_at: c.createdAt,
        updated_at: c.updatedAt,
        assignment_count: c.assignments.length,
        enrolled_count: c.enrollments.filter((e) => e.enrollmentStatus === 'APPROVED').length,
        pending_enrollment_count: c.enrollments.filter((e) => e.enrollmentStatus === 'PENDING').length,
        co_count: c.outcomes.length,
        co_attainment_pct,
        co_attained_count,
        enrollment_status,
        enrollment_id: myEnr?.id ?? null,
        final_grade: myEnr?.finalGrade ? Number(myEnr.finalGrade) : null,
        final_grade_status: myEnr?.finalGradeStatus ?? null,
        grade_remarks: myEnr?.gradeRemarks ?? null,
      };
    });
  }

  async createCourse(dto: any, actor: any) {
    const courseCode = String(dto.courseCode || dto.course_code || '').trim().toUpperCase();
    const title = String(dto.title || '').trim();
    const description = dto.description ? String(dto.description).trim() : null;
    const instructorId =
      actor.role === 'ADMIN' && (dto.instructorId || dto.instructor_id)
        ? Number(dto.instructorId || dto.instructor_id)
        : actor.sub;

    if (courseCode.length < 3 || courseCode.length > 50) {
      throw new BadRequestException('Course code must be between 3 and 50 characters.');
    }
    if (title.length < 3 || title.length > 200) {
      throw new BadRequestException('Course title must be between 3 and 200 characters.');
    }
    if (await this.prisma.course.findUnique({ where: { courseCode } })) {
      throw new ConflictException(`Course code "${courseCode}" already exists.`);
    }

    const c = await this.prisma.course.create({
      data: { courseCode, title, description, instructorId },
      include: { instructor: { include: { profile: true } } },
    });

    return {
      id: c.id,
      course_code: c.courseCode,
      title: c.title,
      description: c.description,
      instructor_id: c.instructorId,
      instructor_name: fullNameOf(c.instructor),
      instructor_title: c.instructor?.profile?.programOrTitle ?? null,
      instructor_avatar: avatarForEmail(c.instructor?.email),
      created_at: c.createdAt,
      updated_at: c.updatedAt,
      assignment_count: 0,
      enrolled_count: 0,
      pending_enrollment_count: 0,
      co_count: 0,
    };
  }

  async getCourseDetail(courseId: number, actor: any) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        instructor: { include: { profile: true } },
        modules: { orderBy: { sequenceOrder: 'asc' } },
        announcements: {
          include: { author: { include: { profile: true } } },
          orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
        },
        outcomes: { include: { assignments: true }, orderBy: { id: 'asc' } },
        enrollments: {
          include: {
            facultyInCharge: { include: { profile: true } },
            gradedBy: { include: { profile: true } },
          },
        },
        assignments: {
          include: {
            outcome: true,
            module: true,
            rubrics: true,
            submissions: { include: { attachments: true } },
          },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!course) throw new NotFoundException('Course not found.');

    const myEnr =
      actor.role === 'STUDENT'
        ? course.enrollments.find((e) => e.studentId === actor.sub)
        : undefined;

    let roster: any[] = [];
    if (actor.role === 'INSTRUCTOR' || actor.role === 'ADMIN') {
      const allStudents = await this.prisma.user.findMany({
        where: { role: 'STUDENT', isActive: true },
        include: { profile: true },
        orderBy: { id: 'asc' },
      });
      roster = allStudents.map((stu) => {
        const enr = course.enrollments.find((e) => e.studentId === stu.id);
        let status = 'UNENROLLED';
        let status_label = 'Unenrolled';
        let status_note = 'Not yet enrolled in this course';

        if (enr) {
          status = enr.enrollmentStatus;
          if (status === 'APPROVED') {
            status_label = 'Enrolled';
            status_note = 'Active student approved by faculty-in-charge';
          } else if (status === 'PENDING') {
            status_label = 'Pending Approval';
            status_note = 'Awaiting faculty-in-charge review';
          } else if (status === 'REJECTED') {
            status_label = 'Rejected (Unenrolled)';
            status_note = 'Previous request rejected — eligible to re-enroll';
          } else if (status === 'DROPPED') {
            status_label = 'Dropped (Unenrolled)';
            status_note = 'Dropped from course — eligible for re-enrollment';
          } else if (status === 'WITHDRAWN') {
            status_label = 'Withdrawn (Unenrolled)';
            status_note = 'Withdrawn from course';
          }
        }

        return {
          student_id: stu.id,
          first_name: stu.profile?.firstName || 'Student',
          last_name: stu.profile?.lastName || '',
          email: stu.email,
          institutional_id: stu.profile?.institutionalId ?? null,
          department: stu.profile?.department ?? null,
          program_or_title: stu.profile?.programOrTitle ?? null,
          enrollment_id: enr?.id ?? null,
          status,
          status_label,
          status_note,
          enrolled_at: enr?.enrolledAt ?? null,
          faculty_in_charge_name: enr?.facultyInCharge ? fullNameOf(enr.facultyInCharge) : null,
          final_grade: enr?.finalGrade ? Number(enr.finalGrade) : null,
          final_grade_status: enr?.finalGradeStatus ?? null,
          grade_remarks: enr?.gradeRemarks ?? null,
          graded_by_name: enr?.gradedBy ? fullNameOf(enr.gradedBy) : null,
          graded_at: enr?.gradedAt ?? null,
        };
      });
    }

    return {
      id: course.id,
      course_code: course.courseCode,
      title: course.title,
      description: course.description,
      instructor_id: course.instructorId,
      instructor_name: fullNameOf(course.instructor),
      instructor_title: course.instructor?.profile?.programOrTitle ?? null,
      instructor_avatar: avatarForEmail(course.instructor?.email),
      created_at: course.createdAt,
      updated_at: course.updatedAt,
      enrollment_status:
        actor.role === 'STUDENT' ? (myEnr ? myEnr.enrollmentStatus : 'UNENROLLED') : undefined,
      enrollment_id: myEnr?.id ?? null,
      final_grade: myEnr?.finalGrade ? Number(myEnr.finalGrade) : null,
      final_grade_status: myEnr?.finalGradeStatus ?? null,
      grade_remarks: myEnr?.gradeRemarks ?? null,
      enrolled_count: course.enrollments.filter((e) => e.enrollmentStatus === 'APPROVED').length,
      pending_enrollment_count: course.enrollments.filter((e) => e.enrollmentStatus === 'PENDING').length,
      modules: course.modules
        .filter((m) => actor.role !== 'STUDENT' || m.isPublished)
        .map((m) => ({
          id: m.id,
          course_id: m.courseId,
          title: m.title,
          summary: m.summary,
          sequence_order: m.sequenceOrder,
          is_published: m.isPublished,
        })),
      announcements: course.announcements.map((a) => ({
        id: a.id,
        course_id: a.courseId,
        author_id: a.authorId,
        author_name: fullNameOf(a.author),
        author_role: a.author?.role,
        title: a.title,
        content: a.content,
        is_pinned: a.isPinned,
        created_at: a.createdAt,
        updated_at: a.updatedAt,
      })),
      outcomes: course.outcomes.map((co) => ({
        id: co.id,
        course_id: co.courseId,
        co_code: co.coCode,
        description: co.description,
        target_pct: Number(co.targetPct),
        assignment_count: co.assignments.length,
      })),
      assignments: course.assignments.map((a) => {
        const mySub =
          actor.role === 'STUDENT'
            ? a.submissions.find((s) => s.studentId === actor.sub) || null
            : null;
        return {
          id: a.id,
          course_id: a.courseId,
          co_id: a.coId,
          module_id: a.moduleId,
          title: a.title,
          description: null,
          category: a.category,
          max_score: a.maxScore,
          passing_score: a.passingScore,
          weight_percentage: Number(a.weightPercentage),
          due_date: a.dueDate,
          course_code: course.courseCode,
          course_title: course.title,
          co_code: a.outcome?.coCode,
          co_description: a.outcome?.description,
          co_target_pct: a.outcome ? Number(a.outcome.targetPct) : 60,
          module_title: a.module?.title ?? null,
          rubrics: a.rubrics.map((r) => ({
            id: r.id,
            assignment_id: r.assignmentId,
            criterion_title: r.criterionTitle,
            criterion_desc: r.criterionDesc,
            max_points: r.maxPoints,
            weight_pct: Number(r.weightPct),
          })),
          my_submission: mySub
            ? {
                id: mySub.id,
                assignment_id: mySub.assignmentId,
                student_id: mySub.studentId,
                graded_by_id: mySub.gradedById,
                submission_status: mySub.submissionStatus,
                content_url: mySub.contentUrl,
                raw_score: mySub.rawScore,
                percentage_score: mySub.percentageScore ? Number(mySub.percentageScore) : null,
                performance_status: mySub.performanceStatus,
                feedback: mySub.feedback,
                submitted_at: mySub.submittedAt,
                graded_at: mySub.gradedAt,
                attachments: mySub.attachments.map((att) => ({
                  id: att.id,
                  submission_id: att.submissionId,
                  file_name: att.fileName,
                  file_url: att.fileUrl,
                  file_type: att.fileType,
                  uploaded_at: att.uploadedAt,
                })),
              }
            : null,
          submission_count: a.submissions.length,
          ungraded_count: a.submissions.filter((s) => s.submissionStatus !== 'GRADED').length,
        };
      }),
      roster,
    };
  }

  async listModules(courseId: number, actor: any) {
    const mods = await this.prisma.courseModule.findMany({
      where: { courseId, ...(actor.role === 'STUDENT' ? { isPublished: true } : {}) },
      orderBy: { sequenceOrder: 'asc' },
    });
    return mods.map((m) => ({
      id: m.id,
      course_id: m.courseId,
      title: m.title,
      summary: m.summary,
      sequence_order: m.sequenceOrder,
      is_published: m.isPublished,
    }));
  }

  async createModule(courseId: number, dto: any, actor: any) {
    await this.ensureCourseManager(courseId, actor);
    const title = String(dto.title || '').trim();
    if (title.length < 3) throw new BadRequestException('Module title must be at least 3 characters.');
    const count = await this.prisma.courseModule.count({ where: { courseId } });
    const sequenceOrder = Number(dto.sequenceOrder ?? dto.sequence_order ?? count + 1);
    const isPublished = dto.isPublished ?? dto.is_published ?? true;
    const m = await this.prisma.courseModule.create({
      data: {
        courseId,
        title,
        summary: dto.summary ? String(dto.summary).trim() : null,
        sequenceOrder,
        isPublished: Boolean(isPublished),
      },
    });
    return {
      id: m.id,
      course_id: m.courseId,
      title: m.title,
      summary: m.summary,
      sequence_order: m.sequenceOrder,
      is_published: m.isPublished,
    };
  }

  async listAnnouncements(courseId: number) {
    const rows = await this.prisma.courseAnnouncement.findMany({
      where: { courseId },
      include: { author: { include: { profile: true } } },
      orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map((a) => ({
      id: a.id,
      course_id: a.courseId,
      author_id: a.authorId,
      author_name: fullNameOf(a.author),
      author_role: a.author?.role,
      title: a.title,
      content: a.content,
      is_pinned: a.isPinned,
      created_at: a.createdAt,
      updated_at: a.updatedAt,
    }));
  }

  async createAnnouncement(courseId: number, dto: any, actor: any) {
    await this.ensureCourseManager(courseId, actor);
    const title = String(dto.title || '').trim();
    const content = String(dto.content || '').trim();
    if (title.length < 3) throw new BadRequestException('Announcement title must be at least 3 characters.');
    if (content.length < 5) throw new BadRequestException('Announcement content must be at least 5 characters.');
    const a = await this.prisma.courseAnnouncement.create({
      data: {
        courseId,
        authorId: actor.sub,
        title,
        content,
        isPinned: Boolean(dto.isPinned ?? dto.is_pinned ?? false),
      },
      include: { author: { include: { profile: true } } },
    });
    return {
      id: a.id,
      course_id: a.courseId,
      author_id: a.authorId,
      author_name: fullNameOf(a.author),
      author_role: a.author?.role,
      title: a.title,
      content: a.content,
      is_pinned: a.isPinned,
      created_at: a.createdAt,
      updated_at: a.updatedAt,
    };
  }

  async listOutcomes(courseId: number) {
    const rows = await this.prisma.courseOutcome.findMany({
      where: { courseId },
      include: { assignments: true },
      orderBy: { id: 'asc' },
    });
    return rows.map((co) => ({
      id: co.id,
      course_id: co.courseId,
      co_code: co.coCode,
      description: co.description,
      target_pct: Number(co.targetPct),
      assignment_count: co.assignments.length,
    }));
  }

  async createOutcome(courseId: number, dto: any, actor: any) {
    await this.ensureCourseManager(courseId, actor);
    const coCode = String(dto.coCode || dto.co_code || '').trim().toUpperCase();
    const description = String(dto.description || '').trim();
    const targetPct = Number(dto.targetPct ?? dto.target_pct ?? 60);
    if (coCode.length < 2) throw new BadRequestException('CO code is required (e.g., CO1).');
    if (description.length < 5) throw new BadRequestException('CO description must be at least 5 characters.');
    if (Number.isNaN(targetPct) || targetPct < 1 || targetPct > 100) {
      throw new BadRequestException('target_pct must be between 1 and 100.');
    }
    const existing = await this.prisma.courseOutcome.findUnique({
      where: { courseId_coCode: { courseId, coCode } },
    });
    if (existing) throw new ConflictException(`Course Outcome "${coCode}" already exists for this course.`);

    const co = await this.prisma.courseOutcome.create({
      data: { courseId, coCode, description, targetPct },
    });
    return {
      id: co.id,
      course_id: co.courseId,
      co_code: co.coCode,
      description: co.description,
      target_pct: Number(co.targetPct),
      assignment_count: 0,
    };
  }

  async getStudentCOAttainment(courseId: number, studentId: number, actor: any) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        outcomes: {
          include: {
            assignments: {
              include: { submissions: { where: { studentId } } },
            },
          },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!course) throw new NotFoundException('Course not found.');
    if (actor.role === 'STUDENT' && actor.sub !== studentId) {
      throw new ForbiddenException('Students can only view their own Course Outcome attainment.');
    }
    if (actor.role === 'INSTRUCTOR' && course.instructorId !== actor.sub) {
      throw new ForbiddenException('Instructors can only view CO attainment for their assigned courses.');
    }

    const student = await this.prisma.user.findUnique({
      where: { id: studentId },
      include: { profile: true },
    });

    const outcomes = course.outcomes.map((co) => {
      let points_earned = 0;
      let points_possible = 0;
      let graded_count = 0;

      const assignments = co.assignments.map((a) => {
        const sub = a.submissions[0];
        if (sub && sub.submissionStatus === 'GRADED' && sub.rawScore !== null) {
          points_earned += sub.rawScore;
          points_possible += a.maxScore;
          graded_count++;
        }
        return {
          id: a.id,
          title: a.title,
          category: a.category,
          weight_percentage: Number(a.weightPercentage),
          raw_score: sub?.rawScore ?? null,
          max_score: a.maxScore,
          percentage_score: sub?.percentageScore ? Number(sub.percentageScore) : null,
          submission_status: sub ? sub.submissionStatus : 'NOT_SUBMITTED',
          performance_status: sub ? sub.performanceStatus : 'PENDING',
        };
      });

      const co_score_pct =
        points_possible > 0 ? Number(((points_earned / points_possible) * 100).toFixed(2)) : null;
      const target_pct = Number(co.targetPct);
      const attained = co_score_pct !== null && co_score_pct >= target_pct;

      return {
        co_id: co.id,
        co_code: co.coCode,
        description: co.description,
        points_earned,
        points_possible,
        co_score_pct,
        target_pct,
        attained,
        graded_count,
        total_assignments: co.assignments.length,
        assignments,
      };
    });

    const scored = outcomes.filter((o) => o.co_score_pct !== null);
    const overall_attainment_pct =
      scored.length > 0
        ? Number((scored.reduce((acc, o) => acc + (o.co_score_pct || 0), 0) / scored.length).toFixed(2))
        : null;

    return {
      course_id: course.id,
      course_code: course.courseCode,
      course_title: course.title,
      student_id: studentId,
      student_name: fullNameOf(student),
      overall_attainment_pct,
      attained_count: outcomes.filter((o) => o.attained).length,
      total_outcomes: outcomes.length,
      outcomes,
    };
  }
}
