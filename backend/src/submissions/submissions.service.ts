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
import { toUploadedFileMeta } from './multer.config';

@Injectable()
export class SubmissionsService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  private mapSubmission(s: any, enrollment?: any) {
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
      rubric_scores: (s.rubricScores || []).map((rs: any) => ({
        rubric_id: rs.rubricId,
        criterion_title: rs.rubric?.criterionTitle,
        max_points: rs.rubric?.maxPoints,
        points_awarded: rs.pointsAwarded,
        comment: rs.comment ?? undefined,
      })),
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
      section_id: enrollment?.sectionId ?? null,
      section_name: enrollment?.section?.sectionName ?? null,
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

  private normalizeAttachments(dto: any, files?: Express.Multer.File[]) {
    let rawAttachments: any[] = [];
    if (Array.isArray(dto?.attachments)) {
      rawAttachments = dto.attachments;
    } else if (typeof dto?.attachments === 'string' && dto.attachments.trim()) {
      try {
        const parsed = JSON.parse(dto.attachments);
        if (Array.isArray(parsed)) rawAttachments = parsed;
      } catch {
        // ignore invalid json
      }
    }

    const fromDto = rawAttachments
      .filter((att: any) => (att.fileName || att.file_name) && (att.fileUrl || att.file_url))
      .map((att: any) => ({
        fileName: String(att.fileName || att.file_name).trim(),
        fileUrl: String(att.fileUrl || att.file_url).trim(),
        fileType: String(att.fileType || att.file_type || 'FILE')
          .trim()
          .toUpperCase()
          .slice(0, 60),
      }));

    const fromMulter = (files || []).map((f) => {
      const meta = toUploadedFileMeta(f);
      return {
        fileName: meta.file_name,
        fileUrl: meta.file_url,
        fileType: meta.file_type,
      };
    });

    return [...fromDto, ...fromMulter];
  }

  async listMine(actor: any) {
    const where: any =
      actor.role === 'STUDENT'
        ? { studentId: actor.sub }
        : actor.role === 'INSTRUCTOR'
          ? {
              assignment: {
                course: {
                  OR: [
                    { instructorId: actor.sub },
                    { instructors: { some: { instructorId: actor.sub } } },
                  ],
                },
              },
            }
          : {};
    const rows = await this.prisma.submission.findMany({
      where,
      include: {
        student: { include: { profile: true } },
        gradedBy: { include: { profile: true } },
        assignment: { include: { course: true, outcome: true } },
        attachments: true,
        rubricScores: { include: { rubric: true } },
      },
      orderBy: { submittedAt: 'desc' },
    });
    const enrollments = await this.prisma.enrollment.findMany({
      where: {
        courseId: { in: [...new Set(rows.map((r) => r.assignment.courseId))] },
      },
      include: { section: true },
    });
    const enrByKey = new Map(
      enrollments.map((e) => [`${e.studentId}:${e.courseId}`, e]),
    );
    const filtered =
      actor.role === 'INSTRUCTOR'
        ? rows.filter((s) => {
            const enr = enrByKey.get(`${s.studentId}:${s.assignment.courseId}`);
            return enr
              ? enrollmentMatchesInstructorSection(enr as any, actor.sub)
              : s.assignment.course.instructorId === actor.sub;
          })
        : rows;
    return filtered.map((s) =>
      this.mapSubmission(s, enrByKey.get(`${s.studentId}:${s.assignment.courseId}`)),
    );
  }

