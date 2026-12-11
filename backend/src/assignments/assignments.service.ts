import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { fullNameOf } from '../common/mappers';

@Injectable()
export class AssignmentsService {
  constructor(private prisma: PrismaService) {}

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

  async listForCourse(courseId: number, actor: any) {
    const course = await this.prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new NotFoundException('Course not found.');
    const rows = await this.prisma.assignment.findMany({
      where: { courseId },
      include: {
        course: true,
        outcome: true,
        module: true,
        rubrics: true,
        submissions: { include: { attachments: true } },
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((a) => this.mapAssignment(a, actor));
  }

  async getOne(id: number, actor: any) {
    const a = await this.prisma.assignment.findUnique({
      where: { id },
      include: {
        course: true,
        outcome: true,
        module: true,
        rubrics: true,
        submissions: {
          include: {
            attachments: true,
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
    return this.mapAssignment(a, actor);
  }

  async upcoming(actor: any) {
    let courseIds: number[] = [];
    if (actor.role === 'STUDENT') {
      const enrs = await this.prisma.enrollment.findMany({
        where: { studentId: actor.sub, enrollmentStatus: 'APPROVED' },
        select: { courseId: true },
      });
      courseIds = enrs.map((e) => e.courseId);
    } else if (actor.role === 'INSTRUCTOR') {
      const cs = await this.prisma.course.findMany({
        where: {
          OR: [
            { instructorId: actor.sub },
            { instructors: { some: { instructorId: actor.sub } } },
          ],
        },
        select: { id: true },
      });
      courseIds = cs.map((c) => c.id);
    } else {
      const cs = await this.prisma.course.findMany({ select: { id: true } });
      courseIds = cs.map((c) => c.id);
    }

    const rows = await this.prisma.assignment.findMany({
      where: { courseId: { in: courseIds } },
      include: {
        course: true,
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
    const isAssigned =
      course.instructorId === actor.sub ||
      course.instructors.some((ci) => ci.instructorId === actor.sub);
    if (actor.role === 'INSTRUCTOR' && !isAssigned) {
      throw new ForbiddenException('Only an assigned course instructor or an administrator can create assignments.');
    }

    const title = String(dto.title || '').trim();
    const description = dto.description ? String(dto.description).trim() : null;
    const coId = Number(dto.coId || dto.co_id);
    const moduleId = dto.moduleId || dto.module_id ? Number(dto.moduleId || dto.module_id) : null;
    const category = String(dto.category || 'ACTIVITY').toUpperCase();
    const domainTag = dto.domainTag || dto.domain_tag ? String(dto.domainTag || dto.domain_tag).trim().toUpperCase() : 'C/P';
    const maxScore = Number(dto.maxScore ?? dto.max_score);
    const passingScore = Number(dto.passingScore ?? dto.passing_score ?? Math.ceil(maxScore * 0.6));
    const weightPercentage = Number(dto.weightPercentage ?? dto.weight_percentage ?? 25);
    const dueDateStr = String(dto.dueDate || dto.due_date || '');

    if (title.length < 3) throw new BadRequestException('Title must be at least 3 characters.');
    const co = await this.prisma.courseOutcome.findFirst({ where: { id: coId, courseId } });
    if (!co) throw new BadRequestException('A valid Course Outcome (co_id) belonging to this course is required.');
    if (!['QUIZ', 'ACTIVITY', 'LABORATORY', 'PROJECT', 'EXAM', 'PRESENTATION'].includes(category)) {
      throw new BadRequestException('Category must be QUIZ, ACTIVITY, LABORATORY, PROJECT, EXAM, or PRESENTATION.');
    }
    if (!Number.isInteger(maxScore) || maxScore < 1) {
      throw new BadRequestException('max_score must be a positive integer.');
    }
    if (!dueDateStr || Number.isNaN(Date.parse(dueDateStr))) {
      throw new BadRequestException('A valid due_date is required.');
    }

    const rawRubrics = Array.isArray(dto.rubrics) ? dto.rubrics : [];
    if (rawRubrics.length > 0) {
      const sumPts = rawRubrics.reduce((acc: number, r: any) => acc + Number(r.maxPoints ?? r.max_points ?? 0), 0);
      if (sumPts !== maxScore) {
        throw new BadRequestException(
          `Sum of rubric criteria points (${sumPts}) must equal assignment max score (${maxScore}).`,
        );
      }
    }

    const created = await this.prisma.assignment.create({
      data: {
        courseId,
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
      include: { course: true, outcome: true, module: true, rubrics: true, submissions: true },
    });

    return this.mapAssignment(created, actor);
  }
}
