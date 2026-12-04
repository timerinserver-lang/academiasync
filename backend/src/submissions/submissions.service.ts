import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { fullNameOf } from '../common/mappers';

@Injectable()
export class SubmissionsService {
  constructor(private prisma: PrismaService) {}

  private mapSubmission(s: any) {
    return {
      id: s.id,
      assignment_id: s.assignmentId,
      student_id: s.studentId,
      graded_by_id: s.gradedById,
      submission_status: s.submissionStatus,
      content_url: s.contentUrl,
      raw_score: s.rawScore,
      percentage_score: s.percentageScore ? Number(s.percentageScore) : null,
      performance_status: s.performanceStatus,
      feedback: s.feedback,
      submitted_at: s.submittedAt,
      graded_at: s.gradedAt,
      student_name: s.student ? fullNameOf(s.student) : undefined,
      student_email: s.student?.email,
      student_institutional_id: s.student?.profile?.institutionalId ?? null,
      graded_by_name: s.gradedBy ? fullNameOf(s.gradedBy) : null,
      assignment_title: s.assignment?.title,
      assignment_max_score: s.assignment?.maxScore,
      assignment_passing_score: s.assignment?.passingScore,
      assignment_co_code: s.assignment?.outcome?.coCode,
      course_id: s.assignment?.course?.id,
      course_code: s.assignment?.course?.courseCode,
      attachments: (s.attachments || []).map((att: any) => ({
        id: att.id,
        submission_id: att.submissionId,
        file_name: att.fileName,
        file_url: att.fileUrl,
        file_type: att.fileType,
        uploaded_at: att.uploadedAt,
      })),
      histories: (s.histories || []).map((h: any) => ({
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
    };
  }

  async listMine(actor: any) {
    const where: any =
      actor.role === 'STUDENT'
        ? { studentId: actor.sub }
        : actor.role === 'INSTRUCTOR'
          ? { assignment: { course: { instructorId: actor.sub } } }
          : {};
    const rows = await this.prisma.submission.findMany({
      where,
      include: {
        student: { include: { profile: true } },
        gradedBy: { include: { profile: true } },
        assignment: { include: { course: true, outcome: true } },
        attachments: true,
      },
      orderBy: { submittedAt: 'desc' },
    });
    return rows.map((s) => this.mapSubmission(s));
  }

  async listForAssignment(assignmentId: number, actor: any) {
    const a = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: { course: true },
    });
    if (!a) throw new NotFoundException('Assignment not found.');
    if (actor.role === 'INSTRUCTOR' && a.course.instructorId !== actor.sub) {
      throw new ForbiddenException('You can only view submissions for courses you teach.');
    }
    const rows = await this.prisma.submission.findMany({
      where: { assignmentId },
      include: {
        student: { include: { profile: true } },
        gradedBy: { include: { profile: true } },
        assignment: { include: { course: true, outcome: true } },
        attachments: true,
        histories: {
          include: { actedBy: { include: { profile: true } } },
          orderBy: { versionNumber: 'asc' },
        },
      },
      orderBy: { submittedAt: 'desc' },
    });
    return rows.map((s) => this.mapSubmission(s));
  }

  async submit(assignmentId: number, dto: any, actor: any) {
    const a = await this.prisma.assignment.findUnique({ where: { id: assignmentId } });
    if (!a) throw new NotFoundException('Assignment not found.');

    const enr = await this.prisma.enrollment.findFirst({
      where: { studentId: actor.sub, courseId: a.courseId, enrollmentStatus: 'APPROVED' },
    });
    if (!enr) throw new ForbiddenException('You must have an APPROVED enrollment in this course to submit.');

    const existing = await this.prisma.submission.findUnique({
      where: { assignmentId_studentId: { assignmentId, studentId: actor.sub } },
    });
    if (existing) throw new ConflictException('Already submitted. Use resubmission if returned.');

    const contentUrl = String(dto.contentUrl || dto.content_url || '').trim();
    if (contentUrl.length < 10) {
      throw new BadRequestException('Submission content or URL must be at least 10 characters.');
    }

    const now = new Date();
    const status = now > a.dueDate ? 'LATE' : 'SUBMITTED';
    const rawAttachments = Array.isArray(dto.attachments) ? dto.attachments : [];

    const created = await this.prisma.submission.create({
      data: {
        assignmentId,
        studentId: actor.sub,
        submissionStatus: status,
        contentUrl,
        performanceStatus: 'PENDING',
        submittedAt: now,
        attachments: {
          create: rawAttachments
            .filter((att: any) => (att.fileName || att.file_name) && (att.fileUrl || att.file_url))
            .map((att: any) => ({
              fileName: String(att.fileName || att.file_name).trim(),
              fileUrl: String(att.fileUrl || att.file_url).trim(),
              fileType: att.fileType || att.file_type || 'URL',
            })),
        },
        histories: {
          create: {
            actedById: actor.sub,
            versionNumber: 1,
            statusSnapshot: status,
            contentUrlSnapshot: contentUrl,
            remarks: dto.remarks || 'Initial coursework submission.',
          },
        },
      },
      include: {
        attachments: true,
        histories: {
          include: { actedBy: { include: { profile: true } } },
          orderBy: { versionNumber: 'asc' },
        },
      },
    });
    return this.mapSubmission(created);
  }

  async resubmit(assignmentId: number, dto: any, actor: any) {
    const a = await this.prisma.assignment.findUnique({ where: { id: assignmentId } });
    if (!a) throw new NotFoundException('Assignment not found.');

    const sub = await this.prisma.submission.findUnique({
      where: { assignmentId_studentId: { assignmentId, studentId: actor.sub } },
      include: { histories: true },
    });
    if (!sub) throw new NotFoundException('No existing submission found.');
    if (sub.submissionStatus === 'GRADED') {
      throw new ForbiddenException('Graded submissions cannot be overwritten.');
    }

    const contentUrl = String(dto.contentUrl || dto.content_url || '').trim();
    if (contentUrl.length < 10) {
      throw new BadRequestException('Submission content or URL must be at least 10 characters.');
    }

    const now = new Date();
    const status = now > a.dueDate ? 'LATE' : 'SUBMITTED';
    const rawAttachments = Array.isArray(dto.attachments) ? dto.attachments : [];

    const updated = await this.prisma.submission.update({
      where: { id: sub.id },
      data: {
        contentUrl,
        submissionStatus: status,
        submittedAt: now,
        attachments: {
          create: rawAttachments
            .filter((att: any) => (att.fileName || att.file_name) && (att.fileUrl || att.file_url))
            .map((att: any) => ({
              fileName: String(att.fileName || att.file_name).trim(),
              fileUrl: String(att.fileUrl || att.file_url).trim(),
              fileType: att.fileType || att.file_type || 'URL',
            })),
        },
        histories: {
          create: {
            actedById: actor.sub,
            versionNumber: sub.histories.length + 1,
            statusSnapshot: status,
            contentUrlSnapshot: contentUrl,
            scoreSnapshot: sub.rawScore,
            remarks: dto.remarks || 'Revised resubmission.',
          },
        },
      },
      include: {
        attachments: true,
        histories: {
          include: { actedBy: { include: { profile: true } } },
          orderBy: { versionNumber: 'asc' },
        },
      },
    });
    return this.mapSubmission(updated);
  }

  async getHistories(id: number, actor: any) {
    const sub = await this.prisma.submission.findUnique({
      where: { id },
      include: {
        assignment: { include: { course: true } },
        attachments: true,
        histories: {
          include: { actedBy: { include: { profile: true } } },
          orderBy: { versionNumber: 'asc' },
        },
      },
    });
    if (!sub) throw new NotFoundException('Submission not found.');
    if (actor.role === 'STUDENT' && sub.studentId !== actor.sub) {
      throw new ForbiddenException('You can only view your own submission history.');
    }
    if (actor.role === 'INSTRUCTOR' && sub.assignment.course.instructorId !== actor.sub) {
      throw new ForbiddenException('You can only view histories for your assigned courses.');
    }
    return {
      submission_id: sub.id,
      current_status: sub.submissionStatus,
      attachments: sub.attachments.map((att) => ({
        id: att.id,
        file_name: att.fileName,
        file_url: att.fileUrl,
        file_type: att.fileType,
      })),
      histories: sub.histories.map((h) => ({
        id: h.id,
        version_number: h.versionNumber,
        status_snapshot: h.statusSnapshot,
        content_url_snapshot: h.contentUrlSnapshot,
        score_snapshot: h.scoreSnapshot,
        acted_by_id: h.actedById,
        acted_by_name: fullNameOf(h.actedBy),
        acted_by_role: h.actedBy?.role,
        remarks: h.remarks,
        recorded_at: h.recordedAt,
      })),
    };
  }

  async grade(id: number, dto: any, actor: any) {
    const sub = await this.prisma.submission.findUnique({
      where: { id },
      include: {
        assignment: { include: { course: true, rubrics: true } },
        histories: true,
      },
    });
    if (!sub) throw new NotFoundException('Submission not found.');
    if (actor.role === 'INSTRUCTOR' && sub.assignment.course.instructorId !== actor.sub) {
      throw new ForbiddenException('Only the assigned course instructor or an administrator can grade.');
    }

    const action = String(dto.submissionStatus || dto.submission_status || 'GRADED').toUpperCase();
    const feedback = dto.feedback ? String(dto.feedback).trim() : null;

    if (action === 'RETURNED') {
      if (!feedback || feedback.length < 5) {
        throw new BadRequestException('Please provide revision remarks (at least 5 characters) when returning.');
      }
      const updated = await this.prisma.submission.update({
        where: { id },
        data: {
          submissionStatus: 'RETURNED',
          feedback,
          gradedById: actor.sub,
          histories: {
            create: {
              actedById: actor.sub,
              versionNumber: sub.histories.length + 1,
              statusSnapshot: 'RETURNED',
              contentUrlSnapshot: sub.contentUrl,
              scoreSnapshot: sub.rawScore,
              remarks: feedback,
            },
          },
        },
        include: {
          student: { include: { profile: true } },
          gradedBy: { include: { profile: true } },
          attachments: true,
          histories: {
            include: { actedBy: { include: { profile: true } } },
            orderBy: { versionNumber: 'asc' },
          },
        },
      });
      return this.mapSubmission(updated);
    }

    let rawScore: number;
    const rubricScores = Array.isArray(dto.rubric_scores || dto.rubricScores)
      ? dto.rubric_scores || dto.rubricScores
      : [];
    if (rubricScores.length > 0 && sub.assignment.rubrics.length > 0) {
      let sum = 0;
      for (const r of sub.assignment.rubrics) {
        const entry = rubricScores.find((x: any) => Number(x.rubric_id ?? x.rubricId) === r.id);
        const pts = entry ? Number(entry.points_awarded ?? entry.pointsAwarded ?? 0) : 0;
        if (Number.isNaN(pts) || pts < 0 || pts > r.maxPoints) {
          throw new BadRequestException(`"${r.criterionTitle}" score must be between 0 and ${r.maxPoints}.`);
        }
        sum += pts;
      }
      rawScore = Math.round(sum);
    } else {
      rawScore = Number(dto.raw_score ?? dto.rawScore ?? dto.score);
    }

    if (Number.isNaN(rawScore) || !Number.isInteger(rawScore) || rawScore < 0 || rawScore > sub.assignment.maxScore) {
      throw new BadRequestException(`Score must be a whole number between 0 and ${sub.assignment.maxScore}.`);
    }

    const percentageScore = Number(((rawScore / sub.assignment.maxScore) * 100).toFixed(2));
    const performanceStatus = rawScore >= sub.assignment.passingScore ? 'PASSED' : 'NEEDS_IMPROVEMENT';

    const updated = await this.prisma.submission.update({
      where: { id },
      data: {
        rawScore,
        percentageScore,
        performanceStatus,
        submissionStatus: 'GRADED',
        feedback,
        gradedById: actor.sub,
        gradedAt: new Date(),
        histories: {
          create: {
            actedById: actor.sub,
            versionNumber: sub.histories.length + 1,
            statusSnapshot: 'GRADED',
            contentUrlSnapshot: sub.contentUrl,
            scoreSnapshot: rawScore,
            remarks: feedback || `Graded ${rawScore}/${sub.assignment.maxScore} (${percentageScore}%).`,
          },
        },
      },
      include: {
        student: { include: { profile: true } },
        gradedBy: { include: { profile: true } },
        attachments: true,
        histories: {
          include: { actedBy: { include: { profile: true } } },
          orderBy: { versionNumber: 'asc' },
        },
      },
    });
    return this.mapSubmission(updated);
  }
}
