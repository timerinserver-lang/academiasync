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
import {
  enrollmentMatchesInstructorSection,
  resolveInstructorSectionFromList,
} from '../common/section.util';

@Injectable()
export class AssignmentsService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  private mapAssignment(a: any, actor: any) {
    const mySub =
      actor.role === 'STUDENT'
        ? (a.submissions || []).find((s: any) => s.studentId === actor.sub) || null
        : null;
    const coWeight =
      a.outcome?.weightPct !== null && a.outcome?.weightPct !== undefined
        ? Number(a.outcome.weightPct)
        : null;
    return {
      id: a.id,
      course_id: a.courseId,
      section_id: a.sectionId ?? null,
      section_name: a.section?.sectionName ?? null,
      co_id: a.coId,
      module_id: a.moduleId,
      title: a.title,
      description: a.description ?? null,
      category: a.category,
      domain_tag: a.domainTag ?? null,
      max_score: a.maxScore,
      passing_score: a.passingScore,
      weight_percentage: Number(a.weightPercentage),
      final_weight_pct:
        coWeight !== null ? Number(((coWeight * Number(a.weightPercentage)) / 100).toFixed(2)) : null,
      due_date: a.dueDate,
      course_code: a.course?.courseCode,
      course_title: a.course?.title,
      co_code: a.outcome?.coCode,
      co_description: a.outcome?.description,
      co_target_pct: a.outcome ? Number(a.outcome.targetPct) : 60,
      module_title: a.module?.title ?? null,
      rubrics: (a.rubrics || []).map((r: any) => ({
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
            graded_by_name: mySub.gradedBy ? fullNameOf(mySub.gradedBy) : null,
            submission_status: mySub.submissionStatus,
            content_url: mySub.contentUrl,
            raw_score: mySub.rawScore,
            percentage_score: mySub.percentageScore ? Number(mySub.percentageScore) : null,
            performance_status: mySub.performanceStatus,
            feedback: mySub.feedback,
            rubric_scores: (mySub.rubricScores || []).map((rs: any) => ({
              rubric_id: rs.rubricId,
              points_awarded: rs.pointsAwarded,
              comment: rs.comment ?? undefined,
            })),
            submitted_at: mySub.submittedAt,
            graded_at: mySub.gradedAt,
            attachments: (mySub.attachments || []).map((att: any) => ({
              id: att.id,
              submission_id: att.submissionId,
              file_name: att.fileName,
              file_url: att.fileUrl,
              file_type: att.fileType,
              uploaded_at: att.uploadedAt,
            })),
            histories: (mySub.histories || []).map((h: any) => ({
              id: h.id,
              submission_id: h.submissionId,
              acted_by_id: h.actedById,
              acted_by_name: h.actedBy ? fullNameOf(h.actedBy) : undefined,
              acted_by_role: h.actedBy?.role,
              version_number: h.versionNumber,
              status_snapshot: h.statusSnapshot,
              content_url_snapshot: h.contentUrlSnapshot,
              score_snapshot: h.scoreSnapshot,
              remarks: h.remarks,
              recorded_at: h.recordedAt,
            })),
          }
        : null,
      submission_count: (a.submissions || []).length,
      ungraded_count: (a.submissions || []).filter((s: any) => s.submissionStatus !== 'GRADED').length,
    };
  }

  private async ensureStudentEnrolled(courseId: number, actor: any, assignmentSectionId?: number | null) {
    if (actor.role !== 'STUDENT') return null;
    const enr = await this.prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: actor.sub, courseId } },
    });
    if (!enr || enr.enrollmentStatus !== 'APPROVED') {
      throw new ForbiddenException(
        'You must have an APPROVED enrollment in this course to view assignments.',
      );
    }
    if (assignmentSectionId && enr.sectionId && assignmentSectionId !== enr.sectionId) {
      throw new ForbiddenException('This assignment belongs to a different course section.');
    }
    return enr;
  }

  async listForCourse(courseId: number, actor: any, requestedSectionId?: number) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: { instructors: true },
    });
    if (!course) throw new NotFoundException('Course not found.');
    const myEnr = await this.ensureStudentEnrolled(courseId, actor);

    let filterSectionId: number | undefined = requestedSectionId;
    if (actor.role === 'INSTRUCTOR') {
      const sec = resolveInstructorSectionFromList(course.instructors, actor.sub, requestedSectionId);
      if (!sec) {
        throw new ForbiddenException('Access denied: you do not handle this course section.');
      }
      filterSectionId = sec.id;
    } else if (actor.role === 'STUDENT' && myEnr?.sectionId) {
      filterSectionId = myEnr.sectionId;
    }

    const rows = await this.prisma.assignment.findMany({
      where: {
        courseId,
        ...(filterSectionId ? { sectionId: filterSectionId } : {}),
      },
      include: {
        course: true,
        section: true,
        outcome: true,
        module: true,
        rubrics: true,
        submissions: { include: { attachments: true, rubricScores: true } },
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((a) => this.mapAssignment(a, actor));
  }

  async getOne(id: number, actor: any) {
    const a = await this.prisma.assignment.findUnique({
      where: { id },
      include: {
        course: { include: { instructors: true } },
        section: true,
        outcome: true,
        module: true,
        rubrics: true,
        submissions: {
          include: {
            attachments: true,
            rubricScores: true,
            gradedBy: { include: { profile: true } },
            histories: {
              include: { actedBy: { include: { profile: true } } },
              orderBy: { versionNumber: 'asc' },
            },
          },
        },
      },
    });
    if (!a) throw new NotFoundException('Assignment not found.');
    if (actor.role === 'INSTRUCTOR') {
      const ownedSections = a.course.instructors.filter((ci) => ci.instructorId === actor.sub);
      const allowed = a.sectionId
        ? ownedSections.some((ci) => ci.id === a.sectionId)
        : ownedSections.length > 0;
      if (!allowed) {
        throw new ForbiddenException('Access denied: this assignment belongs to another instructor’s section.');
      }
    }
    await this.ensureStudentEnrolled(a.courseId, actor, a.sectionId);
    return this.mapAssignment(a, actor);
  }

  async upcoming(actor: any) {
    let where: any = {};
    if (actor.role === 'STUDENT') {
      const enrs = await this.prisma.enrollment.findMany({
        where: { studentId: actor.sub, enrollmentStatus: 'APPROVED' },
        select: { courseId: true, sectionId: true },
      });
      if (enrs.length === 0) return [];
      where = {
        OR: enrs.map((e) =>
          e.sectionId ? { courseId: e.courseId, sectionId: e.sectionId } : { courseId: e.courseId },
        ),
      };
    } else if (actor.role === 'INSTRUCTOR') {
      const owned = await this.prisma.courseInstructor.findMany({
        where: { instructorId: actor.sub },
        select: { id: true },
      });
      const secIds = owned.map((ci) => ci.id);
      if (secIds.length === 0) return [];
      where = { sectionId: { in: secIds } };
    }

    const rows = await this.prisma.assignment.findMany({
      where,
      include: {
        course: true,
        section: true,
        outcome: true,
        submissions: actor.role === 'STUDENT' ? { where: { studentId: actor.sub } } : false,
      },
      orderBy: { dueDate: 'asc' },
    });

    return rows.map((a) => {
      const sub = (a as any).submissions?.[0];
      return {
        id: a.id,
        course_id: a.courseId,
        section_id: a.sectionId ?? null,
        section_name: a.section?.sectionName ?? null,
        course_code: a.course.courseCode,
        course_title: a.course.title,
        co_code: a.outcome.coCode,
        title: a.title,
        category: a.category,
        max_score: a.maxScore,
        due_date: a.dueDate,
        submission_status: sub ? sub.submissionStatus : 'NOT_SUBMITTED',
        raw_score: sub?.rawScore ?? null,
      };
    });
  }

  async create(courseId: number, dto: any, actor: any) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: { instructors: true },
    });
    if (!course) throw new NotFoundException('Course not found.');
    const requestedSectionId =
      dto.sectionId || dto.section_id ? Number(dto.sectionId || dto.section_id) : undefined;
    const section =
      actor.role === 'INSTRUCTOR'
        ? resolveInstructorSectionFromList(course.instructors, actor.sub, requestedSectionId)
        : null;
    if (actor.role !== 'INSTRUCTOR' || !section) {
      throw new ForbiddenException('Only the instructor handling this section can create assignments.');
    }

    const title = String(dto.title || '').trim();
    const description = dto.description ? String(dto.description).trim() : null;
    const coId = Number(dto.coId || dto.co_id);
    const moduleId = dto.moduleId || dto.module_id ? Number(dto.moduleId || dto.module_id) : null;
    const category = String(dto.category || 'ACTIVITY').toUpperCase();
    const domainTag =
      dto.domainTag || dto.domain_tag
        ? String(dto.domainTag || dto.domain_tag).trim().toUpperCase()
        : 'C/P';
    const maxScore = Number(dto.maxScore ?? dto.max_score);
    const passingScore = Number(dto.passingScore ?? dto.passing_score ?? Math.ceil(maxScore * 0.6));
    const weightPercentage = Number(dto.weightPercentage ?? dto.weight_percentage ?? 25);
    const dueDateStr = String(dto.dueDate || dto.due_date || '');

    if (title.length < 3) throw new BadRequestException('Title must be at least 3 characters.');
    const co = await this.prisma.courseOutcome.findFirst({ where: { id: coId, courseId } });
    if (!co) throw new BadRequestException('A valid Course Outcome (co_id) belonging to this course is required.');
    if (moduleId) {
      const mod = await this.prisma.courseModule.findFirst({ where: { id: moduleId, courseId } });
      if (!mod || (mod.sectionId && mod.sectionId !== section.id)) {
        throw new BadRequestException('Selected module does not belong to this section.');
      }
    }
    if (!['QUIZ', 'ACTIVITY', 'LABORATORY', 'PROJECT', 'EXAM', 'PRESENTATION'].includes(category)) {
      throw new BadRequestException('Category must be QUIZ, ACTIVITY, LABORATORY, PROJECT, EXAM, or PRESENTATION.');
    }
    if (!Number.isInteger(maxScore) || maxScore < 1) {
      throw new BadRequestException('max_score must be a positive integer.');
    }
    if (!Number.isInteger(passingScore) || passingScore < 0 || passingScore > maxScore) {
      throw new BadRequestException(`passing_score must be between 0 and max_score (${maxScore}).`);
    }
    if (!dueDateStr || Number.isNaN(Date.parse(dueDateStr))) {
      throw new BadRequestException('A valid due_date is required.');
    }

    const rawRubrics = Array.isArray(dto.rubrics) ? dto.rubrics : [];
    if (rawRubrics.length > 0) {
      const sumPts = rawRubrics.reduce(
        (acc: number, r: any) => acc + Number(r.maxPoints ?? r.max_points ?? 0),
        0,
      );
      if (sumPts !== maxScore) {
        throw new BadRequestException(
          `Sum of rubric criteria points (${sumPts}) must equal assignment max score (${maxScore}).`,
        );
      }
    }

    const created = await this.prisma.assignment.create({
      data: {
        courseId,
        sectionId: section.id,
        coId,
        moduleId,
        title,
        description,
        category: category as any,
        domainTag,
        maxScore,
        passingScore,
        weightPercentage,
        dueDate: new Date(dueDateStr),
        rubrics: {
          create: rawRubrics.map((r: any) => {
            const pts = Number(r.maxPoints ?? r.max_points);
            return {
              criterionTitle: String(r.criterionTitle || r.criterion_title || 'Criterion').trim(),
              criterionDesc: r.criterionDesc || r.criterion_desc || null,
              maxPoints: pts,
              weightPct: Number(r.weightPct ?? r.weight_pct ?? ((pts / maxScore) * 100).toFixed(2)),
            };
          }),
        },
      },
      include: { course: true, section: true, outcome: true, module: true, rubrics: true, submissions: true },
    });

    const enrolled = await this.prisma.enrollment.findMany({
      where: { courseId, enrollmentStatus: 'APPROVED' },
      include: { section: true },
    });
    const sectionStudentIds = enrolled
      .filter((e) => enrollmentMatchesInstructorSection(e as any, actor.sub, section.id))
      .map((e) => e.studentId);
    await this.notifications.createForMany(
      sectionStudentIds,
      {
        type: 'NEW_ASSIGNMENT',
        title: `${course.courseCode} (${section.sectionName}): New ${category.toLowerCase()} — ${title}`,
        subtitle: `Mapped to ${co.coCode} · Due ${new Date(dueDateStr).toLocaleDateString()}`,
        link: `/assignments/${created.id}`,
      },
    );

    return this.mapAssignment(created, actor);
  }

  async update(id: number, dto: any, actor: any) {
    const existing = await this.prisma.assignment.findUnique({
      where: { id },
      include: {
        course: { include: { instructors: true } },
        section: true,
        submissions: { select: { id: true, submissionStatus: true } },
        rubrics: true,
      },
    });
    if (!existing) throw new NotFoundException('Assignment not found.');
    const ownedSections = existing.course.instructors.filter((ci) => ci.instructorId === actor.sub);
    const ownsSection = existing.sectionId
      ? ownedSections.some((ci) => ci.id === existing.sectionId)
      : ownedSections.length > 0;
    if (actor.role !== 'INSTRUCTOR' || !ownsSection) {
      throw new ForbiddenException('Only the instructor handling this section can edit this assignment.');
    }

    const hasGraded = existing.submissions.some((s) => s.submissionStatus === 'GRADED');
    const title = dto.title !== undefined ? String(dto.title).trim() : existing.title;
    if (title.length < 3) throw new BadRequestException('Title must be at least 3 characters.');

    const coId = dto.co_id !== undefined || dto.coId !== undefined ? Number(dto.co_id ?? dto.coId) : existing.coId;
    const co = await this.prisma.courseOutcome.findFirst({
      where: { id: coId, courseId: existing.courseId },
    });
    if (!co) throw new BadRequestException('A valid Course Outcome belonging to this course is required.');

    let moduleId = existing.moduleId;
    if (dto.module_id !== undefined || dto.moduleId !== undefined) {
      const rawMod = dto.module_id ?? dto.moduleId;
      moduleId = rawMod ? Number(rawMod) : null;
      if (moduleId) {
        const mod = await this.prisma.courseModule.findFirst({
          where: { id: moduleId, courseId: existing.courseId },
        });
        if (!mod) throw new BadRequestException('Selected module does not belong to this course.');
      }
    }

    const category = dto.category ? String(dto.category).toUpperCase() : existing.category;
    if (!['QUIZ', 'ACTIVITY', 'LABORATORY', 'PROJECT', 'EXAM', 'PRESENTATION'].includes(category)) {
      throw new BadRequestException('Invalid assignment category.');
    }

    const maxScore =
      dto.max_score !== undefined || dto.maxScore !== undefined
        ? Number(dto.max_score ?? dto.maxScore)
        : existing.maxScore;
    const passingScore =
      dto.passing_score !== undefined || dto.passingScore !== undefined
        ? Number(dto.passing_score ?? dto.passingScore)
        : existing.passingScore;
    const weightPercentage =
      dto.weight_percentage !== undefined || dto.weightPercentage !== undefined
        ? Number(dto.weight_percentage ?? dto.weightPercentage)
        : Number(existing.weightPercentage);

    if (!Number.isInteger(maxScore) || maxScore < 1) {
      throw new BadRequestException('max_score must be a positive integer.');
    }
    if (!Number.isInteger(passingScore) || passingScore < 0 || passingScore > maxScore) {
      throw new BadRequestException(`passing_score must be between 0 and ${maxScore}.`);
    }
    if (hasGraded && maxScore !== existing.maxScore) {
      throw new ConflictException('Cannot change max_score after submissions have been graded.');
    }

    const dueDateStr = dto.due_date ?? dto.dueDate;
    const dueDate = dueDateStr ? new Date(dueDateStr) : existing.dueDate;
    if (dueDateStr && Number.isNaN(dueDate.getTime())) {
      throw new BadRequestException('A valid due_date is required.');
    }

    const rawRubrics = Array.isArray(dto.rubrics) ? dto.rubrics : null;
    if (rawRubrics) {
      if (hasGraded) {
        throw new ConflictException('Cannot replace rubric criteria after submissions have been graded.');
      }
      if (rawRubrics.length > 0) {
        const sumPts = rawRubrics.reduce(
          (acc: number, r: any) => acc + Number(r.maxPoints ?? r.max_points ?? 0),
          0,
        );
        if (sumPts !== maxScore) {
          throw new BadRequestException(
            `Sum of rubric criteria points (${sumPts}) must equal max score (${maxScore}).`,
          );
        }
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (rawRubrics) {
        await tx.assignmentRubric.deleteMany({ where: { assignmentId: id } });
      }
      return tx.assignment.update({
        where: { id },
        data: {
          title,
          description:
            dto.description !== undefined
              ? dto.description
                ? String(dto.description).trim()
                : null
              : existing.description,
          coId,
          moduleId,
          category: category as any,
          domainTag:
            dto.domain_tag !== undefined || dto.domainTag !== undefined
              ? String((dto.domain_tag ?? dto.domainTag) || 'C/P').trim().toUpperCase()
              : existing.domainTag,
          maxScore,
          passingScore,
          weightPercentage,
          dueDate,
          ...(rawRubrics
            ? {
                rubrics: {
                  create: rawRubrics.map((r: any) => {
                    const pts = Number(r.maxPoints ?? r.max_points);
                    return {
                      criterionTitle: String(r.criterionTitle || r.criterion_title || 'Criterion').trim(),
                      criterionDesc: r.criterionDesc || r.criterion_desc || null,
                      maxPoints: pts,
                      weightPct: Number(r.weightPct ?? r.weight_pct ?? ((pts / maxScore) * 100).toFixed(2)),
                    };
                  }),
                },
              }
            : {}),
        },
        include: {
          course: true,
          section: true,
          outcome: true,
          module: true,
          rubrics: true,
          submissions: { include: { attachments: true, rubricScores: true } },
        },
      });
    });

    return this.mapAssignment(updated, actor);
  }

  async remove(id: number, actor: any) {
    const existing = await this.prisma.assignment.findUnique({
      where: { id },
      include: {
        course: { include: { instructors: true } },
        submissions: { select: { id: true } },
      },
    });
    if (!existing) throw new NotFoundException('Assignment not found.');
    const ownedSections = existing.course.instructors.filter((ci) => ci.instructorId === actor.sub);
    const ownsSection = existing.sectionId
      ? ownedSections.some((ci) => ci.id === existing.sectionId)
      : ownedSections.length > 0;
    if (actor.role !== 'INSTRUCTOR' || !ownsSection) {
      throw new ForbiddenException('Only the instructor handling this section can delete this assignment.');
    }
    if (existing.submissions.length > 0) {
      throw new ConflictException(
        `Cannot delete "${existing.title}" because ${existing.submissions.length} student submission(s) exist.`,
      );
    }
    await this.prisma.assignment.delete({ where: { id } });
    return { message: 'Assignment deleted.' };
  }
}
