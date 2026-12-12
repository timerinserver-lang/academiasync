import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  const defaultPasswordHash = await argon2.hash('Password123!', { type: argon2.argon2id });
  const localAdminHash = await argon2.hash('ChangeMe123!', { type: argon2.argon2id });

  await prisma.user.upsert({
    where: { email: 'admin@academiasync.local' },
    update: {},
    create: {
      email: 'admin@academiasync.local',
      passwordHash: localAdminHash,
      role: 'ADMIN',
      profile: { create: { firstName: 'System', lastName: 'Administrator', department: 'CCIS' } },
    },
  });

  const admin = await prisma.user.upsert({
    where: { email: 'admin@example.com' },
    update: {},
    create: {
      email: 'admin@example.com',
      passwordHash: defaultPasswordHash,
      role: 'ADMIN',
      profile: {
        create: {
          firstName: 'Ana',
          lastName: 'Reyes',
          institutionalId: 'ADM-2018-003',
          department: 'Academic Affairs',
          programOrTitle: 'System Administrator',
        },
      },
    },
  });

  const ramon = await prisma.user.upsert({
    where: { email: 'instructor@example.com' },
    update: {},
    create: {
      email: 'instructor@example.com',
      passwordHash: defaultPasswordHash,
      role: 'INSTRUCTOR',
      profile: {
        create: {
          firstName: 'Ramon',
          lastName: 'Dela Cruz',
          institutionalId: 'FAC-2019-014',
          department: 'CCIS',
          programOrTitle: 'Assistant Professor III',
        },
      },
    },
  });

  const maria = await prisma.user.upsert({
    where: { email: 'maria@example.com' },
    update: {},
    create: {
      email: 'maria@example.com',
      passwordHash: defaultPasswordHash,
      role: 'INSTRUCTOR',
      profile: {
        create: {
          firstName: 'Maria',
          lastName: 'Lopez',
          institutionalId: 'FAC-2020-021',
          department: 'CCIS',
          programOrTitle: 'Instructor II',
        },
      },
    },
  });

  const jane = await prisma.user.upsert({
    where: { email: 'student@example.com' },
    update: {},
    create: {
      email: 'student@example.com',
      passwordHash: defaultPasswordHash,
      role: 'STUDENT',
      profile: {
        create: {
          firstName: 'Jane',
          lastName: 'Doe',
          institutionalId: '2024-01042',
          department: 'CCIS',
          programOrTitle: 'BSIT',
        },
      },
    },
  });

  const mark = await prisma.user.upsert({
    where: { email: 'mark@example.com' },
    update: {},
    create: {
      email: 'mark@example.com',
      passwordHash: defaultPasswordHash,
      role: 'STUDENT',
      profile: {
        create: {
          firstName: 'Mark',
          lastName: 'Santos',
          institutionalId: '2024-01088',
          department: 'CCIS',
          programOrTitle: 'BSIT',
        },
      },
    },
  });

  const pendingStudent = await prisma.user.upsert({
    where: { email: 'pending@example.com' },
    update: {},
    create: {
      email: 'pending@example.com',
      passwordHash: defaultPasswordHash,
      role: 'STUDENT',
      verificationStatus: 'PENDING_VERIFICATION',
      verificationProofUrl: '/api/v1/submissions/files/seed-student-cor.pdf',
      verificationProofName: 'carlo-mendoza-cor-2026.pdf',
      profile: {
        create: {
          firstName: 'Carlo',
          lastName: 'Mendoza',
          institutionalId: '2026-01409',
          department: 'CCIS',
          programOrTitle: 'BSIT',
        },
      },
    },
  });

  // Clean up legacy section-suffixed codes/programs in pre-seeded local databases idempotently
  await prisma.course.updateMany({
    where: { courseCode: 'ITE-18-AIEM1' },
    data: { courseCode: 'ITE-18' },
  });
  await prisma.profile.updateMany({
    where: { programOrTitle: { in: ['BSIT - AIEM1', 'BSIT - AIEM2', 'BSIT - 3A'] } },
    data: { programOrTitle: 'BSIT' },
  });
  await prisma.profile.updateMany({
    where: { programOrTitle: 'BSCS - 3A' },
    data: { programOrTitle: 'BSCS' },
  });

  const ite18 = await prisma.course.upsert({
    where: { courseCode: 'ITE-18' },
    update: {},
    create: {
      courseCode: 'ITE-18',
      title: 'Application Development and Emerging Technologies',
      description:
        'Design and build full-stack, component-based web applications with RESTful APIs, normalized databases, RBAC security, and OBE assessment workflows.',
      academicTerm: 'AY 2025-2026 · 2nd Semester',
      joinCode: 'ITE18A',
      instructorId: ramon.id,
    },
  });

  const ite18SecA = await prisma.courseInstructor.upsert({
    where: { courseId_sectionName: { courseId: ite18.id, sectionName: 'Section A' } },
    update: { isPrimary: true, instructorId: ramon.id, joinCode: 'ITE18A' },
    create: {
      courseId: ite18.id,
      instructorId: ramon.id,
      sectionName: 'Section A',
      joinCode: 'ITE18A',
      isPrimary: true,
    },
  });
  const ite18SecB = await prisma.courseInstructor.upsert({
    where: { courseId_sectionName: { courseId: ite18.id, sectionName: 'Section B' } },
    update: { instructorId: maria.id, joinCode: 'ITE18B' },
    create: {
      courseId: ite18.id,
      instructorId: maria.id,
      sectionName: 'Section B',
      joinCode: 'ITE18B',
      isPrimary: false,
    },
  });

  const it108 = await prisma.course.upsert({
    where: { courseCode: 'IT 108' },
    update: {
      title: 'Advanced Database Management Systems',
      description:
        'Practical study of advanced SQL queries, Database Design & Modeling (ER normalization 1NF-BCNF, views, indexing), Functions, Stored Procedures, Triggers, RBAC Security, Backup & Recovery, and NoSQL architectures. (F-CID-010 Rev.3)',
    },
    create: {
      courseCode: 'IT 108',
      title: 'Advanced Database Management Systems',
      description:
        'Practical study of advanced SQL queries, Database Design & Modeling (ER normalization 1NF-BCNF, views, indexing), Functions, Stored Procedures, Triggers, RBAC Security, Backup & Recovery, and NoSQL architectures. (F-CID-010 Rev.3)',
      academicTerm: 'AY 2025-2026 · 2nd Semester',
      joinCode: 'IT108A',
      instructorId: maria.id,
    },
  });

  const it108SecA = await prisma.courseInstructor.upsert({
    where: { courseId_sectionName: { courseId: it108.id, sectionName: 'Section A' } },
    update: { isPrimary: true, instructorId: maria.id, joinCode: 'IT108A' },
    create: {
      courseId: it108.id,
      instructorId: maria.id,
      sectionName: 'Section A',
      joinCode: 'IT108A',
      isPrimary: true,
    },
  });

  const it108Outcomes = [
    {
      coCode: 'CO1',
      description:
        'Comprehend and Evaluate the role of database management systems in information technology applications within organizations/industry.',
      targetPct: 60,
      weightPct: 31.25,
      poMapping: 'PO-1: E, PO-2: E, PO-4: E, PO-6: D',
      domainTag: 'C/P/A',
    },
    {
      coCode: 'CO2',
      description:
        'Demonstrate and Analyze an existing organization/industry process flow to design and implement a more structured database model that matches the standards based under realistic constraints and conditions.',
      targetPct: 60,
      weightPct: 43.75,
      poMapping: 'PO-1: E, PO-2: E, PO-3: E, PO-4: E, PO-6: D',
      domainTag: 'C/P/A',
    },
    {
      coCode: 'CO3',
      description:
        'Construct complex queries including subqueries and join operations, implement triggers, set user authorization & privileges for database security.',
      targetPct: 60,
      weightPct: 25.0,
      poMapping: 'PO-1: E, PO-2: E, PO-3: E, PO-4: E, PO-6: D',
      domainTag: 'C/P/A',
    },
  ];

  const createdCOs: Record<string, number> = {};
  for (const co of it108Outcomes) {
    const saved = await prisma.courseOutcome.upsert({
      where: { courseId_coCode: { courseId: it108.id, coCode: co.coCode } },
      update: {
        description: co.description,
        targetPct: co.targetPct,
        weightPct: co.weightPct,
        poMapping: co.poMapping,
        domainTag: co.domainTag,
      },
      create: {
        courseId: it108.id,
        ...co,
      },
    });
    createdCOs[co.coCode] = saved.id;
  }

  const it108Modules = [
    {
      sequenceOrder: 1,
      title: 'Module 1 (Weeks 2-7): SQL Joins, Subqueries & Normalization (CO1)',
      summary: 'Basic SQL & Joins, subqueries across clauses, and 1NF-BCNF normalization.',
    },
    {
      sequenceOrder: 2,
      title: 'Module 2 (Weeks 8-12): Views, Indexing, Functions, Procedures & Triggers (CO2)',
      summary: 'Controlled data access via views, indexing performance, functions, procedures, and triggers.',
    },
    {
      sequenceOrder: 3,
      title: 'Module 3 (Weeks 13-16): RBAC Security, Backup & Recovery, Architectures & NoSQL (CO3)',
      summary: 'CIA triad, roles & privileges, backup/recovery, distributed & NoSQL databases.',
    },
  ];

  for (const mod of it108Modules) {
    const existingMod = await prisma.courseModule.findFirst({
      where: { courseId: it108.id, sequenceOrder: mod.sequenceOrder, sectionId: it108SecA.id },
    });
    if (existingMod) {
      await prisma.courseModule.update({
        where: { id: existingMod.id },
        data: { title: mod.title, summary: mod.summary },
      });
    } else {
      await prisma.courseModule.create({
        data: { courseId: it108.id, sectionId: it108SecA.id, ...mod, isPublished: true },
      });
    }
  }

  const existingIt108Assignments = await prisma.assignment.count({ where: { courseId: it108.id } });
  if (existingIt108Assignments === 0) {
    const now = Date.now();
    await prisma.assignment.createMany({
      data: [
        {
          courseId: it108.id,
          sectionId: it108SecA.id,
          coId: createdCOs['CO1'],
          title: 'Activity Sheet #1: Basic SQL Joins & Aggregate Functions',
          description: 'Execute PostgreSQL JOIN queries, GROUP BY aggregates, and normalization analysis.',
          category: 'ACTIVITY',
          domainTag: 'C',
          maxScore: 50,
          passingScore: 30,
          weightPercentage: 38.4,
          dueDate: new Date(now + 5 * 86400000),
        },
        {
          courseId: it108.id,
          sectionId: it108SecA.id,
          coId: createdCOs['CO1'],
          title: 'Midterm Written Exam (CO1 Component)',
          description: 'Evaluate DBMS architecture, SQL query processing, and 1NF-BCNF normalization.',
          category: 'EXAM',
          domainTag: 'C',
          maxScore: 100,
          passingScore: 60,
          weightPercentage: 36.0,
          dueDate: new Date(now + 10 * 86400000),
        },
        {
          courseId: it108.id,
          sectionId: it108SecA.id,
          coId: createdCOs['CO2'],
          title: 'Activity Sheet #4: Database Views, Indexing & Functions',
          description: 'Create controlled database views, evaluate indexes, and write custom functions.',
          category: 'LABORATORY',
          domainTag: 'C/P',
          maxScore: 50,
          passingScore: 30,
          weightPercentage: 42.86,
          dueDate: new Date(now + 14 * 86400000),
        },
        {
          courseId: it108.id,
          sectionId: it108SecA.id,
          coId: createdCOs['CO3'],
          title: 'MCO3 Technical Paper: RBAC Security, Backup/Recovery & NoSQL',
          description: 'Configure PostgreSQL RBAC roles, backup/recovery plans, and NoSQL architecture analysis.',
          category: 'PROJECT',
          domainTag: 'C/A/P',
          maxScore: 100,
          passingScore: 60,
          weightPercentage: 100.0,
          dueDate: new Date(now + 21 * 86400000),
        },
      ],
    });
  }

  for (const stu of [jane, mark]) {
    const ite18Section = stu.id === jane.id ? ite18SecA : ite18SecB;
    await prisma.enrollment.upsert({
      where: { studentId_courseId: { studentId: stu.id, courseId: ite18.id } },
      update: {
        enrollmentStatus: 'APPROVED',
        sectionId: ite18Section.id,
        facultyInChargeId: ite18Section.instructorId,
      },
      create: {
        studentId: stu.id,
        courseId: ite18.id,
        sectionId: ite18Section.id,
        facultyInChargeId: ite18Section.instructorId,
        enrollmentStatus: 'APPROVED',
      },
    });
    await prisma.enrollment.upsert({
      where: { studentId_courseId: { studentId: stu.id, courseId: it108.id } },
      update: {
        enrollmentStatus: 'APPROVED',
        sectionId: it108SecA.id,
        facultyInChargeId: it108SecA.instructorId,
      },
      create: {
        studentId: stu.id,
        courseId: it108.id,
        sectionId: it108SecA.id,
        facultyInChargeId: it108SecA.instructorId,
        enrollmentStatus: 'APPROVED',
      },
    });
  }

  console.log(
    `Seeded admin (${admin.email}), instructors (${ramon.email}, ${maria.email}), students (${jane.email}, ${mark.email}, pending: ${pendingStudent.email}), and courses (${ite18.courseCode}, ${it108.courseCode}).`,
  );
}

main().finally(async () => prisma.$disconnect());