  async listForAssignment(assignmentId: number, actor: any) {
    const a = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: { course: { include: { instructors: true } }, section: true },
    });
    if (!a) throw new NotFoundException('Assignment not found.');
    const mySections =
      actor.role === 'INSTRUCTOR'
        ? a.course.instructors.filter((ci) => ci.instructorId === actor.sub)
        : [];
    const ownsAssignmentSection = a.sectionId
      ? mySections.some((ci) => ci.id === a.sectionId)
      : mySections.length > 0;
    if (actor.role === 'INSTRUCTOR' && !ownsAssignmentSection) {
      throw new ForbiddenException('You do not have access to submissions for another instructor’s section.');
    }
    const [rows, enrollments] = await Promise.all([
      this.prisma.submission.findMany({
        where: { assignmentId },
        include: {
          student: { include: { profile: true } },
          gradedBy: { include: { profile: true } },
          assignment: { include: { course: true, outcome: true } },
          attachments: true,
          rubricScores: { include: { rubric: true } },
          histories: {
            include: { actedBy: { include: { profile: true } } },
            orderBy: { versionNumber: 'asc' },
          },
        },
        orderBy: { submittedAt: 'desc' },
      }),
      this.prisma.enrollment.findMany({
        where: { courseId: a.courseId },
        include: { section: true },
      }),
    ]);
    const enrByStudent = new Map(enrollments.map((e) => [e.studentId, e]));
    const visible =
      actor.role === 'INSTRUCTOR'
        ? rows.filter((s) => {
            const enr = enrByStudent.get(s.studentId);
            return enr
              ? enrollmentMatchesInstructorSection(enr as any, actor.sub, a.sectionId ?? undefined)
              : false;
          })
        : rows;
    return visible.map((s) => this.mapSubmission(s, enrByStudent.get(s.studentId)));
  }

  async submit(
    assignmentId: number,
    dto: any,
    actor: any,
    files?: Express.Multer.File[],
  ) {
    const a = await this.prisma.assignment.findUnique({ where: { id: assignmentId } });
    if (!a) throw new NotFoundException('Assignment not found.');

    const enr = await this.prisma.enrollment.findFirst({
      where: { studentId: actor.sub, courseId: a.courseId, enrollmentStatus: 'APPROVED' },
    });
    if (!enr) throw new ForbiddenException('You must have an APPROVED enrollment in this course to submit.');
    if (a.sectionId && enr.sectionId && a.sectionId !== enr.sectionId) {
      throw new ForbiddenException('This assignment belongs to a different course section.');
    }

    const existing = await this.prisma.submission.findUnique({
      where: { assignmentId_studentId: { assignmentId, studentId: actor.sub } },
    });
    if (existing) throw new ConflictException('Already submitted. Use resubmission if returned.');

    const attachments = this.normalizeAttachments(dto, files);
    let contentUrl = String(dto?.contentUrl || dto?.content_url || '').trim();
    if (!contentUrl && attachments.length > 0) {
      contentUrl = `Uploaded submission: ${attachments.map((att) => att.fileName).join(', ')}`;
    }
    if (attachments.length === 0 && contentUrl.length < 5) {
      throw new BadRequestException(
        'Please upload at least one submission file or provide a written response / repository URL (min 5 characters).',
      );
    }

    const now = new Date();
    const status = now > a.dueDate ? 'LATE' : 'SUBMITTED';

    const created = await this.prisma.submission.create({
      data: {
        assignmentId,
        studentId: actor.sub,
        submissionStatus: status,
        contentUrl,
        performanceStatus: 'PENDING',
        submittedAt: now,
        attachments: {
          create: attachments,
        },
        histories: {
          create: {
            actedById: actor.sub,
            versionNumber: 1,
            statusSnapshot: status,
            contentUrlSnapshot: contentUrl,
            remarks: dto?.remarks || 'Initial coursework submission.',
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

  async resubmit(
    assignmentId: number,
    dto: any,
    actor: any,
    files?: Express.Multer.File[],
  ) {
    const a = await this.prisma.assignment.findUnique({ where: { id: assignmentId } });
    if (!a) throw new NotFoundException('Assignment not found.');

    const sub = await this.prisma.submission.findUnique({
      where: { assignmentId_studentId: { assignmentId, studentId: actor.sub } },
      include: { histories: true, attachments: true },
    });
    if (!sub) throw new NotFoundException('No existing submission found.');
    if (sub.submissionStatus === 'GRADED') {
      throw new ForbiddenException('Graded submissions cannot be overwritten.');
    }

    const attachments = this.normalizeAttachments(dto, files);
    const hasAttachmentPayload =
      dto?.attachments !== undefined || (files && files.length > 0);
    let contentUrl = String(dto?.contentUrl || dto?.content_url || '').trim();
    if (!contentUrl && attachments.length > 0) {
      contentUrl = `Uploaded submission: ${attachments.map((att) => att.fileName).join(', ')}`;
    }
    if (!hasAttachmentPayload && sub.attachments.length === 0 && contentUrl.length < 5) {
      throw new BadRequestException(
        'Please upload at least one submission file or provide a written response / repository URL (min 5 characters).',
      );
    }

    const now = new Date();
    const status = now > a.dueDate ? 'LATE' : 'SUBMITTED';

    const updated = await this.prisma.submission.update({
      where: { id: sub.id },
      data: {
        contentUrl: contentUrl || sub.contentUrl,
        submissionStatus: status,
        submittedAt: now,
        ...(hasAttachmentPayload
          ? {
              attachments: {
                deleteMany: {},
                create: attachments,
              },
            }
          : {}),
        histories: {
          create: {
            actedById: actor.sub,
            versionNumber: sub.histories.length + 1,
            statusSnapshot: status,
            contentUrlSnapshot: contentUrl || sub.contentUrl,
            scoreSnapshot: sub.rawScore,
            remarks: dto?.remarks || 'Revised resubmission.',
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
        assignment: { include: { course: { include: { instructors: true } } } },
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
    const isAssigned =
      sub.assignment.course.instructorId === actor.sub ||
      sub.assignment.course.instructors.some((ci) => ci.instructorId === actor.sub);
    if (actor.role === 'INSTRUCTOR' && !isAssigned) {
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
        assignment: {
          include: { course: { include: { instructors: true } }, rubrics: true },
        },
        histories: true,
      },
    });
    if (!sub) throw new NotFoundException('Submission not found.');
    const ownedSections = sub.assignment.course.instructors.filter((ci) => ci.instructorId === actor.sub);
    const ownsAssignmentSection = sub.assignment.sectionId
      ? ownedSections.some((ci) => ci.id === sub.assignment.sectionId)
      : ownedSections.length > 0 || sub.assignment.course.instructorId === actor.sub;
    if (actor.role !== 'INSTRUCTOR' || !ownsAssignmentSection) {
      throw new ForbiddenException('Only an instructor handling this section can grade submissions.');
    }
    const studentEnrollment = await this.prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: sub.studentId, courseId: sub.assignment.courseId } },
      include: { section: true },
    });
    if (
      studentEnrollment &&
      !enrollmentMatchesInstructorSection(
        studentEnrollment as any,
        actor.sub,
        sub.assignment.sectionId ?? undefined,
      )
    ) {
      throw new ForbiddenException(
        'You can only grade submissions for students assigned to your section.',
      );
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
          rubricScores: { include: { rubric: true } },
          histories: {
            include: { actedBy: { include: { profile: true } } },
            orderBy: { versionNumber: 'asc' },
          },
        },
      });
      await this.notifications.create(sub.studentId, {
        type: 'SUBMISSION_RETURNED',
        title: `Returned for revision: ${sub.assignment.title}`,
        subtitle: feedback,
        link: `/assignments/${sub.assignmentId}`,
      });
      return this.mapSubmission(updated);
    }

    let rawScore: number;
    const rubricScoresInput = Array.isArray(dto.rubric_scores || dto.rubricScores)
      ? dto.rubric_scores || dto.rubricScores
      : [];
    const rubricRowsToSave: { rubricId: number; pointsAwarded: number; comment: string | null }[] = [];

    if (rubricScoresInput.length > 0 && sub.assignment.rubrics.length > 0) {
      let sum = 0;
      for (const r of sub.assignment.rubrics) {
        const entry = rubricScoresInput.find((x: any) => Number(x.rubric_id ?? x.rubricId) === r.id);
        const pts = entry ? Number(entry.points_awarded ?? entry.pointsAwarded ?? 0) : 0;
        if (Number.isNaN(pts) || pts < 0 || pts > r.maxPoints) {
          throw new BadRequestException(`"${r.criterionTitle}" score must be between 0 and ${r.maxPoints}.`);
        }
        sum += pts;
        rubricRowsToSave.push({
          rubricId: r.id,
          pointsAwarded: Math.round(pts),
          comment: entry?.comment ? String(entry.comment).trim() : null,
        });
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

    const updated = await this.prisma.$transaction(async (tx) => {
      if (rubricRowsToSave.length > 0) {
        await tx.submissionRubricScore.deleteMany({ where: { submissionId: id } });
      }
      return tx.submission.update({
        where: { id },
        data: {
          rawScore,
          percentageScore,
          performanceStatus,
          submissionStatus: 'GRADED',
          feedback,
          gradedById: actor.sub,
          gradedAt: new Date(),
          ...(rubricRowsToSave.length > 0
            ? {
                rubricScores: {
                  create: rubricRowsToSave,
                },
              }
            : {}),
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
          rubricScores: { include: { rubric: true } },
          histories: {
            include: { actedBy: { include: { profile: true } } },
            orderBy: { versionNumber: 'asc' },
          },
        },
      });
    });

    await this.notifications.create(sub.studentId, {
      type: 'SUBMISSION_GRADED',
      title: `Graded: ${sub.assignment.title}`,
      subtitle: `${rawScore}/${sub.assignment.maxScore} (${percentageScore}%) · ${performanceStatus}`,
      link: `/assignments/${sub.assignmentId}`,
    });

    return this.mapSubmission(updated);
  }
}
