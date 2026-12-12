import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { avatarForEmail, fullNameOf } from '../common/mappers';
import {
  computeCsuGradingSummary,
  computeWeightedCoScore,
  getDefaultCoDomain,
  getDefaultCoWeight,
} from '../common/csu-grading.util';
import {
  enrollmentMatchesInstructorSection,
  generateUniqueSectionJoinCode,
  nextAvailableSectionName,
  resolveInstructorSectionFromList,
} from '../common/section.util';

const JOIN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

@Injectable()
export class CoursesService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  private async generateUniqueJoinCode(): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt++) {
      const bytes = randomBytes(6);
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += JOIN_ALPHABET[bytes[i] % JOIN_ALPHABET.length];
      }
      const exists = await this.prisma.course.findUnique({ where: { joinCode: code } });
      if (!exists) return code;
    }
    return `CRS${Date.now().toString(36).toUpperCase().slice(-5)}`;
  }

  private mapBridgeInstructors(rows: any[] = [], viewerRole?: string, enrollments: any[] = []) {
    return rows
      .slice()
      .sort((a, b) => (a.isPrimary === b.isPrimary ? a.id - b.id : a.isPrimary ? -1 : 1))
      .map((ci) => {
        const matching = enrollments.filter((e) =>
          enrollmentMatchesInstructorSection(e, ci.instructorId, ci.id),
        );
        return {
          id: ci.id,
          course_id: ci.courseId,
          instructor_id: ci.instructorId,
          section_name: ci.sectionName || 'Section A',
          ...(viewerRole !== 'STUDENT' ? { join_code: ci.joinCode || null } : {}),
          enrolled_count: matching.filter((e) => e.enrollmentStatus === 'APPROVED').length,
          pending_count: matching.filter((e) => e.enrollmentStatus === 'PENDING').length,
          name: fullNameOf(ci.instructor),
          email: ci.instructor?.email || '',
          institutional_id: ci.instructor?.profile?.institutionalId ?? null,
          title: ci.instructor?.profile?.programOrTitle ?? null,
          avatar_url: avatarForEmail(ci.instructor?.email),
          is_primary: ci.isPrimary,
          assigned_at: ci.assignedAt,
        };
      });
  }

  private async ensureCourseInstructor(courseId: number, actor: any) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: { instructors: true },
    });
    if (!course) throw new NotFoundException('Course not found.');
    if (actor.role !== 'INSTRUCTOR') {
      throw new ForbiddenException(
        'Academic delivery and grading are restricted to assigned course instructors; administrators operate in governance and read-only audit mode.',
      );
    }
    const isAssigned =
      course.instructorId === actor.sub ||
      course.instructors.some((ci) => ci.instructorId === actor.sub);
    if (!isAssigned) {
      throw new ForbiddenException('You are not an assigned instructor for this course.');
    }
    return course;
  }

  private async ensureCourseViewer(courseId: number, actor: any) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: { instructors: true },
    });
    if (!course) throw new NotFoundException('Course not found.');
    if (actor.role === 'STUDENT') {
      const enr = await this.prisma.enrollment.findUnique({
        where: { studentId_courseId: { studentId: actor.sub, courseId } },
      });
      if (!enr || enr.enrollmentStatus !== 'APPROVED') {
        throw new ForbiddenException(
          'You must have an APPROVED enrollment in this course to access course materials.',
        );
      }
    }
    return course;
  }

  private computeStudentOutcomes(
    outcomes: any[],
    assignmentsByCo: Map<number, any[]>,
    interventionsByCo: Map<number, any>,
    submissionsByAssignment: Map<number, any>,
  ) {
    let graded_tasks_count = 0;
    let total_tasks_count = 0;

    const mappedOutcomes = outcomes.map((co, idx) => {
      let points_earned = 0;
      let points_possible = 0;
      let graded_count = 0;
      const co_weight_pct =
        co.weightPct !== null && co.weightPct !== undefined
          ? Number(co.weightPct)
          : getDefaultCoWeight(idx, outcomes.length);
      const domain_tag = co.domainTag || getDefaultCoDomain(idx);
      const coAssignments = assignmentsByCo.get(co.id) || [];
      total_tasks_count += coAssignments.length;

      const assignments = coAssignments.map((a) => {
        const sub = submissionsByAssignment.get(a.id);
        if (sub && sub.submissionStatus === 'GRADED' && sub.rawScore !== null) {
          points_earned += sub.rawScore;
          points_possible += a.maxScore;
          graded_count++;
          graded_tasks_count++;
        }
        return {
          id: a.id,
          title: a.title,
          category: a.category,
          weight_percentage: Number(a.weightPercentage),
          final_weight_pct: Number(((co_weight_pct * Number(a.weightPercentage)) / 100).toFixed(2)),
          domain_tag: a.domainTag || domain_tag,
          raw_score: sub?.rawScore ?? null,
          max_score: a.maxScore,
          percentage_score: sub?.percentageScore ? Number(sub.percentageScore) : null,
          submission_status: sub ? sub.submissionStatus : 'NOT_SUBMITTED',
          performance_status: sub ? sub.performanceStatus : 'PENDING',
        };
      });

      const co_score_pct = computeWeightedCoScore(assignments);
      const target_pct = Number(co.targetPct);
      const attained = co_score_pct !== null && co_score_pct >= target_pct;
      const intv = interventionsByCo.get(co.id) || null;
      const intervention = intv
        ? {
            id: intv.id,
            enrollment_id: intv.enrollmentId,
            co_id: intv.coId,
            recorded_by_id: intv.recordedById,
            recorded_by_name: intv.recordedBy ? fullNameOf(intv.recordedBy) : undefined,
            original_score_pct: Number(intv.originalScorePct),
            intervention_score_pct: Number(intv.interventionScorePct),
            passed: Boolean(intv.passed),
            remarks: intv.remarks ?? null,
            recorded_at: intv.recordedAt,
          }
        : null;
      const effective_attained = attained || Boolean(intervention?.passed);

      return {
        co_id: co.id,
        co_code: co.coCode,
        description: co.description,
        co_weight_pct,
        po_mapping: co.poMapping ?? null,
        domain_tag,
        points_earned,
        points_possible,
        co_score_pct,
        target_pct,
        attained,
        effective_attained,
        intervention,
        graded_count,
        total_assignments: coAssignments.length,
        assignments,
      };
    });

    const csu_grading = computeCsuGradingSummary(
      mappedOutcomes.map((o) => ({
        co_score_pct: o.co_score_pct,
        attained: o.attained,
        co_weight_pct: o.co_weight_pct,
        intervention_passed: o.intervention?.passed ?? false,
      })),
    );

    return {
      outcomes: mappedOutcomes,
      csu_grading,
      graded_tasks_count,
      total_tasks_count,
    };
  }

  async assignInstructor(courseId: number, dto: any) {
    const instructorId = Number(dto.instructor_id ?? dto.instructorId);
    const isPrimary = Boolean(dto.is_primary ?? dto.isPrimary ?? false);
    const requestedSection = String(dto.section_name ?? dto.sectionName ?? '').trim();
    if (!instructorId) throw new BadRequestException('instructor_id is required.');

    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: { instructors: true, enrollments: true },
    });
    if (!course) throw new NotFoundException('Course not found.');

    const instructor = await this.prisma.user.findUnique({ where: { id: instructorId } });
    if (!instructor || instructor.role !== 'INSTRUCTOR' || !instructor.isActive) {
      throw new BadRequestException('Target user must be an active INSTRUCTOR.');
    }

    const sectionName =
      requestedSection || nextAvailableSectionName(course.instructors.map((ci) => ci.sectionName));
    const dupName = course.instructors.find(
      (ci) => ci.sectionName.trim().toLowerCase() === sectionName.toLowerCase(),
    );
    if (dupName) {
      throw new ConflictException(`Section "${sectionName}" already exists in this course.`);
    }

    const joinCode = await generateUniqueSectionJoinCode(this.prisma);
    if (isPrimary) {
      await this.prisma.courseInstructor.updateMany({ where: { courseId }, data: { isPrimary: false } });
      await this.prisma.course.update({ where: { id: courseId }, data: { instructorId } });
    }
    await this.prisma.courseInstructor.create({
      data: { courseId, instructorId, sectionName, joinCode, isPrimary },
    });

    const [rows, enrollments] = await Promise.all([
      this.prisma.courseInstructor.findMany({
        where: { courseId },
        include: { instructor: { include: { profile: true } } },
      }),
      this.prisma.enrollment.findMany({ where: { courseId }, include: { section: true } }),
    ]);
    const mapped = this.mapBridgeInstructors(rows, 'ADMIN', enrollments);
    return { instructors: mapped, sections: mapped };
  }

  async syncInstructors(courseId: number, dto: any) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        instructors: { include: { instructor: { include: { profile: true } } } },
        enrollments: { include: { section: true } },
      },
    });
    if (!course) throw new NotFoundException('Course not found.');

    // Support rich `sections` array (1 Section -> 1 Course, allowing multiple sections per instructor)
    // as well as legacy `assignments` or `instructor_ids`.
    type DesiredSection = {
      id?: number;
      instructorId: number;
      sectionName: string;
      isPrimary: boolean;
    };
    const desired: DesiredSection[] = [];
    const usedNames = new Set<string>();

    if (Array.isArray(dto.sections) && dto.sections.length > 0) {
      for (const raw of dto.sections) {
        const iid = Number(raw.instructor_id ?? raw.instructorId);
        if (!iid) throw new BadRequestException('Every section requires an instructor_id.');
        let secName = String(raw.section_name ?? raw.sectionName ?? '').trim();
        if (!secName) secName = nextAvailableSectionName(usedNames);
        const key = secName.toLowerCase();
        if (usedNames.has(key)) {
          throw new ConflictException(`Duplicate section name "${secName}" within the same course.`);
        }
        usedNames.add(key);
        desired.push({
          id: raw.id ? Number(raw.id) : undefined,
          instructorId: iid,
          sectionName: secName,
          isPrimary: Boolean(raw.is_primary ?? raw.isPrimary ?? false),
        });
      }
    } else {
      const rawAssignments = Array.isArray(dto.assignments) ? dto.assignments : [];
      const rawIds =
        rawAssignments.length > 0
          ? rawAssignments.map((a: any) => Number(a.instructor_id ?? a.instructorId))
          : Array.isArray(dto.instructor_ids)
            ? dto.instructor_ids
            : Array.isArray(dto.instructorIds)
              ? dto.instructorIds
              : [];
      const instructorIds: number[] = [
        ...new Set<number>(rawIds.map((id: any) => Number(id)).filter((id: number) => id > 0)),
      ];
      if (instructorIds.length === 0) {
        throw new BadRequestException('At least one section / instructor must be assigned to the course.');
      }
      const primaryFromAssignments = rawAssignments.find((a: any) => a.is_primary || a.isPrimary);
      const requestedPrimary = Number(
        dto.primary_instructor_id ??
          dto.primaryInstructorId ??
          primaryFromAssignments?.instructor_id ??
          primaryFromAssignments?.instructorId ??
          0,
      );
      const primaryId = instructorIds.includes(requestedPrimary) ? requestedPrimary : instructorIds[0];
      const existingByIns = new Map(course.instructors.map((ci) => [ci.instructorId, ci]));

      for (const iid of instructorIds) {
        const fromAssign = rawAssignments.find(
          (a: any) => Number(a.instructor_id ?? a.instructorId) === iid,
        );
        const existingRow = existingByIns.get(iid);
        let secName =
          String(fromAssign?.section_name ?? fromAssign?.sectionName ?? '').trim() ||
          existingRow?.sectionName ||
          '';
        if (secName) {
          const key = secName.toLowerCase();
          if (usedNames.has(key)) {
            throw new ConflictException(`Duplicate section name "${secName}" within the same course.`);
          }
          usedNames.add(key);
        } else {
          secName = nextAvailableSectionName(usedNames);
          usedNames.add(secName.toLowerCase());
        }
        desired.push({
          id: existingRow?.id,
          instructorId: iid,
          sectionName: secName,
          isPrimary: iid === primaryId,
        });
      }
    }

    if (desired.length === 0) {
      throw new BadRequestException('A course must have at least one section.');
    }

    const allInstructorIds = [...new Set(desired.map((d) => d.instructorId))];
    const validInstructors = await this.prisma.user.findMany({
      where: { id: { in: allInstructorIds }, role: 'INSTRUCTOR', isActive: true },
    });
    if (validInstructors.length !== allInstructorIds.length) {
      throw new BadRequestException('Every section must be assigned to an active INSTRUCTOR.');
    }

    // Ensure exactly one section is primary
    if (!desired.some((d) => d.isPrimary)) {
      desired[0].isPrimary = true;
    } else {
      let seenPrimary = false;
      for (const d of desired) {
        if (d.isPrimary) {
          if (seenPrimary) d.isPrimary = false;
          else seenPrimary = true;
        }
      }
    }

    const keptIds = new Set(desired.map((d) => d.id).filter((id): id is number => Boolean(id)));
    for (const existingRow of course.instructors) {
      if (!keptIds.has(existingRow.id)) {
        const activeCount = course.enrollments.filter(
          (e) =>
            ['APPROVED', 'PENDING'].includes(e.enrollmentStatus) &&
            enrollmentMatchesInstructorSection(e, existingRow.instructorId, existingRow.id),
        ).length;
        if (activeCount > 0) {
          throw new ConflictException(
            `Cannot remove ${existingRow.sectionName} (${fullNameOf(existingRow.instructor)}) while ${activeCount} active/pending student(s) are enrolled in this section. Reassign students first.`,
          );
        }
      }
    }

    const primaryEntry = desired.find((d) => d.isPrimary) || desired[0];
    const newCodes: string[] = [];
    for (const d of desired) {
      if (!d.id) {
        let code = await generateUniqueSectionJoinCode(this.prisma);
        while (newCodes.includes(code)) {
          code = await generateUniqueSectionJoinCode(this.prisma);
        }
        newCodes.push(code);
      }
    }

    await this.prisma.$transaction(async (tx) => {
      const removedIds = course.instructors.map((ci) => ci.id).filter((id) => !keptIds.has(id));
      if (removedIds.length > 0) {
        await tx.courseInstructor.deleteMany({
          where: { courseId, id: { in: removedIds } },
        });
      }

      let codeIdx = 0;
      for (const d of desired) {
        const existingRow = d.id ? course.instructors.find((ci) => ci.id === d.id) : null;
        if (existingRow) {
          await tx.courseInstructor.update({
            where: { id: existingRow.id },
            data: {
              instructorId: d.instructorId,
              sectionName: d.sectionName,
              isPrimary: d.isPrimary,
            },
          });
          if (existingRow.instructorId !== d.instructorId) {
            await tx.enrollment.updateMany({
              where: { sectionId: existingRow.id },
              data: { facultyInChargeId: d.instructorId },
            });
          }
        } else {
          await tx.courseInstructor.create({
            data: {
              courseId,
              instructorId: d.instructorId,
              sectionName: d.sectionName,
              joinCode: newCodes[codeIdx++],
              isPrimary: d.isPrimary,
            },
          });
        }
      }

      await tx.course.update({
        where: { id: courseId },
        data: { instructorId: primaryEntry.instructorId },
      });
    });

    const [rows, enrollments] = await Promise.all([
      this.prisma.courseInstructor.findMany({
        where: { courseId },
        include: { instructor: { include: { profile: true } } },
      }),
      this.prisma.enrollment.findMany({ where: { courseId }, include: { section: true } }),
    ]);
    const mapped = this.mapBridgeInstructors(rows, 'ADMIN', enrollments);
    return {
      course_id: courseId,
      instructor_id: primaryEntry.instructorId,
      instructors: mapped,
      sections: mapped,
    };
  }

  async removeInstructor(courseId: number, instructorId: number) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        instructors: { include: { instructor: { include: { profile: true } } } },
        enrollments: { include: { section: true } },
      },
    });
    if (!course) throw new NotFoundException('Course not found.');
    const target = course.instructors.find((ci) => ci.instructorId === instructorId);
    if (!target) throw new NotFoundException('Instructor is not assigned to this course.');
    if (course.instructors.length <= 1) {
      throw new BadRequestException('A course must have at least one assigned instructor.');
    }
    const activeCount = course.enrollments.filter(
      (e) =>
        ['APPROVED', 'PENDING'].includes(e.enrollmentStatus) &&
        enrollmentMatchesInstructorSection(e, target.instructorId, target.id),
    ).length;
    if (activeCount > 0) {
      throw new ConflictException(
        `Cannot remove ${fullNameOf(target.instructor)} (${target.sectionName}) while ${activeCount} active/pending student(s) are assigned to their section. Reassign students first.`,
      );
    }

    await this.prisma.courseInstructor.delete({ where: { id: target.id } });
    if (target.isPrimary || course.instructorId === instructorId) {
      const next = course.instructors.find((ci) => ci.instructorId !== instructorId);
      if (next) {
        await this.prisma.courseInstructor.update({ where: { id: next.id }, data: { isPrimary: true } });
        await this.prisma.course.update({ where: { id: courseId }, data: { instructorId: next.instructorId } });
      }
    }

    const [rows, enrollments] = await Promise.all([
      this.prisma.courseInstructor.findMany({
        where: { courseId },
        include: { instructor: { include: { profile: true } } },
      }),
      this.prisma.enrollment.findMany({ where: { courseId }, include: { section: true } }),
    ]);
    const mapped = this.mapBridgeInstructors(rows, 'ADMIN', enrollments);
    return { instructors: mapped, sections: mapped };
  }

  async listCourses(actor: any) {
    const courses = await this.prisma.course.findMany({
      include: {
        instructor: { include: { profile: true } },
        instructors: { include: { instructor: { include: { profile: true } } } },
        enrollments: {
          include: {
            section: true,
            facultyInCharge: { include: { profile: true } },
            ...(actor.role === 'STUDENT' ? { interventions: true } : {}),
          },
        },
        outcomes: true,
        assignments: {
          include: {
            submissions: actor.role === 'STUDENT' ? { where: { studentId: actor.sub } } : false,
          },
        },
      },
      orderBy: { id: 'asc' },
    });

    return courses.flatMap((c): any[] => {
      const sections = this.mapBridgeInstructors((c as any).instructors, actor.role, c.enrollments);

      // Google Classroom model: an instructor only sees their own sections (1 card per section they handle),
      // never other instructors' sections or courses they do not teach.
      if (actor.role === 'INSTRUCTOR') {
        const ownedSections = sections.filter((s) => s.instructor_id === actor.sub);
        return ownedSections.map((mySec) => {
          const secEnrollments = c.enrollments.filter((e) =>
            enrollmentMatchesInstructorSection(e as any, actor.sub, mySec.id),
          );
          const secAssignments = c.assignments.filter(
            (a) => (a as any).sectionId === mySec.id || (!(a as any).sectionId && mySec.is_primary),
          );
          return {
            id: c.id,
            course_code: c.courseCode,
            title: c.title,
            description: c.description,
            academic_term: c.academicTerm,
            join_code: mySec.join_code ?? c.joinCode,
            instructor_id: mySec.instructor_id,
            instructor_name: mySec.name,
            instructor_title: mySec.title ?? null,
            instructor_avatar: mySec.avatar_url ?? null,
            instructors: [mySec],
            sections: [mySec],
            my_section: mySec,
            section_id: mySec.id,
            section_name: mySec.section_name,
            created_at: c.createdAt,
            updated_at: c.updatedAt,
            assignment_count: secAssignments.length,
            enrolled_count: secEnrollments.filter((e) => e.enrollmentStatus === 'APPROVED').length,
            pending_enrollment_count: secEnrollments.filter((e) => e.enrollmentStatus === 'PENDING').length,
            co_count: c.outcomes.length,
            co_attainment_pct: null,
            co_attained_count: 0,
          };
        });
      }

      const myEnr =
        actor.role === 'STUDENT'
          ? (c.enrollments as any[]).find((e) => e.studentId === actor.sub)
          : undefined;
      const enrollment_status =
        actor.role === 'STUDENT' ? (myEnr ? myEnr.enrollmentStatus : 'UNENROLLED') : undefined;
      const myStudentSection =
        actor.role === 'STUDENT' && myEnr
          ? sections.find(
              (s) => s.id === myEnr.sectionId || s.instructor_id === myEnr.facultyInChargeId,
            ) || null
          : null;

      const visibleAssignments =
        actor.role === 'STUDENT' && myStudentSection
          ? c.assignments.filter(
              (a) =>
                (a as any).sectionId === myStudentSection.id ||
                (!(a as any).sectionId && myStudentSection.is_primary),
            )
          : c.assignments;

      let co_attainment_pct: number | null = null;
      let co_attained_count = 0;
      if (actor.role === 'STUDENT' && enrollment_status === 'APPROVED' && c.outcomes.length > 0) {
        const interventionsByCo = new Map<number, any>(
          ((myEnr as any)?.interventions || []).map((iv: any) => [iv.coId, iv]),
        );
        const outcomeSummaries = c.outcomes.map((co, idx) => {
          const coAssigns = visibleAssignments.filter((a) => a.coId === co.id);
          const mapped = coAssigns.map((a) => {
            const sub = (a as any).submissions?.[0];
            return {
              raw_score: sub?.rawScore ?? null,
              max_score: a.maxScore,
              weight_percentage: Number(a.weightPercentage),
              submission_status: sub ? sub.submissionStatus : 'NOT_SUBMITTED',
            };
          });
          const co_score_pct = computeWeightedCoScore(mapped);
          const attained = co_score_pct !== null && co_score_pct >= Number(co.targetPct);
          const intv = interventionsByCo.get(co.id);
          const effectiveAttained = attained || Boolean(intv?.passed);
          if (effectiveAttained) co_attained_count++;
          return {
            co_score_pct,
            attained,
            intervention_passed: Boolean(intv?.passed),
            co_weight_pct: co.weightPct ? Number(co.weightPct) : getDefaultCoWeight(idx, c.outcomes.length),
          };
        });
        const csu = computeCsuGradingSummary(outcomeSummaries);
        co_attainment_pct =
          csu.weighted_average_pct !== null ? Math.round(csu.weighted_average_pct) : null;
      }

      const displayInstructor =
        myStudentSection ||
        (myEnr?.facultyInCharge
          ? {
              instructor_id: myEnr.facultyInChargeId,
              name: fullNameOf(myEnr.facultyInCharge),
              title: myEnr.facultyInCharge?.profile?.programOrTitle ?? null,
              avatar_url: avatarForEmail(myEnr.facultyInCharge?.email),
            }
          : null);

      return [
        {
          id: c.id,
          course_code: c.courseCode,
          title: c.title,
          description: c.description,
          academic_term: c.academicTerm,
          ...(actor.role !== 'STUDENT' ? { join_code: c.joinCode } : {}),
          instructor_id: displayInstructor?.instructor_id ?? c.instructorId,
          instructor_name: displayInstructor?.name ?? fullNameOf(c.instructor),
          instructor_title: displayInstructor?.title ?? c.instructor?.profile?.programOrTitle ?? null,
          instructor_avatar: displayInstructor?.avatar_url ?? avatarForEmail(c.instructor?.email),
          instructors: sections,
          sections,
          my_section: actor.role === 'STUDENT' ? myStudentSection : null,
          created_at: c.createdAt,
          updated_at: c.updatedAt,
          assignment_count: visibleAssignments.length,
          enrolled_count: c.enrollments.filter((e) => e.enrollmentStatus === 'APPROVED').length,
          pending_enrollment_count: c.enrollments.filter((e) => e.enrollmentStatus === 'PENDING').length,
          co_count: c.outcomes.length,
          co_attainment_pct,
          co_attained_count,
          enrollment_status,
          enrollment_id: myEnr?.id ?? null,
          section_id: myStudentSection?.id ?? myEnr?.sectionId ?? null,
          section_name: myStudentSection?.section_name ?? myEnr?.section?.sectionName ?? null,
          status_reason: myEnr?.statusReason ?? null,
          final_grade: myEnr?.finalGrade ? Number(myEnr.finalGrade) : null,
          final_grade_status: myEnr?.finalGradeStatus ?? null,
          grade_remarks: myEnr?.gradeRemarks ?? null,
          graded_at: myEnr?.gradedAt ?? null,
        },
      ];
    });
  }

  async createCourse(dto: any, actor: any) {
    const courseCode = String(dto.courseCode || dto.course_code || '').trim().toUpperCase();
    const title = String(dto.title || '').trim();
    const description = dto.description ? String(dto.description).trim() : null;
    const academicTerm =
      String(dto.academicTerm || dto.academic_term || 'AY 2025-2026 · 2nd Semester').trim() ||
      'AY 2025-2026 · 2nd Semester';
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

    const rawAssignments = Array.isArray(dto.assignments) ? dto.assignments : [];
    const extraIds = Array.isArray(dto.instructorIds || dto.instructor_ids)
      ? (dto.instructorIds || dto.instructor_ids).map(Number).filter((id: number) => id > 0)
      : rawAssignments.map((a: any) => Number(a.instructor_id ?? a.instructorId)).filter((id: number) => id > 0);
    const assignedIds: number[] = [...new Set<number>([instructorId, ...extraIds])];

    const sectionNameById = new Map<number, string>();
    const rawSectionNames = dto.section_names || dto.sectionNames;
    if (rawSectionNames && typeof rawSectionNames === 'object') {
      for (const [k, v] of Object.entries(rawSectionNames)) {
        const val = String(v || '').trim();
        if (val) sectionNameById.set(Number(k), val);
      }
    }
    for (const a of rawAssignments) {
      const iid = Number(a.instructor_id ?? a.instructorId);
      const val = String(a.section_name ?? a.sectionName ?? '').trim();
      if (iid > 0 && val) sectionNameById.set(iid, val);
    }
    const primarySectionName = String(dto.section_name ?? dto.sectionName ?? '').trim();
    if (primarySectionName && !sectionNameById.has(instructorId)) {
      sectionNameById.set(instructorId, primarySectionName);
    }

    const usedNames = new Set<string>();
    const resolvedSectionNames = new Map<number, string>();
    for (const id of assignedIds) {
      const explicit = sectionNameById.get(id);
      if (explicit) {
        if (usedNames.has(explicit.toLowerCase())) {
          throw new BadRequestException(`Duplicate section name "${explicit}" in course.`);
        }
        usedNames.add(explicit.toLowerCase());
        resolvedSectionNames.set(id, explicit);
      }
    }
    for (const id of assignedIds) {
      if (!resolvedSectionNames.has(id)) {
        const autoName = nextAvailableSectionName(usedNames);
        usedNames.add(autoName.toLowerCase());
        resolvedSectionNames.set(id, autoName);
      }
    }

    const joinCode = await this.generateUniqueJoinCode();
    const sectionJoinCodes = new Map<number, string>();
    for (const id of assignedIds) {
      let code = await generateUniqueSectionJoinCode(this.prisma);
      while (code === joinCode || Array.from(sectionJoinCodes.values()).includes(code)) {
        code = await generateUniqueSectionJoinCode(this.prisma);
      }
      sectionJoinCodes.set(id, code);
    }

    const c = await this.prisma.course.create({
      data: {
        courseCode,
        title,
        description,
        academicTerm,
        joinCode,
        instructorId,
        instructors: {
          create: assignedIds.map((id) => ({
            instructorId: id,
            sectionName: resolvedSectionNames.get(id)!,
            joinCode: sectionJoinCodes.get(id)!,
            isPrimary: id === instructorId,
          })),
        },
      },
      include: {
        instructor: { include: { profile: true } },
        instructors: { include: { instructor: { include: { profile: true } } } },
      },
    });
    const sections = this.mapBridgeInstructors((c as any).instructors, actor.role, []);

    return {
      id: c.id,
      course_code: c.courseCode,
      title: c.title,
      description: c.description,
      academic_term: c.academicTerm,
      join_code: sections.find((s) => s.instructor_id === actor.sub)?.join_code ?? c.joinCode,
      instructor_id: c.instructorId,
      instructor_name: fullNameOf(c.instructor),
      instructor_title: c.instructor?.profile?.programOrTitle ?? null,
      instructor_avatar: avatarForEmail(c.instructor?.email),
      instructors: sections,
      sections,
      created_at: c.createdAt,
      updated_at: c.updatedAt,
      assignment_count: 0,
      enrolled_count: 0,
      pending_enrollment_count: 0,
      co_count: 0,
    };
  }

  async updateCourse(courseId: number, dto: any, actor: any) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: { instructors: true },
    });
    if (!course) throw new NotFoundException('Course not found.');
    const isAssigned =
      course.instructorId === actor.sub ||
      course.instructors.some((ci) => ci.instructorId === actor.sub);
    if (actor.role === 'INSTRUCTOR' && !isAssigned) {
      throw new ForbiddenException('You can only edit courses you are assigned to.');
    }

    const data: any = {};
    if (actor.role === 'ADMIN') {
      if (dto.course_code !== undefined || dto.courseCode !== undefined) {
        const nextCode = String(dto.course_code ?? dto.courseCode).trim().toUpperCase();
        if (nextCode.length < 3 || nextCode.length > 50) {
          throw new BadRequestException('Course code must be between 3 and 50 characters.');
        }
        const dup = await this.prisma.course.findFirst({
          where: { courseCode: nextCode, id: { not: courseId } },
        });
        if (dup) throw new ConflictException(`Course code "${nextCode}" already exists.`);
        data.courseCode = nextCode;
      }
      if (dto.title !== undefined) {
        const nextTitle = String(dto.title).trim();
        if (nextTitle.length < 3 || nextTitle.length > 200) {
          throw new BadRequestException('Course title must be between 3 and 200 characters.');
        }
        data.title = nextTitle;
      }
      if (dto.academic_term !== undefined || dto.academicTerm !== undefined) {
        const nextTerm = String(dto.academic_term ?? dto.academicTerm).trim();
        if (nextTerm) data.academicTerm = nextTerm;
      }
    }

    if (dto.description !== undefined) {
      data.description = dto.description ? String(dto.description).trim() : null;
    }

    if (dto.regenerate_join_code || dto.regenerateJoinCode) {
      if (actor.role === 'INSTRUCTOR') {
        const reqSecId = dto.section_id || dto.sectionId ? Number(dto.section_id || dto.sectionId) : undefined;
        const myRow = resolveInstructorSectionFromList(course.instructors, actor.sub, reqSecId);
        if (myRow) {
          const nextCode = await generateUniqueSectionJoinCode(this.prisma);
          await this.prisma.courseInstructor.update({
            where: { id: myRow.id },
            data: { joinCode: nextCode },
          });
        } else {
          data.joinCode = await this.generateUniqueJoinCode();
        }
      } else {
        const targetSecId = Number(dto.section_id ?? dto.sectionId ?? 0);
        if (targetSecId) {
          const secRow = course.instructors.find((ci) => ci.id === targetSecId);
          if (!secRow) throw new NotFoundException('Target section not found in this course.');
          await this.prisma.courseInstructor.update({
            where: { id: secRow.id },
            data: { joinCode: await generateUniqueSectionJoinCode(this.prisma) },
          });
        } else {
          data.joinCode = await this.generateUniqueJoinCode();
        }
      }
    }

    const updated = await this.prisma.course.update({
      where: { id: courseId },
      data,
      include: {
        instructor: { include: { profile: true } },
        instructors: { include: { instructor: { include: { profile: true } } } },
        enrollments: { include: { section: true } },
      },
    });
    const sections = this.mapBridgeInstructors(
      (updated as any).instructors,
      actor.role,
      updated.enrollments,
    );
    const mySection =
      actor.role === 'INSTRUCTOR'
        ? sections.find((s) => s.instructor_id === actor.sub) || null
        : null;

    return {
      id: updated.id,
      course_code: updated.courseCode,
      title: updated.title,
      description: updated.description,
      academic_term: updated.academicTerm,
      join_code: mySection?.join_code ?? updated.joinCode,
      instructor_id: updated.instructorId,
      instructor_name: fullNameOf(updated.instructor),
      instructor_title: updated.instructor?.profile?.programOrTitle ?? null,
      instructor_avatar: avatarForEmail(updated.instructor?.email),
      instructors: sections,
      sections,
      my_section: mySection,
      created_at: updated.createdAt,
      updated_at: updated.updatedAt,
    };
  }

  async getCourseDetail(courseId: number, actor: any, requestedSectionId?: number) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        instructor: { include: { profile: true } },
        instructors: { include: { instructor: { include: { profile: true } } } },
        modules: { orderBy: { sequenceOrder: 'asc' } },
        announcements: {
          include: { author: { include: { profile: true } } },
          orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
        },
        outcomes: { include: { assignments: true }, orderBy: { id: 'asc' } },
        enrollments: {
          include: {
            section: true,
            facultyInCharge: { include: { profile: true } },
            gradedBy: { include: { profile: true } },
          },
        },
        assignments: {
          include: {
            outcome: true,
            module: true,
            rubrics: true,
            submissions: {
              include: {
                attachments: true,
                rubricScores: true,
              },
            },
          },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!course) throw new NotFoundException('Course not found.');

    const sections = this.mapBridgeInstructors(
      (course as any).instructors,
      actor.role,
      course.enrollments,
    );

    let myInstructorSection: (typeof sections)[number] | null = null;
    if (actor.role === 'INSTRUCTOR') {
      const owned = resolveInstructorSectionFromList(
        (course as any).instructors,
        actor.sub,
        requestedSectionId,
      );
      if (!owned) {
        throw new ForbiddenException(
          'Access denied: this section is handled by another instructor.',
        );
      }
      myInstructorSection = sections.find((s) => s.id === owned.id) || null;
    }

    let adminTargetSection: (typeof sections)[number] | null = null;
    if (actor.role === 'ADMIN' && requestedSectionId) {
      adminTargetSection = sections.find((s) => s.id === requestedSectionId) || null;
      if (!adminTargetSection) {
        throw new NotFoundException('Section not found in this course.');
      }
    }

    const myEnr =
      actor.role === 'STUDENT'
        ? course.enrollments.find((e) => e.studentId === actor.sub)
        : undefined;
    const myStudentSection =
      actor.role === 'STUDENT' && myEnr
        ? sections.find(
            (s) => s.id === myEnr.sectionId || s.instructor_id === myEnr.facultyInChargeId,
          ) || null
        : null;
    const isApprovedStudent =
      actor.role !== 'STUDENT' || myEnr?.enrollmentStatus === 'APPROVED';

    const scopedSection =
      actor.role === 'INSTRUCTOR'
        ? myInstructorSection
        : actor.role === 'ADMIN'
          ? adminTargetSection
          : myStudentSection;

    let roster: any[] = [];
    if (actor.role === 'INSTRUCTOR' || actor.role === 'ADMIN') {
      const allStudents = await this.prisma.user.findMany({
        where: { role: 'STUDENT', isActive: true, verificationStatus: 'VERIFIED' },
        include: { profile: true },
        orderBy: { id: 'asc' },
      });
      roster = allStudents
        .map((stu) => {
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
              status_note = 'Withdrawn from course with approval';
            }
          }

          const enrSection = enr
            ? sections.find(
                (s) => s.id === enr.sectionId || s.instructor_id === enr.facultyInChargeId,
              ) || null
            : null;
          const inOtherSection =
            actor.role === 'INSTRUCTOR' &&
            Boolean(enr) &&
            ['APPROVED', 'PENDING'].includes(enr!.enrollmentStatus) &&
            !enrollmentMatchesInstructorSection(enr as any, actor.sub, myInstructorSection?.id);

          return {
            student_id: stu.id,
            first_name: stu.profile?.firstName || 'Student',
            last_name: stu.profile?.lastName || '',
            email: stu.email,
            institutional_id: stu.profile?.institutionalId ?? null,
            department: stu.profile?.department ?? null,
            program_or_title: stu.profile?.programOrTitle ?? null,
            enrollment_id: enr?.id ?? null,
            section_id: enrSection?.id ?? enr?.sectionId ?? null,
            section_name: enrSection?.section_name ?? enr?.section?.sectionName ?? null,
            faculty_in_charge_id: enr?.facultyInChargeId ?? enrSection?.instructor_id ?? null,
            status,
            status_label,
            status_note,
            status_reason: enr?.statusReason ?? null,
            enrolled_at: enr?.enrolledAt ?? null,
            faculty_in_charge_name: enr?.facultyInCharge
              ? fullNameOf(enr.facultyInCharge)
              : enrSection?.name ?? null,
            in_other_section: inOtherSection,
            final_grade: enr?.finalGrade ? Number(enr.finalGrade) : null,
            final_grade_status: enr?.finalGradeStatus ?? null,
            grade_remarks: enr?.gradeRemarks ?? null,
            graded_by_name: enr?.gradedBy ? fullNameOf(enr.gradedBy) : null,
            graded_at: enr?.gradedAt ?? null,
          };
        })
        .filter((row) => {
          if (actor.role === 'INSTRUCTOR') {
            return !row.in_other_section;
          }
          if (actor.role === 'ADMIN' && adminTargetSection) {
            return !['APPROVED', 'PENDING'].includes(row.status) || row.section_id === adminTargetSection.id;
          }
          return true;
        });
    }

    const relevantEnrollments = scopedSection
      ? course.enrollments.filter((e) =>
          enrollmentMatchesInstructorSection(
            e as any,
            scopedSection.instructor_id,
            scopedSection.id,
          ),
        )
      : course.enrollments;

    const sectionMatchesItem = (itemSectionId?: number | null) => {
      if (!scopedSection) return true;
      return itemSectionId ? itemSectionId === scopedSection.id : Boolean(scopedSection.is_primary);
    };

    const visibleModules = isApprovedStudent
      ? course.modules.filter(
          (m) => (actor.role !== 'STUDENT' || m.isPublished) && sectionMatchesItem((m as any).sectionId),
        )
      : [];
    const visibleAnnouncements = isApprovedStudent
      ? course.announcements.filter((a) => sectionMatchesItem((a as any).sectionId))
      : [];
    const visibleAssignments = isApprovedStudent
      ? course.assignments.filter((a) => sectionMatchesItem((a as any).sectionId))
      : [];

    const visibleSections =
      actor.role === 'INSTRUCTOR' && myInstructorSection
        ? [myInstructorSection]
        : actor.role === 'STUDENT' && myStudentSection && ['APPROVED', 'PENDING'].includes(myEnr?.enrollmentStatus || '')
          ? [myStudentSection]
          : sections;

    const displayInstructor =
      (actor.role === 'INSTRUCTOR' ? myInstructorSection : myStudentSection) ||
      adminTargetSection ||
      (myEnr?.facultyInCharge
        ? {
            instructor_id: myEnr.facultyInChargeId,
            name: fullNameOf(myEnr.facultyInCharge),
            title: myEnr.facultyInCharge?.profile?.programOrTitle ?? null,
            avatar_url: avatarForEmail(myEnr.facultyInCharge?.email),
          }
        : null);

    return {
      id: course.id,
      course_code: course.courseCode,
      title: course.title,
      description: course.description,
      academic_term: course.academicTerm,
      ...(actor.role !== 'STUDENT'
        ? { join_code: myInstructorSection?.join_code ?? adminTargetSection?.join_code ?? course.joinCode }
        : {}),
      instructor_id: displayInstructor?.instructor_id ?? course.instructorId,
      instructor_name: displayInstructor?.name ?? fullNameOf(course.instructor),
      instructor_title: displayInstructor?.title ?? course.instructor?.profile?.programOrTitle ?? null,
      instructor_avatar: displayInstructor?.avatar_url ?? avatarForEmail(course.instructor?.email),
      instructors: visibleSections,
      sections: actor.role === 'ADMIN' || actor.role === 'STUDENT' ? sections : visibleSections,
      my_section: actor.role === 'INSTRUCTOR' ? myInstructorSection : actor.role === 'ADMIN' ? adminTargetSection : myStudentSection,
      created_at: course.createdAt,
      updated_at: course.updatedAt,
      enrollment_status:
        actor.role === 'STUDENT' ? (myEnr ? myEnr.enrollmentStatus : 'UNENROLLED') : undefined,
      enrollment_id: myEnr?.id ?? null,
      section_id: (actor.role === 'INSTRUCTOR' ? myInstructorSection?.id : actor.role === 'ADMIN' ? adminTargetSection?.id : myStudentSection?.id ?? myEnr?.sectionId) ?? null,
      section_name: (actor.role === 'INSTRUCTOR' ? myInstructorSection?.section_name : actor.role === 'ADMIN' ? adminTargetSection?.section_name : myStudentSection?.section_name ?? myEnr?.section?.sectionName) ?? null,
      status_reason: myEnr?.statusReason ?? null,
      final_grade: myEnr?.finalGrade ? Number(myEnr.finalGrade) : null,
      final_grade_status: myEnr?.finalGradeStatus ?? null,
      grade_remarks: myEnr?.gradeRemarks ?? null,
      graded_at: myEnr?.gradedAt ?? null,
      enrolled_count: relevantEnrollments.filter((e) => e.enrollmentStatus === 'APPROVED').length,
      pending_enrollment_count: relevantEnrollments.filter((e) => e.enrollmentStatus === 'PENDING').length,
      modules: visibleModules.map((m) => ({
        id: m.id,
        course_id: m.courseId,
        section_id: (m as any).sectionId ?? null,
        title: m.title,
        summary: m.summary,
        sequence_order: m.sequenceOrder,
        is_published: m.isPublished,
      })),
      announcements: visibleAnnouncements.map((a) => ({
        id: a.id,
        course_id: a.courseId,
        section_id: (a as any).sectionId ?? null,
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
        weight_pct: co.weightPct !== null && co.weightPct !== undefined ? Number(co.weightPct) : null,
        po_mapping: co.poMapping ?? null,
        domain_tag: co.domainTag ?? null,
        assignment_count: co.assignments.filter((a) => sectionMatchesItem((a as any).sectionId)).length,
      })),
      assignments: isApprovedStudent
        ? visibleAssignments.map((a) => {
            const mySub =
              actor.role === 'STUDENT'
                ? a.submissions.find((s) => s.studentId === actor.sub) || null
                : null;
            const coWeight =
              a.outcome?.weightPct !== null && a.outcome?.weightPct !== undefined
                ? Number(a.outcome.weightPct)
                : null;
            const visibleSubs =
              actor.role === 'INSTRUCTOR' && myInstructorSection
                ? a.submissions.filter((s) => {
                    const enr = course.enrollments.find((e) => e.studentId === s.studentId);
                    return enr
                      ? enrollmentMatchesInstructorSection(
                          enr as any,
                          actor.sub,
                          myInstructorSection!.id,
                        )
                      : false;
                  })
                : a.submissions;
            return {
              id: a.id,
              course_id: a.courseId,
              section_id: (a as any).sectionId ?? null,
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
                coWeight !== null
                  ? Number(((coWeight * Number(a.weightPercentage)) / 100).toFixed(2))
                  : null,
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
                    rubric_scores: (mySub.rubricScores || []).map((rs) => ({
                      rubric_id: rs.rubricId,
                      points_awarded: rs.pointsAwarded,
                      comment: rs.comment ?? undefined,
                    })),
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
              submission_count: visibleSubs.length,
              ungraded_count: visibleSubs.filter((s) => s.submissionStatus !== 'GRADED').length,
            };
          })
        : [],
      roster,
    };
  }

  async listModules(courseId: number, actor: any, requestedSectionId?: number) {
    const course = await this.ensureCourseViewer(courseId, actor);
    let sectionIdFilter: number | undefined = requestedSectionId;
    if (actor.role === 'INSTRUCTOR') {
      const sec = resolveInstructorSectionFromList(course.instructors, actor.sub, requestedSectionId);
      if (!sec) throw new ForbiddenException('Access denied: this section belongs to another instructor.');
      sectionIdFilter = sec.id;
    } else if (actor.role === 'STUDENT') {
      const enr = await this.prisma.enrollment.findUnique({
        where: { studentId_courseId: { studentId: actor.sub, courseId } },
      });
      if (enr?.sectionId) sectionIdFilter = enr.sectionId;
    }
    const mods = await this.prisma.courseModule.findMany({
      where: {
        courseId,
        ...(sectionIdFilter ? { sectionId: sectionIdFilter } : {}),
        ...(actor.role === 'STUDENT' ? { isPublished: true } : {}),
      },
      orderBy: { sequenceOrder: 'asc' },
    });
    return mods.map((m) => ({
      id: m.id,
      course_id: m.courseId,
      section_id: (m as any).sectionId ?? null,
      title: m.title,
      summary: m.summary,
      sequence_order: m.sequenceOrder,
      is_published: m.isPublished,
    }));
  }

  async createModule(courseId: number, dto: any, actor: any) {
    const course = await this.ensureCourseInstructor(courseId, actor);
    const reqSecId = dto.section_id ?? dto.sectionId ? Number(dto.section_id ?? dto.sectionId) : undefined;
    const section = resolveInstructorSectionFromList(course.instructors, actor.sub, reqSecId);
    if (!section) throw new ForbiddenException('Access denied: you do not handle this section.');
    const title = String(dto.title || '').trim();
    if (title.length < 3) throw new BadRequestException('Module title must be at least 3 characters.');
    const count = await this.prisma.courseModule.count({ where: { courseId, sectionId: section.id } });
    const sequenceOrder = Number(dto.sequenceOrder ?? dto.sequence_order ?? count + 1);
    const isPublished = dto.isPublished ?? dto.is_published ?? true;
    const m = await this.prisma.courseModule.create({
      data: {
        courseId,
        sectionId: section.id,
        title,
        summary: dto.summary ? String(dto.summary).trim() : null,
        sequenceOrder,
        isPublished: Boolean(isPublished),
      },
    });
    return {
      id: m.id,
      course_id: m.courseId,
      section_id: (m as any).sectionId ?? null,
      title: m.title,
      summary: m.summary,
      sequence_order: m.sequenceOrder,
      is_published: m.isPublished,
    };
  }

  async updateModule(courseId: number, moduleId: number, dto: any, actor: any) {
    const course = await this.ensureCourseInstructor(courseId, actor);
    const mod = await this.prisma.courseModule.findFirst({ where: { id: moduleId, courseId } });
    if (!mod) throw new NotFoundException('Module not found.');
    const modSection = (mod as any).sectionId
      ? course.instructors.find((ci) => ci.id === (mod as any).sectionId)
      : null;
    if (modSection && modSection.instructorId !== actor.sub) {
      throw new ForbiddenException('Access denied: you can only edit modules in your own section.');
    }

    const title = dto.title !== undefined ? String(dto.title).trim() : mod.title;
    if (title.length < 3) throw new BadRequestException('Module title must be at least 3 characters.');
    const sequenceOrder =
      dto.sequence_order !== undefined || dto.sequenceOrder !== undefined
        ? Number(dto.sequence_order ?? dto.sequenceOrder)
        : mod.sequenceOrder;
    const isPublished =
      dto.is_published !== undefined
        ? Boolean(dto.is_published)
        : dto.isPublished !== undefined
          ? Boolean(dto.isPublished)
          : mod.isPublished;

    if (sequenceOrder !== mod.sequenceOrder) {
      const clash = await this.prisma.courseModule.findFirst({
        where: { courseId, sectionId: (mod as any).sectionId ?? null, sequenceOrder, id: { not: moduleId } },
      });
      if (clash) {
        throw new ConflictException(`Another module in this section already uses sequence order ${sequenceOrder}.`);
      }
    }

    const updated = await this.prisma.courseModule.update({
      where: { id: moduleId },
      data: {
        title,
        summary: dto.summary !== undefined ? (dto.summary ? String(dto.summary).trim() : null) : mod.summary,
        sequenceOrder,
        isPublished,
      },
    });
    return {
      id: updated.id,
      course_id: updated.courseId,
      section_id: (updated as any).sectionId ?? null,
      title: updated.title,
      summary: updated.summary,
      sequence_order: updated.sequenceOrder,
      is_published: updated.isPublished,
    };
  }

  async deleteModule(courseId: number, moduleId: number, actor: any) {
    const course = await this.ensureCourseInstructor(courseId, actor);
    const mod = await this.prisma.courseModule.findFirst({ where: { id: moduleId, courseId } });
    if (!mod) throw new NotFoundException('Module not found.');
    const modSection = (mod as any).sectionId
      ? course.instructors.find((ci) => ci.id === (mod as any).sectionId)
      : null;
    if (modSection && modSection.instructorId !== actor.sub) {
      throw new ForbiddenException('Access denied: you can only delete modules in your own section.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.assignment.updateMany({
        where: { moduleId },
        data: { moduleId: null },
      });
      await tx.courseModule.delete({ where: { id: moduleId } });
    });
    return { message: 'Module deleted.' };
  }

  async listAnnouncements(courseId: number, actor: any, requestedSectionId?: number) {
    const course = await this.ensureCourseViewer(courseId, actor);
    let sectionIdFilter: number | undefined = requestedSectionId;
    if (actor.role === 'INSTRUCTOR') {
      const sec = resolveInstructorSectionFromList(course.instructors, actor.sub, requestedSectionId);
      if (!sec) throw new ForbiddenException('Access denied: this section belongs to another instructor.');
      sectionIdFilter = sec.id;
    } else if (actor.role === 'STUDENT') {
      const enr = await this.prisma.enrollment.findUnique({
        where: { studentId_courseId: { studentId: actor.sub, courseId } },
      });
      if (enr?.sectionId) sectionIdFilter = enr.sectionId;
    }
    const rows = await this.prisma.courseAnnouncement.findMany({
      where: {
        courseId,
        ...(sectionIdFilter ? { sectionId: sectionIdFilter } : {}),
      },
      include: { author: { include: { profile: true } } },
      orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map((a) => ({
      id: a.id,
      course_id: a.courseId,
      section_id: (a as any).sectionId ?? null,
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
    const course = await this.ensureCourseInstructor(courseId, actor);
    const reqSecId = dto.section_id ?? dto.sectionId ? Number(dto.section_id ?? dto.sectionId) : undefined;
    const section = resolveInstructorSectionFromList(course.instructors, actor.sub, reqSecId);
    if (!section) throw new ForbiddenException('Access denied: you do not handle this section.');
    const title = String(dto.title || '').trim();
    const content = String(dto.content || '').trim();
    if (title.length < 3) throw new BadRequestException('Announcement title must be at least 3 characters.');
    if (content.length < 5) throw new BadRequestException('Announcement content must be at least 5 characters.');
    const a = await this.prisma.courseAnnouncement.create({
      data: {
        courseId,
        sectionId: section.id,
        authorId: actor.sub,
        title,
        content,
        isPinned: Boolean(dto.isPinned ?? dto.is_pinned ?? false),
      },
      include: { author: { include: { profile: true } } },
    });

    const enrolled = await this.prisma.enrollment.findMany({
      where: { courseId, enrollmentStatus: 'APPROVED' },
      include: { section: true },
    });
    const secStudentIds = enrolled
      .filter((e) => enrollmentMatchesInstructorSection(e as any, actor.sub, section.id))
      .map((e) => e.studentId);
    await this.notifications.createForMany(
      secStudentIds,
      {
        type: 'ANNOUNCEMENT',
        title: `${course.courseCode} (${section.sectionName}): ${title}`,
        subtitle: `Posted by ${fullNameOf(a.author)}`,
        link: `/courses/${courseId}?tab=announcements`,
      },
    );

    return {
      id: a.id,
      course_id: a.courseId,
      section_id: (a as any).sectionId ?? null,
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

  async updateAnnouncement(courseId: number, annId: number, dto: any, actor: any) {
    const course = await this.ensureCourseInstructor(courseId, actor);
    const ann = await this.prisma.courseAnnouncement.findFirst({ where: { id: annId, courseId } });
    if (!ann) throw new NotFoundException('Announcement not found.');
    const annSection = (ann as any).sectionId
      ? course.instructors.find((ci) => ci.id === (ann as any).sectionId)
      : null;
    if (annSection && annSection.instructorId !== actor.sub) {
      throw new ForbiddenException('Access denied: you can only edit announcements in your own section.');
    }

    const title = dto.title !== undefined ? String(dto.title).trim() : ann.title;
    const content = dto.content !== undefined ? String(dto.content).trim() : ann.content;
    if (title.length < 3) throw new BadRequestException('Announcement title must be at least 3 characters.');
    if (content.length < 5) throw new BadRequestException('Announcement content must be at least 5 characters.');
    const isPinned =
      dto.is_pinned !== undefined
        ? Boolean(dto.is_pinned)
        : dto.isPinned !== undefined
          ? Boolean(dto.isPinned)
          : ann.isPinned;

    const updated = await this.prisma.courseAnnouncement.update({
      where: { id: annId },
      data: { title, content, isPinned },
      include: { author: { include: { profile: true } } },
    });
    return {
      id: updated.id,
      course_id: updated.courseId,
      section_id: (updated as any).sectionId ?? null,
      author_id: updated.authorId,
      author_name: fullNameOf(updated.author),
      author_role: updated.author?.role,
      title: updated.title,
      content: updated.content,
      is_pinned: updated.isPinned,
      created_at: updated.createdAt,
      updated_at: updated.updatedAt,
    };
  }

  async deleteAnnouncement(courseId: number, annId: number, actor: any) {
    const course = await this.ensureCourseInstructor(courseId, actor);
    const ann = await this.prisma.courseAnnouncement.findFirst({ where: { id: annId, courseId } });
    if (!ann) throw new NotFoundException('Announcement not found.');
    const annSection = (ann as any).sectionId
      ? course.instructors.find((ci) => ci.id === (ann as any).sectionId)
      : null;
    if (annSection && annSection.instructorId !== actor.sub) {
      throw new ForbiddenException('Access denied: you can only delete announcements in your own section.');
    }
    await this.prisma.courseAnnouncement.delete({ where: { id: annId } });
    return { message: 'Announcement deleted.' };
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
      weight_pct: co.weightPct !== null && co.weightPct !== undefined ? Number(co.weightPct) : null,
      po_mapping: co.poMapping ?? null,
      domain_tag: co.domainTag ?? null,
      assignment_count: co.assignments.length,
    }));
  }

  async createOutcome(courseId: number, dto: any, actor: any) {
    await this.ensureCourseInstructor(courseId, actor);
    const coCode = String(dto.coCode || dto.co_code || '').trim().toUpperCase();
    const description = String(dto.description || '').trim();
    const targetPct = Number(dto.targetPct ?? dto.target_pct ?? 60);
    const rawWeight = dto.weightPct ?? dto.weight_pct;
    const weightPct =
      rawWeight !== undefined && rawWeight !== null && rawWeight !== '' ? Number(rawWeight) : null;
    const poMapping = dto.poMapping || dto.po_mapping ? String(dto.poMapping || dto.po_mapping).trim() : null;
    const domainTag = dto.domainTag || dto.domain_tag ? String(dto.domainTag || dto.domain_tag).trim().toUpperCase() : null;

    if (coCode.length < 2) throw new BadRequestException('CO code is required (e.g., CO1).');
    if (description.length < 5) throw new BadRequestException('CO description must be at least 5 characters.');
    if (Number.isNaN(targetPct) || targetPct < 1 || targetPct > 100) {
      throw new BadRequestException('target_pct must be between 1 and 100.');
    }
    if (weightPct !== null && (Number.isNaN(weightPct) || weightPct <= 0 || weightPct > 100)) {
      throw new BadRequestException('weight_pct must be between 0.01 and 100.');
    }
    const existing = await this.prisma.courseOutcome.findUnique({
      where: { courseId_coCode: { courseId, coCode } },
    });
    if (existing) throw new ConflictException(`Course Outcome "${coCode}" already exists for this course.`);

    const co = await this.prisma.courseOutcome.create({
      data: { courseId, coCode, description, targetPct, weightPct, poMapping, domainTag },
    });
    return {
      id: co.id,
      course_id: co.courseId,
      co_code: co.coCode,
      description: co.description,
      target_pct: Number(co.targetPct),
      weight_pct: co.weightPct !== null && co.weightPct !== undefined ? Number(co.weightPct) : null,
      po_mapping: co.poMapping ?? null,
      domain_tag: co.domainTag ?? null,
      assignment_count: 0,
    };
  }

  async updateOutcome(courseId: number, coId: number, dto: any, actor: any) {
    await this.ensureCourseInstructor(courseId, actor);
    const existing = await this.prisma.courseOutcome.findFirst({
      where: { id: coId, courseId },
      include: { assignments: true },
    });
    if (!existing) throw new NotFoundException('Course Outcome not found.');

    const coCode =
      dto.co_code !== undefined || dto.coCode !== undefined
        ? String(dto.co_code ?? dto.coCode).trim().toUpperCase()
        : existing.coCode;
    const description =
      dto.description !== undefined ? String(dto.description).trim() : existing.description;
    const targetPct =
      dto.target_pct !== undefined || dto.targetPct !== undefined
        ? Number(dto.target_pct ?? dto.targetPct)
        : Number(existing.targetPct);
    const rawWeight = dto.weight_pct ?? dto.weightPct;
    const weightPct =
      dto.weight_pct !== undefined || dto.weightPct !== undefined
        ? rawWeight !== null && rawWeight !== ''
          ? Number(rawWeight)
          : null
        : existing.weightPct !== null
          ? Number(existing.weightPct)
          : null;

    if (coCode.length < 2) throw new BadRequestException('CO code is required.');
    if (description.length < 5) throw new BadRequestException('CO description must be at least 5 characters.');
    if (Number.isNaN(targetPct) || targetPct < 1 || targetPct > 100) {
      throw new BadRequestException('target_pct must be between 1 and 100.');
    }
    if (weightPct !== null && (Number.isNaN(weightPct) || weightPct <= 0 || weightPct > 100)) {
      throw new BadRequestException('weight_pct must be between 0.01 and 100.');
    }
    if (coCode !== existing.coCode) {
      const dup = await this.prisma.courseOutcome.findUnique({
        where: { courseId_coCode: { courseId, coCode } },
      });
      if (dup) throw new ConflictException(`Course Outcome "${coCode}" already exists.`);
    }

    const updated = await this.prisma.courseOutcome.update({
      where: { id: coId },
      data: {
        coCode,
        description,
        targetPct,
        weightPct,
        poMapping:
          dto.po_mapping !== undefined || dto.poMapping !== undefined
            ? (dto.po_mapping ?? dto.poMapping)
              ? String(dto.po_mapping ?? dto.poMapping).trim()
              : null
            : existing.poMapping,
        domainTag:
          dto.domain_tag !== undefined || dto.domainTag !== undefined
            ? (dto.domain_tag ?? dto.domainTag)
              ? String(dto.domain_tag ?? dto.domainTag).trim().toUpperCase()
              : null
            : existing.domainTag,
      },
    });

    return {
      id: updated.id,
      course_id: updated.courseId,
      co_code: updated.coCode,
      description: updated.description,
      target_pct: Number(updated.targetPct),
      weight_pct: updated.weightPct !== null && updated.weightPct !== undefined ? Number(updated.weightPct) : null,
      po_mapping: updated.poMapping ?? null,
      domain_tag: updated.domainTag ?? null,
      assignment_count: existing.assignments.length,
    };
  }

  async deleteOutcome(courseId: number, coId: number, actor: any) {
    await this.ensureCourseInstructor(courseId, actor);
    const existing = await this.prisma.courseOutcome.findFirst({
      where: { id: coId, courseId },
      include: { assignments: { select: { id: true } } },
    });
    if (!existing) throw new NotFoundException('Course Outcome not found.');
    if (existing.assignments.length > 0) {
      throw new ConflictException(
        `Cannot delete ${existing.coCode} because ${existing.assignments.length} assignment(s) are mapped to it. Reassign or delete those assignments first.`,
      );
    }
    await this.prisma.courseOutcome.delete({ where: { id: coId } });
    return { message: 'Course Outcome deleted.' };
  }

  async getStudentCOAttainment(courseId: number, studentId: number, actor: any) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        instructors: true,
        outcomes: { orderBy: { id: 'asc' } },
        assignments: {
          include: { submissions: { where: { studentId } } },
          orderBy: { id: 'asc' },
        },
        enrollments: {
          where: { studentId },
          include: {
            section: true,
            facultyInCharge: { include: { profile: true } },
            interventions: { include: { recordedBy: { include: { profile: true } } } },
          },
        },
      },
    });
    if (!course) throw new NotFoundException('Course not found.');
    const mySection =
      actor.role === 'INSTRUCTOR'
        ? course.instructors.find((ci) => ci.instructorId === actor.sub) || null
        : null;
    if (actor.role === 'STUDENT') {
      if (actor.sub !== studentId) {
        throw new ForbiddenException('Students can only view their own Course Outcome attainment.');
      }
      const myEnr = course.enrollments[0];
      if (!myEnr || myEnr.enrollmentStatus !== 'APPROVED') {
        throw new ForbiddenException('You must be enrolled (APPROVED) in this course to view your CO report.');
      }
    }
    const isAssignedInstructor =
      course.instructorId === actor.sub ||
      (course as any).instructors?.some((ci: any) => ci.instructorId === actor.sub);
    if (actor.role === 'INSTRUCTOR' && !isAssignedInstructor) {
      throw new ForbiddenException('Instructors can only view CO attainment for their assigned courses.');
    }

    const student = await this.prisma.user.findUnique({
      where: { id: studentId },
      include: { profile: true },
    });
    const enr = course.enrollments[0] || null;
    if (
      actor.role === 'INSTRUCTOR' &&
      enr &&
      !enrollmentMatchesInstructorSection(enr as any, actor.sub)
    ) {
      throw new ForbiddenException(
        'Students assigned to another section are managed by that section’s faculty-in-charge.',
      );
    }

    const sectionAssignments = enr?.sectionId
      ? course.assignments.filter((a) => !(a as any).sectionId || (a as any).sectionId === enr.sectionId)
      : course.assignments;

    const assignmentsByCo = new Map<number, any[]>();
    const submissionsByAssignment = new Map<number, any>();
    for (const a of sectionAssignments) {
      const list = assignmentsByCo.get(a.coId) || [];
      list.push(a);
      assignmentsByCo.set(a.coId, list);
      if (a.submissions[0]) submissionsByAssignment.set(a.id, a.submissions[0]);
    }
    const interventionsByCo = new Map<number, any>(
      (enr?.interventions || []).map((iv) => [iv.coId, iv]),
    );

    const computed = this.computeStudentOutcomes(
      course.outcomes,
      assignmentsByCo,
      interventionsByCo,
      submissionsByAssignment,
    );

    return {
      course_id: course.id,
      course_code: course.courseCode,
      course_title: course.title,
      enrollment_id: enr?.id ?? null,
      section_id: enr?.sectionId ?? null,
      section_name: enr?.section?.sectionName ?? null,
      instructor_name: enr?.facultyInCharge ? fullNameOf(enr.facultyInCharge) : null,
      student_id: studentId,
      student_name: fullNameOf(student),
      overall_attainment_pct: computed.csu_grading.weighted_average_pct,
      attained_count: computed.outcomes.filter((o) => o.effective_attained).length,
      total_outcomes: computed.outcomes.length,
      graded_tasks_count: computed.graded_tasks_count,
      total_tasks_count: computed.total_tasks_count,
      final_grade: enr?.finalGrade ? Number(enr.finalGrade) : null,
      final_grade_status: enr?.finalGradeStatus ?? null,
      grade_remarks: enr?.gradeRemarks ?? null,
      graded_at: enr?.gradedAt ?? null,
      csu_grading: computed.csu_grading,
      outcomes: computed.outcomes,
    };
  }

  async getClassCOAttainmentMatrix(courseId: number, actor: any, requestedSectionId?: number) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        instructors: true,
        outcomes: { orderBy: { id: 'asc' } },
        assignments: {
          include: { submissions: true },
          orderBy: { id: 'asc' },
        },
        enrollments: {
          where: { enrollmentStatus: 'APPROVED' },
          include: {
            section: true,
            facultyInCharge: { include: { profile: true } },
            student: { include: { profile: true } },
            interventions: { include: { recordedBy: { include: { profile: true } } } },
          },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!course) throw new NotFoundException('Course not found.');
    let mySection: (typeof course.instructors)[number] | null = null;
    if (actor.role === 'INSTRUCTOR') {
      mySection = resolveInstructorSectionFromList(course.instructors, actor.sub, requestedSectionId);
      if (!mySection) {
        throw new ForbiddenException(
          'Access denied: you do not handle this course section.',
        );
      }
    } else if (actor.role === 'ADMIN' && requestedSectionId) {
      const exists = course.instructors.some((ci) => ci.id === requestedSectionId);
      if (!exists) throw new NotFoundException('Section not found in this course.');
    }

    const visibleEnrollments =
      actor.role === 'INSTRUCTOR' && mySection
        ? course.enrollments.filter((enr) =>
            enrollmentMatchesInstructorSection(enr as any, actor.sub, mySection!.id),
          )
        : actor.role === 'ADMIN' && requestedSectionId
          ? course.enrollments.filter((enr) => enr.sectionId === requestedSectionId)
          : course.enrollments;

    const outcomeHeaders = course.outcomes.map((co, idx) => ({
      id: co.id,
      co_code: co.coCode,
      target_pct: Number(co.targetPct),
      weight_pct:
        co.weightPct !== null && co.weightPct !== undefined
          ? Number(co.weightPct)
          : getDefaultCoWeight(idx, course.outcomes.length),
    }));

    const rows = visibleEnrollments.map((enr) => {
      const studentAssignments = enr.sectionId
        ? course.assignments.filter((a) => !(a as any).sectionId || (a as any).sectionId === enr.sectionId)
        : course.assignments;
      const assignmentsByCo = new Map<number, any[]>();
      const submissionsByAssignment = new Map<number, any>();
      for (const a of studentAssignments) {
        const list = assignmentsByCo.get(a.coId) || [];
        list.push(a);
        assignmentsByCo.set(a.coId, list);
        const sub = a.submissions.find((s) => s.studentId === enr.studentId);
        if (sub) submissionsByAssignment.set(a.id, sub);
      }
      const interventionsByCo = new Map<number, any>(
        (enr.interventions || []).map((iv) => [iv.coId, iv]),
      );
      const computed = this.computeStudentOutcomes(
        course.outcomes,
        assignmentsByCo,
        interventionsByCo,
        submissionsByAssignment,
      );

      return {
        enrollment_id: enr.id,
        student_id: enr.studentId,
        student_name: fullNameOf(enr.student),
        institutional_id: enr.student?.profile?.institutionalId ?? null,
        program_or_title: enr.student?.profile?.programOrTitle ?? null,
        section_id: enr.sectionId ?? null,
        section_name: enr.section?.sectionName ?? null,
        instructor_name: enr.facultyInCharge ? fullNameOf(enr.facultyInCharge) : null,
        outcomes: computed.outcomes.map((o) => ({
          co_id: o.co_id,
          co_code: o.co_code,
          co_score_pct: o.co_score_pct,
          target_pct: o.target_pct,
          attained: o.attained,
          effective_attained: o.effective_attained,
          intervention: o.intervention,
        })),
        weighted_average_pct: computed.csu_grading.weighted_average_pct,
        attained_count: computed.outcomes.filter((o) => o.effective_attained).length,
        total_outcomes: computed.outcomes.length,
        graded_tasks_count: computed.graded_tasks_count,
        total_tasks_count: computed.total_tasks_count,
        csu_grading: computed.csu_grading,
        final_grade: enr.finalGrade ? Number(enr.finalGrade) : null,
        final_grade_status: enr.finalGradeStatus ?? null,
        grade_remarks: enr.gradeRemarks ?? null,
      };
    });

    return {
      course_id: course.id,
      course_code: course.courseCode,
      course_title: course.title,
      academic_term: course.academicTerm,
      outcomes: outcomeHeaders,
      rows,
    };
  }

  async recordIntervention(courseId: number, dto: any, actor: any) {
    const course = await this.ensureCourseInstructor(courseId, actor);
    const mySection = course.instructors.find((ci) => ci.instructorId === actor.sub) || null;
    const enrollmentId = Number(dto.enrollment_id ?? dto.enrollmentId);
    const coId = Number(dto.co_id ?? dto.coId);
    const interventionScorePct = Number(dto.intervention_score_pct ?? dto.interventionScorePct);
    const passed = Boolean(dto.passed);
    const remarks = dto.remarks ? String(dto.remarks).trim() : null;

    if (!enrollmentId || !coId) {
      throw new BadRequestException('enrollment_id and co_id are required.');
    }
    if (Number.isNaN(interventionScorePct) || interventionScorePct < 0 || interventionScorePct > 100) {
      throw new BadRequestException('intervention_score_pct must be between 0 and 100.');
    }

    const enr = await this.prisma.enrollment.findFirst({
      where: { id: enrollmentId, courseId, enrollmentStatus: 'APPROVED' },
      include: { section: true },
    });
    if (!enr) throw new NotFoundException('Approved enrollment not found in this course.');
    if (!enrollmentMatchesInstructorSection(enr as any, actor.sub)) {
      throw new ForbiddenException(
        'You can only record interventions for students in your own section.',
      );
    }

    const co = await this.prisma.courseOutcome.findFirst({ where: { id: coId, courseId } });
    if (!co) throw new NotFoundException('Course Outcome not found in this course.');

    const report = await this.getStudentCOAttainment(courseId, enr.studentId, actor);
    const coReport = report.outcomes.find((o) => o.co_id === coId);
    const originalScorePct = coReport?.co_score_pct ?? 0;

    const saved = await this.prisma.courseIntervention.upsert({
      where: { enrollmentId_coId: { enrollmentId, coId } },
      update: {
        recordedById: actor.sub,
        originalScorePct,
        interventionScorePct,
        passed,
        remarks,
        recordedAt: new Date(),
      },
      create: {
        enrollmentId,
        coId,
        recordedById: actor.sub,
        originalScorePct,
        interventionScorePct,
        passed,
        remarks,
      },
      include: { recordedBy: { include: { profile: true } } },
    });

    await this.notifications.create(enr.studentId, {
      type: 'INTERVENTION',
      title: `${course.courseCode} ${co.coCode} Intervention ${passed ? 'Passed' : 'Recorded'}`,
      subtitle: `Intervention score: ${interventionScorePct}%${remarks ? ` — ${remarks}` : ''}`,
      link: `/courses/${courseId}?tab=attainment`,
    });

    return {
      id: saved.id,
      enrollment_id: saved.enrollmentId,
      co_id: saved.coId,
      recorded_by_id: saved.recordedById,
      recorded_by_name: fullNameOf(saved.recordedBy),
      original_score_pct: Number(saved.originalScorePct),
      intervention_score_pct: Number(saved.interventionScorePct),
      passed: saved.passed,
      remarks: saved.remarks ?? null,
      recorded_at: saved.recordedAt,
    };
  }
}
