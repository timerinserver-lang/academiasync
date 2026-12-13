import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type {
  Role,
  VerificationStatus,
  EnrollmentStatus,
  FinalGradeStatus,
  AssignmentCategory,
  SubmissionStatus,
  PerformanceStatus,
  RubricScoreInput,
} from '~/types'

export interface DbUser {
  id: number
  email: string
  password_hash: string
  role: Role
  is_active: boolean
  verification_status: VerificationStatus
  verification_proof_url?: string | null
  verification_proof_name?: string | null
  verification_notes?: string | null
  verified_by_id?: number | null
  verified_at?: string | null
  created_at: string
  updated_at: string
}

export interface DbProfile {
  id: number
  user_id: number
  first_name: string
  last_name: string
  institutional_id: string | null
  department: string | null
  program_or_title: string | null
  contact_number: string | null
  avatar_url?: string | null
}

export interface DbRefreshToken {
  id: number
  user_id: number
  token_hash: string
  expires_at: string
  revoked_at: string | null
  created_at: string
}

export interface DbCourse {
  id: number
  course_code: string
  title: string
  description: string | null
  academic_term: string
  join_code: string
  instructor_id: number
  created_at: string
  updated_at: string
}

// Bridging table: COURSES (N) <-> (N) INSTRUCTORS
// Each row represents one Instructor's dedicated Section within a Course.
export interface DbCourseInstructor {
  id: number
  course_id: number
  instructor_id: number
  section_name: string
  join_code: string
  is_primary: boolean
  assigned_at: string
}

export interface DbCourseModule {
  id: number
  course_id: number
  section_id?: number | null
  title: string
  summary: string | null
  sequence_order: number
  is_published: boolean
}

export interface DbCourseAnnouncement {
  id: number
  course_id: number
  section_id?: number | null
  author_id: number
  title: string
  content: string
  is_pinned: boolean
  created_at: string
  updated_at: string
}

export interface DbCourseOutcome {
  id: number
  course_id: number
  co_code: string
  description: string
  target_pct: number
  weight_pct?: number | null
  po_mapping?: string | null
  domain_tag?: string | null
}

export interface DbEnrollment {
  id: number
  student_id: number
  course_id: number
  section_id?: number | null
  faculty_in_charge_id: number | null
  enrollment_status: EnrollmentStatus
  status_reason?: string | null
  final_grade?: number | null
  final_grade_status?: FinalGradeStatus | null
  grade_remarks?: string | null
  graded_by_id?: number | null
  graded_at?: string | null
  enrolled_at: string
}

export interface DbAssignment {
  id: number
  course_id: number
  section_id?: number | null
  co_id: number
  module_id: number | null
  title: string
  description: string | null
  category: AssignmentCategory
  domain_tag?: string | null
  max_score: number
  passing_score: number
  weight_percentage: number
  due_date: string
}

export interface DbAssignmentRubric {
  id: number
  assignment_id: number
  criterion_title: string
  criterion_desc: string | null
  max_points: number
  weight_pct: number
}

export interface DbSubmission {
  id: number
  assignment_id: number
  student_id: number
  graded_by_id: number | null
  submission_status: Exclude<SubmissionStatus, 'NOT_SUBMITTED'>
  content_url: string
  raw_score: number | null
  percentage_score: number | null
  performance_status: PerformanceStatus
  feedback: string | null
  rubric_scores?: RubricScoreInput[]
  submitted_at: string
  graded_at: string | null
}

export interface DbSubmissionAttachment {
  id: number
  submission_id: number
  file_name: string
  file_url: string
  file_type: string | null
  uploaded_at: string
}

export interface DbSubmissionHistory {
  id: number
  submission_id: number
  acted_by_id: number
  version_number: number
  status_snapshot: Exclude<SubmissionStatus, 'NOT_SUBMITTED'>
  content_url_snapshot: string | null
  score_snapshot: number | null
  remarks: string | null
  recorded_at: string
}

export interface DbMessage {
  id: number
  sender_id: number
  recipient_id: number
  course_id: number | null
  subject: string
  body: string
  is_read: boolean
  sent_at: string
}

export interface DbCourseIntervention {
  id: number
  enrollment_id: number
  co_id: number
  recorded_by_id: number
  original_score_pct: number
  intervention_score_pct: number
  passed: boolean
  remarks: string | null
  recorded_at: string
}

export interface DbNotification {
  id: number
  user_id: number
  type: string
  title: string
  subtitle: string | null
  link: string | null
  is_read: boolean
  created_at: string
}

export interface PersistedUploadEntry {
  fileName: string
  mimeType: string
  base64: string
}

export interface DatabaseState {
  schema_version: number
  users: DbUser[]
  profiles: DbProfile[]
  refresh_tokens: DbRefreshToken[]
  courses: DbCourse[]
  course_instructors: DbCourseInstructor[]
  course_modules: DbCourseModule[]
  course_announcements: DbCourseAnnouncement[]
  course_outcomes: DbCourseOutcome[]
  enrollments: DbEnrollment[]
  assignments: DbAssignment[]
  assignment_rubrics: DbAssignmentRubric[]
  submissions: DbSubmission[]
  submission_attachments: DbSubmissionAttachment[]
  submission_histories: DbSubmissionHistory[]
  messages: DbMessage[]
  course_interventions: DbCourseIntervention[]
  notifications: DbNotification[]
  uploaded_files?: Record<string, PersistedUploadEntry>
  seq: Record<string, number>
}

export const DB_SCHEMA_VERSION = 3

export function hashPassword(plain: string): string {
  return crypto.createHash('sha256').update(`academiasync_salt::${plain}`).digest('hex')
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

function createInitialDb(): DatabaseState {
  const defaultPwd = hashPassword('Password123!')
  const now = new Date()
  const daysFromNow = (d: number) => new Date(now.getTime() + d * 86400000).toISOString()
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000).toISOString()

  return {
    schema_version: DB_SCHEMA_VERSION,
    uploaded_files: {},
    users: [
      {
        id: 1,
        email: 'student@example.com',
        password_hash: defaultPwd,
        role: 'STUDENT',
        is_active: true,
        verification_status: 'VERIFIED',
        verified_at: daysAgo(59),
        created_at: daysAgo(60),
        updated_at: daysAgo(5),
      },
      {
        id: 2,
        email: 'instructor@example.com',
        password_hash: defaultPwd,
        role: 'INSTRUCTOR',
        is_active: true,
        verification_status: 'VERIFIED',
        verified_at: daysAgo(90),
        created_at: daysAgo(90),
        updated_at: daysAgo(10),
      },
      {
        id: 3,
        email: 'admin@example.com',
        password_hash: defaultPwd,
        role: 'ADMIN',
        is_active: true,
        verification_status: 'VERIFIED',
        verified_at: daysAgo(120),
        created_at: daysAgo(120),
        updated_at: daysAgo(2),
      },
      {
        id: 4,
        email: 'mark@example.com',
        password_hash: defaultPwd,
        role: 'STUDENT',
        is_active: true,
        verification_status: 'VERIFIED',
        verified_at: daysAgo(57),
        created_at: daysAgo(58),
        updated_at: daysAgo(3),
      },
      {
        id: 5,
        email: 'maria@example.com',
        password_hash: defaultPwd,
        role: 'INSTRUCTOR',
        is_active: true,
        verification_status: 'VERIFIED',
        verified_at: daysAgo(85),
        created_at: daysAgo(85),
        updated_at: daysAgo(7),
      },
      {
        id: 6,
        email: 'claire@example.com',
        password_hash: defaultPwd,
        role: 'STUDENT',
        is_active: true,
        verification_status: 'VERIFIED',
        verified_at: daysAgo(44),
        created_at: daysAgo(45),
        updated_at: daysAgo(1),
      },
      {
        id: 7,
        email: 'daniel@example.com',
        password_hash: defaultPwd,
        role: 'STUDENT',
        is_active: true,
        verification_status: 'VERIFIED',
        verified_at: daysAgo(39),
        created_at: daysAgo(40),
        updated_at: daysAgo(2),
      },
      {
        id: 8,
        email: 'sofia@example.com',
        password_hash: defaultPwd,
        role: 'STUDENT',
        is_active: true,
        verification_status: 'VERIFIED',
        verified_at: daysAgo(34),
        created_at: daysAgo(35),
        updated_at: daysAgo(4),
      },
      {
        id: 9,
        email: 'pending@example.com',
        password_hash: defaultPwd,
        role: 'STUDENT',
        is_active: true,
        verification_status: 'PENDING_VERIFICATION',
        verification_proof_url: '/api/v1/submissions/files/seed-student-cor.pdf',
        verification_proof_name: 'carlo-mendoza-cor-2026.pdf',
        verification_notes: null,
        verified_by_id: null,
        verified_at: null,
        created_at: daysAgo(1),
        updated_at: daysAgo(1),
      },
    ],
    profiles: [
      {
        id: 1,
        user_id: 1,
        first_name: 'Jane',
        last_name: 'Doe',
        institutional_id: '2024-01042',
        department: 'CCIS',
        program_or_title: 'BSIT',
        contact_number: '0917-555-0101',
      },
      {
        id: 2,
        user_id: 2,
        first_name: 'Ramon',
        last_name: 'Dela Cruz',
        institutional_id: 'FAC-2019-014',
        department: 'CCIS',
        program_or_title: 'Assistant Professor III',
        contact_number: '0917-555-0202',
        avatar_url: '/avatars/instructor-ramon.jpg',
      },
      {
        id: 3,
        user_id: 3,
        first_name: 'Ana',
        last_name: 'Reyes',
        institutional_id: 'ADM-2018-003',
        department: 'Academic Affairs',
        program_or_title: 'System Administrator',
        contact_number: '0917-555-0303',
      },
      {
        id: 4,
        user_id: 4,
        first_name: 'Mark',
        last_name: 'Santos',
        institutional_id: '2024-01088',
        department: 'CCIS',
        program_or_title: 'BSIT',
        contact_number: '0917-555-0404',
      },
      {
        id: 5,
        user_id: 5,
        first_name: 'Maria',
        last_name: 'Lopez',
        institutional_id: 'FAC-2020-021',
        department: 'CCIS',
        program_or_title: 'Instructor II',
        contact_number: '0917-555-0505',
        avatar_url: '/avatars/instructor-maria.jpg',
      },
      {
        id: 6,
        user_id: 6,
        first_name: 'Claire',
        last_name: 'Villanueva',
        institutional_id: '2024-01105',
        department: 'CCIS',
        program_or_title: 'BSIT',
        contact_number: '0917-555-0606',
      },
      {
        id: 7,
        user_id: 7,
        first_name: 'Daniel',
        last_name: 'Mendoza',
        institutional_id: '2024-01129',
        department: 'CCIS',
        program_or_title: 'BSIT',
        contact_number: '0917-555-0707',
      },
      {
        id: 8,
        user_id: 8,
        first_name: 'Sofia',
        last_name: 'Lim',
        institutional_id: '2024-01144',
        department: 'CCIS',
        program_or_title: 'BSCS',
        contact_number: '0917-555-0808',
      },
      {
        id: 9,
        user_id: 9,
        first_name: 'Carlo',
        last_name: 'Mendoza',
        institutional_id: '2026-01409',
        department: 'CCIS',
        program_or_title: 'BSIT',
        contact_number: '0917-555-0909',
      },
    ],
    refresh_tokens: [],
    courses: [
      {
        id: 1,
        course_code: 'ITE-18',
        title: 'Application Development and Emerging Technologies',
        description:
          'Design and build full-stack, component-based web applications with RESTful APIs, normalized databases, RBAC security, and Outcomes-Based Education (OBE) assessment workflows.',
        academic_term: 'AY 2025-2026 · 2nd Semester',
        join_code: 'ITE18A',
        instructor_id: 2,
        created_at: daysAgo(55),
        updated_at: daysAgo(2),
      },
      {
        id: 2,
        course_code: 'IT 108',
        title: 'Advanced Database Management Systems',
        description:
          'Practical study of advanced SQL queries, Database Design & Modeling (ER normalization 1NF–BCNF, schema design, views, indexing), Functions, Stored Procedures, Transaction Management & Authorization Control (triggers, RBAC, backup & recovery), distributed/cloud architectures, and NoSQL databases. (Lecture: 2 units · Lab: 1 unit · Pre-req: IS 113 · OBE Target: ≥80% of class attains ≥60% on all COs)',
        academic_term: 'AY 2025-2026 · 2nd Semester',
        join_code: 'IT108A',
        instructor_id: 5,
        created_at: daysAgo(50),
        updated_at: daysAgo(4),
      },
      {
        id: 3,
        course_code: 'IT-101',
        title: 'Introduction to Computing',
        description:
          'Foundations of computing systems, software engineering lifecycles, networking fundamentals, and ethical digital citizenship.',
        academic_term: 'AY 2025-2026 · 1st Semester',
        join_code: 'IT101A',
        instructor_id: 2,
        created_at: daysAgo(48),
        updated_at: daysAgo(6),
      },
      {
        id: 4,
        course_code: 'IT-220',
        title: 'Human-Computer Interaction',
        description:
          'User-centered design, WCAG 2.2 accessibility standards, design systems, prototyping, and usability testing.',
        academic_term: 'AY 2025-2026 · 2nd Semester',
        join_code: 'IT220A',
        instructor_id: 5,
        created_at: daysAgo(42),
        updated_at: daysAgo(5),
      },
    ],
    course_instructors: [
      { id: 1, course_id: 1, instructor_id: 2, section_name: 'Section A', join_code: 'ITE18A', is_primary: true, assigned_at: daysAgo(55) },
      { id: 2, course_id: 1, instructor_id: 5, section_name: 'Section B', join_code: 'ITE18B', is_primary: false, assigned_at: daysAgo(40) },
      { id: 3, course_id: 2, instructor_id: 5, section_name: 'Section A', join_code: 'IT210A', is_primary: true, assigned_at: daysAgo(50) },
      { id: 4, course_id: 3, instructor_id: 2, section_name: 'Section A', join_code: 'IT101A', is_primary: true, assigned_at: daysAgo(48) },
      { id: 5, course_id: 4, instructor_id: 5, section_name: 'Section A', join_code: 'IT220A', is_primary: true, assigned_at: daysAgo(42) },
    ],
    course_modules: [
      {
        id: 1,
        course_id: 1,
        section_id: 1,
        title: 'Module 1: System Architecture & 3NF Schema Design',
        summary: 'Entity-Relationship Diagrams, normalization rules, and RESTful API contract design.',
        sequence_order: 1,
        is_published: true,
      },
      {
        id: 2,
        course_id: 1,
        section_id: 1,
        title: 'Module 2: Authentication, JWT & Role-Based Access Control',
        summary: 'Stateless JWT access tokens, refresh token rotation, and multi-role guard enforcement.',
        sequence_order: 2,
        is_published: true,
      },
      {
        id: 3,
        course_id: 1,
        section_id: 1,
        title: 'Module 3: Component Systems, Pinia State & OBE Analytics',
        summary: 'Reusable Vue 3/Nuxt 3 components, Pinia store architecture, and CO attainment dashboards.',
        sequence_order: 3,
        is_published: true,
      },
      {
        id: 4,
        course_id: 2,
        section_id: 3,
        title: 'Module 1 (Weeks 2–7): SQL Joins, Subqueries & Normalization (CO1)',
        summary:
          'Basic SQL & Joins review, subqueries across clauses, and 1NF/2NF/3NF/BCNF normalization with real-world case studies.',
        sequence_order: 1,
        is_published: true,
      },
      {
        id: 5,
        course_id: 3,
        section_id: 4,
        title: 'Module 1: Computing Architecture & Ethics',
        summary: 'Overview of hardware/software layers and Philippine Data Privacy Act (RA 10173).',
        sequence_order: 1,
        is_published: true,
      },
      {
        id: 6,
        course_id: 2,
        section_id: 3,
        title: 'Module 2 (Weeks 8–12): Views, Indexing, Functions, Procedures & Triggers (CO2)',
        summary:
          'Controlled data access via database views, B-tree/hash indexing performance, custom SQL functions, stored procedures with error handling, and triggers.',
        sequence_order: 2,
        is_published: true,
      },
      {
        id: 7,
        course_id: 2,
        section_id: 3,
        title: 'Module 3 (Weeks 13–16): RBAC Security, Backup & Recovery, Architectures & NoSQL (CO3)',
        summary:
          'CIA triad, PostgreSQL roles & privileges, backup/recovery strategies, distributed & cloud DBMS architectures, and non-structured/graph databases.',
        sequence_order: 3,
        is_published: true,
      },
      {
        id: 8,
        course_id: 1,
        section_id: 2,
        title: 'Module 1 (Section B): Schema Normalization & API Contracts',
        summary: 'Dedicated Section B learning guide covering 3NF design, REST contracts, and CO1-CO3 OBE expectations.',
        sequence_order: 1,
        is_published: true,
      },
    ],
    course_announcements: [
      {
        id: 1,
        course_id: 1,
        section_id: 1,
        author_id: 2,
        title: 'Final Project Rubric & Course Outcome Alignment Published',
        content:
          'Please review the updated rubric criteria for all CO1, CO2, and CO3 coursework items. Remember that all scores recorded here track formative Course Outcome attainment (60% target threshold).',
        is_pinned: true,
        created_at: daysAgo(2),
        updated_at: daysAgo(2),
      },
      {
        id: 2,
        course_id: 1,
        section_id: 1,
        author_id: 2,
        title: 'Lab 3 Resubmission Window Open for Returned Work',
        content:
          'Students whose Lab 3 submission was marked RETURNED may submit an updated repository link and PDF attachment. Every revision is logged in your submission history.',
        is_pinned: false,
        created_at: daysAgo(5),
        updated_at: daysAgo(5),
      },
      {
        id: 3,
        course_id: 2,
        section_id: 3,
        author_id: 5,
        title: 'ERD Normalization Workshop Materials Ready',
        content:
          'Module 1 slides and the 14-table academic database reference case study are now live.',
        is_pinned: true,
        created_at: daysAgo(3),
        updated_at: daysAgo(3),
      },
      {
        id: 4,
        course_id: 1,
        section_id: 2,
        author_id: 5,
        title: 'Welcome to ITE-18 Section B (Maria Lopez)',
        content:
          'All Section B activities map directly to the shared ITE-18 Course Outcomes (CO1–CO3). Please submit Section B outputs only in this classroom.',
        is_pinned: true,
        created_at: daysAgo(4),
        updated_at: daysAgo(4),
      },
    ],
    course_outcomes: [
      {
        id: 1,
        course_id: 1,
        co_code: 'CO1',
        description: 'Design normalized relational schemas (3NF) and modular RESTful API specifications.',
        target_pct: 60.0,
        weight_pct: 31.25,
        po_mapping: 'PO-1: E, PO-2: E, PO-4: E, PO-6: D',
        domain_tag: 'C',
      },
      {
        id: 2,
        course_id: 1,
        co_code: 'CO2',
        description: 'Implement JWT authentication, refresh token rotation, RBAC guards, and DTO validation.',
        target_pct: 60.0,
        weight_pct: 43.75,
        po_mapping: 'PO-1: E, PO-2: E, PO-3: E, PO-4: E, PO-6: D',
        domain_tag: 'C/P',
      },
      {
        id: 3,
        course_id: 1,
        co_code: 'CO3',
        description: 'Build accessible, responsive component-based interfaces with reactive state management.',
        target_pct: 65.0,
        weight_pct: 25.0,
        po_mapping: 'PO-1: E, PO-2: E, PO-3: E, PO-4: E, PO-6: D',
        domain_tag: 'C/A/P',
      },
      {
        id: 4,
        course_id: 2,
        co_code: 'CO1',
        description:
          'Comprehend and Evaluate the role of database management systems in information technology applications within organizations/industry.',
        target_pct: 60.0,
        weight_pct: 31.25,
        po_mapping: 'PO-1: E, PO-2: E, PO-4: E, PO-6: D',
        domain_tag: 'C/P/A',
      },
      {
        id: 5,
        course_id: 2,
        co_code: 'CO2',
        description:
          'Demonstrate and Analyze an existing organization/industry process flow to design and implement a more structured database model that matches the standards based under realistic constraints and conditions.',
        target_pct: 60.0,
        weight_pct: 43.75,
        po_mapping: 'PO-1: E, PO-2: E, PO-3: E, PO-4: E, PO-6: D',
        domain_tag: 'C/P/A',
      },
      {
        id: 6,
        course_id: 3,
        co_code: 'CO1',
        description: 'Explain core computing components and apply ethical data privacy principles.',
        target_pct: 60.0,
        weight_pct: 100.0,
        po_mapping: 'PO-1: I, PO-4: E',
        domain_tag: 'C',
      },
      {
        id: 7,
        course_id: 4,
        co_code: 'CO1',
        description: 'Apply WCAG 2.2 accessibility and user-centered design principles to web interfaces.',
        target_pct: 65.0,
        weight_pct: 100.0,
        po_mapping: 'PO-2: E, PO-3: E, PO-6: D',
        domain_tag: 'C/P',
      },
      {
        id: 8,
        course_id: 2,
        co_code: 'CO3',
        description:
          'Construct complex queries including subqueries and join operations, implement triggers, set user authorization & privileges for database security.',
        target_pct: 60.0,
        weight_pct: 25.0,
        po_mapping: 'PO-1: E, PO-2: E, PO-3: E, PO-4: E, PO-6: D',
        domain_tag: 'C/P/A',
      },
    ],
    enrollments: [
      // Jane Doe (id 1): APPROVED in ITE-18 and IT-210; PENDING in IT-101; UNENROLLED in IT-220
      {
        id: 1,
        student_id: 1,
        course_id: 1,
        section_id: 1,
        faculty_in_charge_id: 2,
        enrollment_status: 'APPROVED',
        enrolled_at: daysAgo(45),
      },
      {
        id: 2,
        student_id: 1,
        course_id: 2,
        section_id: 3,
        faculty_in_charge_id: 5,
        enrollment_status: 'APPROVED',
        enrolled_at: daysAgo(44),
      },
      {
        id: 3,
        student_id: 1,
        course_id: 3,
        section_id: 4,
        faculty_in_charge_id: 2,
        enrollment_status: 'PENDING',
        enrolled_at: daysAgo(2),
      },
      // Mark Santos (id 4): APPROVED in ITE-18, REJECTED in IT-210
      {
        id: 4,
        student_id: 4,
        course_id: 1,
        section_id: 1,
        faculty_in_charge_id: 2,
        enrollment_status: 'APPROVED',
        enrolled_at: daysAgo(43),
      },
      {
        id: 5,
        student_id: 4,
        course_id: 2,
        section_id: 3,
        faculty_in_charge_id: 5,
        enrollment_status: 'REJECTED',
        enrolled_at: daysAgo(20),
      },
      // Claire Villanueva (id 6): PENDING in ITE-18
      {
        id: 6,
        student_id: 6,
        course_id: 1,
        section_id: 1,
        faculty_in_charge_id: 2,
        enrollment_status: 'PENDING',
        enrolled_at: daysAgo(1),
      },
      // Daniel Mendoza (id 7): DROPPED in ITE-18
      {
        id: 7,
        student_id: 7,
        course_id: 1,
        section_id: 1,
        faculty_in_charge_id: 2,
        enrollment_status: 'DROPPED',
        enrolled_at: daysAgo(30),
      },
      // Note: Sofia Lim (id 8) has NO enrollment row in ITE-18 -> shows as UNENROLLED with clear status!
    ],
    assignments: [
      {
        id: 501,
        course_id: 1,
        section_id: 1,
        co_id: 1,
        module_id: 1,
        title: 'Lab 1: 3NF Database ERD & REST API Contract',
        description:
          'Submit your normalized 14-table ERD diagram, data dictionary, and RESTful endpoint matrix following OpenAPI conventions.',
        category: 'LABORATORY',
        domain_tag: 'C/P',
        max_score: 100,
        passing_score: 60,
        weight_percentage: 50.0,
        due_date: daysAgo(12),
      },
      {
        id: 502,
        course_id: 1,
        section_id: 1,
        co_id: 2,
        module_id: 2,
        title: 'Lab 2: JWT Authentication & Three-Role RBAC Guards',
        description:
          'Implement login, refresh token rotation, logout revocation, and role guards for STUDENT, INSTRUCTOR, and ADMIN.',
        category: 'LABORATORY',
        domain_tag: 'C/P',
        max_score: 50,
        passing_score: 30,
        weight_percentage: 50.0,
        due_date: daysAgo(4),
      },
      {
        id: 503,
        course_id: 1,
        section_id: 1,
        co_id: 3,
        module_id: 3,
        title: 'Final Project: Interactive OBE Academic Portal',
        description:
          'Build a responsive Nuxt 3 + Pinia portal with CO-mapped rubric grading, submission history tracking, and WCAG 2.2 AA compliance.',
        category: 'PROJECT',
        domain_tag: 'C/A/P',
        max_score: 100,
        passing_score: 65,
        weight_percentage: 100.0,
        due_date: daysFromNow(7),
      },
      {
        id: 504,
        course_id: 2,
        section_id: 3,
        co_id: 4,
        module_id: 4,
        title: 'Activity Sheet #1: Basic SQL Joins & Aggregate Functions',
        description:
          'Write and execute PostgreSQL queries demonstrating INNER/LEFT JOINs, GROUP BY aggregates, subqueries, and normalization analysis (IT 108 CO1).',
        category: 'ACTIVITY',
        domain_tag: 'C',
        max_score: 50,
        passing_score: 30,
        weight_percentage: 38.4,
        due_date: daysAgo(6),
      },
      {
        id: 505,
        course_id: 3,
        section_id: 4,
        co_id: 6,
        module_id: 5,
        title: 'Quiz 1: Data Privacy Act (RA 10173) Compliance',
        description:
          'Answer the scenario-based questions on data minimization, consent, and access isolation in academic software.',
        category: 'QUIZ',
        domain_tag: 'C',
        max_score: 30,
        passing_score: 18,
        weight_percentage: 100.0,
        due_date: daysFromNow(10),
      },
      {
        id: 506,
        course_id: 2,
        section_id: 3,
        co_id: 4,
        module_id: 4,
        title: 'Midterm Written Exam (CO1 Component)',
        description:
          'Evaluate DBMS architecture, SQL query optimization, subqueries, and 1NF–BCNF normalization concepts.',
        category: 'EXAM',
        domain_tag: 'C',
        max_score: 100,
        passing_score: 60,
        weight_percentage: 36.0,
        due_date: daysAgo(2),
      },
      {
        id: 507,
        course_id: 2,
        section_id: 3,
        co_id: 4,
        module_id: 4,
        title: 'MCO1 Technical Paper & Presentation: Organization DB Model',
        description:
          'Analyze a real-world organization process flow and present a normalized 3NF/BCNF PostgreSQL schema.',
        category: 'PRESENTATION',
        domain_tag: 'C/A/P',
        max_score: 100,
        passing_score: 60,
        weight_percentage: 25.6,
        due_date: daysFromNow(4),
      },
      {
        id: 508,
        course_id: 2,
        section_id: 3,
        co_id: 5,
        module_id: 6,
        title: 'Activity Sheet #4: Database Views, Indexing & Functions',
        description:
          'Create controlled database views, evaluate B-tree index performance, and implement custom PL/pgSQL functions.',
        category: 'LABORATORY',
        domain_tag: 'C/P',
        max_score: 50,
        passing_score: 30,
        weight_percentage: 42.86,
        due_date: daysFromNow(6),
      },
      {
        id: 509,
        course_id: 2,
        section_id: 3,
        co_id: 5,
        module_id: 6,
        title: 'MCO2 Technical Paper: Stored Procedures & Triggers Implementation',
        description:
          'Deliver structured PostgreSQL stored procedures with error handling and automated audit triggers.',
        category: 'PROJECT',
        domain_tag: 'C/A/P',
        max_score: 100,
        passing_score: 60,
        weight_percentage: 57.14,
        due_date: daysFromNow(9),
      },
      {
        id: 510,
        course_id: 2,
        section_id: 3,
        co_id: 8,
        module_id: 7,
        title: 'MCO3 Technical Paper: RBAC Security, Backup/Recovery & NoSQL',
        description:
          'Configure PostgreSQL RBAC user privileges, execute pg_dump backup & recovery plans, and design a NoSQL/Graph architecture comparison.',
        category: 'PROJECT',
        domain_tag: 'C/A/P',
        max_score: 100,
        passing_score: 60,
        weight_percentage: 100.0,
        due_date: daysFromNow(14),
      },
      {
        id: 511,
        course_id: 1,
        section_id: 2,
        co_id: 1,
        module_id: 8,
        title: 'Section B Lab 1: Relational ER Diagram & REST Contract',
        description:
          'Design a normalized schema and OpenAPI specification tailored for ITE-18 Section B.',
        category: 'LABORATORY',
        domain_tag: 'C/P',
        max_score: 100,
        passing_score: 60,
        weight_percentage: 100.0,
        due_date: daysFromNow(6),
      },
      {
        id: 512,
        course_id: 1,
        section_id: 2,
        co_id: 2,
        module_id: 8,
        title: 'Section B Lab 2: RBAC & Token Security Workshop',
        description:
          'Implement role-based endpoint protection and audit logging for Section B.',
        category: 'LABORATORY',
        domain_tag: 'C/P',
        max_score: 50,
        passing_score: 30,
        weight_percentage: 100.0,
        due_date: daysFromNow(11),
      },
    ],
    assignment_rubrics: [
      // Rubrics for Assignment 501 (100 pts)
      {
        id: 1,
        assignment_id: 501,
        criterion_title: '3NF Normalization & Key Integrity',
        criterion_desc: 'All tables satisfy 1NF-3NF with proper PKs, FKs, and composite unique constraints.',
        max_points: 40,
        weight_pct: 40,
      },
      {
        id: 2,
        assignment_id: 501,
        criterion_title: 'RESTful Endpoint Design & HTTP Semantics',
        criterion_desc: 'Clear versioned routes (/api/v1), correct HTTP verbs, and standardized error shapes.',
        max_points: 35,
        weight_pct: 35,
      },
      {
        id: 3,
        assignment_id: 501,
        criterion_title: 'Documentation & Sample Payloads',
        criterion_desc: 'Complete data dictionary and realistic JSON request/response examples.',
        max_points: 25,
        weight_pct: 25,
      },
      // Rubrics for Assignment 502 (50 pts)
      {
        id: 4,
        assignment_id: 502,
        criterion_title: 'JWT & Refresh Token Security',
        criterion_desc: 'Proper token issuance, hashing, expiry handling, and revocation on logout.',
        max_points: 20,
        weight_pct: 40,
      },
      {
        id: 5,
        assignment_id: 502,
        criterion_title: 'RBAC Guards & Ownership Checks',
        criterion_desc: 'Strict 403 enforcement for unauthorized roles and cross-student access.',
        max_points: 20,
        weight_pct: 40,
      },
      {
        id: 6,
        assignment_id: 502,
        criterion_title: 'DTO Input Validation',
        criterion_desc: 'Rejects malformed emails, weak passwords, and out-of-range scores with 400.',
        max_points: 10,
        weight_pct: 20,
      },
      // Rubrics for Assignment 503 (100 pts)
      {
        id: 7,
        assignment_id: 503,
        criterion_title: 'CO & Rubric Grading Integration',
        criterion_desc: 'Interactive rubric scoring synced with CO attainment percentages and threshold indicators.',
        max_points: 35,
        weight_pct: 35,
      },
      {
        id: 8,
        assignment_id: 503,
        criterion_title: 'UI/UX Polish & Color Contrast (WCAG AA)',
        criterion_desc: 'Engaging visual hierarchy, responsive mobile-first design, and accessible contrast.',
        max_points: 35,
        weight_pct: 35,
      },
      {
        id: 9,
        assignment_id: 503,
        criterion_title: 'Pinia State & Fullstack API Wiring',
        criterion_desc: 'Zero runtime errors, reactive stores, and complete end-to-end persistence.',
        max_points: 30,
        weight_pct: 30,
      },
      // Rubrics for Assignment 504 (50 pts)
      {
        id: 10,
        assignment_id: 504,
        criterion_title: 'SQL Join & Aggregate Query Accuracy',
        criterion_desc: 'Correct syntax for multi-table JOINs, GROUP BY, and HAVING clauses.',
        max_points: 30,
        weight_pct: 60,
      },
      {
        id: 11,
        assignment_id: 504,
        criterion_title: 'Normalization & Anomaly Analysis',
        criterion_desc: 'Clear 1NF–BCNF decomposition explaining insert/update/delete anomalies.',
        max_points: 20,
        weight_pct: 40,
      },
      // Rubrics for Assignment 507 (100 pts)
      {
        id: 12,
        assignment_id: 507,
        criterion_title: 'Organizational Process Flow & Schema Design',
        criterion_desc: 'Normalized ERD matching real-world constraints and standards.',
        max_points: 60,
        weight_pct: 60,
      },
      {
        id: 13,
        assignment_id: 507,
        criterion_title: 'Technical Paper & Oral Presentation',
        criterion_desc: 'Clear technical defense, documentation, and live SQL demo.',
        max_points: 40,
        weight_pct: 40,
      },
      // Rubrics for Assignment 510 (100 pts)
      {
        id: 14,
        assignment_id: 510,
        criterion_title: 'RBAC Roles & Privilege Enforcement',
        criterion_desc: 'Proper GRANT/REVOKE role permissions and CIA triad controls.',
        max_points: 40,
        weight_pct: 40,
      },
      {
        id: 15,
        assignment_id: 510,
        criterion_title: 'Backup/Recovery & NoSQL Architecture',
        criterion_desc: 'Tested backup/restore script and justified NoSQL/Graph data model.',
        max_points: 60,
        weight_pct: 60,
      },
      {
        id: 16,
        assignment_id: 511,
        criterion_title: 'ER Schema & Normalization',
        criterion_desc: 'Complete 3NF schema with clear key integrity.',
        max_points: 60,
        weight_pct: 60,
      },
      {
        id: 17,
        assignment_id: 511,
        criterion_title: 'REST Endpoint Specification',
        criterion_desc: 'Consistent OpenAPI endpoints and DTO schemas.',
        max_points: 40,
        weight_pct: 40,
      },
      {
        id: 18,
        assignment_id: 512,
        criterion_title: 'Role Guard Coverage',
        criterion_desc: 'Strict RBAC and section ownership validation.',
        max_points: 30,
        weight_pct: 60,
      },
      {
        id: 19,
        assignment_id: 512,
        criterion_title: 'Token Handling & Documentation',
        criterion_desc: 'Secure refresh revocation and clear documentation.',
        max_points: 20,
        weight_pct: 40,
      },
    ],
    submissions: [
      // Jane Doe (id 1) - Assignment 501 (GRADED, 88/100)
      {
        id: 901,
        assignment_id: 501,
        student_id: 1,
        graded_by_id: 2,
        submission_status: 'GRADED',
        content_url: 'https://github.com/janedoe/ite18-lab1-erd-api',
        raw_score: 88,
        percentage_score: 88.0,
        performance_status: 'PASSED',
        feedback: 'Excellent 3NF decomposition and clean REST payload documentation. Minor improvement possible on error code examples.',
        rubric_scores: [
          { rubric_id: 1, points_awarded: 36, comment: 'All 14 tables properly normalized.' },
          { rubric_id: 2, points_awarded: 30, comment: 'Good HTTP verb usage.' },
          { rubric_id: 3, points_awarded: 22, comment: 'Clear payloads.' },
        ],
        submitted_at: daysAgo(13),
        graded_at: daysAgo(10),
      },
      // Jane Doe (id 1) - Assignment 502 (GRADED after RETURNED, 46/50)
      {
        id: 902,
        assignment_id: 502,
        student_id: 1,
        graded_by_id: 2,
        submission_status: 'GRADED',
        content_url: 'https://github.com/janedoe/ite18-lab2-auth-rbac/tree/v2',
        raw_score: 46,
        percentage_score: 92.0,
        performance_status: 'PASSED',
        feedback: 'All rubric criteria met after revision. Great DTO validation and token revocation!',
        rubric_scores: [
          { rubric_id: 4, points_awarded: 19, comment: 'Refresh token hashing implemented.' },
          { rubric_id: 5, points_awarded: 18, comment: 'Ownership checks solid.' },
          { rubric_id: 6, points_awarded: 9, comment: 'Comprehensive DTO validation.' },
        ],
        submitted_at: daysAgo(5),
        graded_at: daysAgo(3),
      },
      // Mark Santos (id 4) - Assignment 501 (GRADED, 54/100 -> NEEDS_IMPROVEMENT)
      {
        id: 903,
        assignment_id: 501,
        student_id: 4,
        graded_by_id: 2,
        submission_status: 'GRADED',
        content_url: 'https://github.com/marksantos/ite18-lab1-erd',
        raw_score: 54,
        percentage_score: 54.0,
        performance_status: 'NEEDS_IMPROVEMENT',
        feedback: 'Missing composite unique constraint on enrollments and incomplete API error schema.',
        rubric_scores: [
          { rubric_id: 1, points_awarded: 22, comment: 'Transitive dependency left in profiles.' },
          { rubric_id: 2, points_awarded: 20, comment: 'Basic routes present.' },
          { rubric_id: 3, points_awarded: 12, comment: 'Needs sample error responses.' },
        ],
        submitted_at: daysAgo(12),
        graded_at: daysAgo(9),
      },
      // Mark Santos (id 4) - Assignment 502 (SUBMITTED - awaiting instructor grading!)
      {
        id: 904,
        assignment_id: 502,
        student_id: 4,
        graded_by_id: null,
        submission_status: 'SUBMITTED',
        content_url: 'https://github.com/marksantos/ite18-lab2-rbac-guards',
        raw_score: null,
        percentage_score: null,
        performance_status: 'PENDING',
        feedback: null,
        submitted_at: daysAgo(5),
        graded_at: null,
      },
      // Jane Doe (id 1) - IT 108 Assignment 504 (GRADED, 44/50 = 88%)
      {
        id: 905,
        assignment_id: 504,
        student_id: 1,
        graded_by_id: 5,
        submission_status: 'GRADED',
        content_url: 'Uploaded SQL script for IT 108 Activity Sheet #1.',
        raw_score: 44,
        percentage_score: 88.0,
        performance_status: 'PASSED',
        feedback: 'Clean JOIN queries and accurate 3NF/BCNF normalization breakdown.',
        rubric_scores: [
          { rubric_id: 10, points_awarded: 27, comment: 'Accurate JOIN and GROUP BY syntax.' },
          { rubric_id: 11, points_awarded: 17, comment: 'Clear anomaly explanation.' },
        ],
        submitted_at: daysAgo(5),
        graded_at: daysAgo(3),
      },
      // Jane Doe (id 1) - IT 108 Assignment 506 (GRADED, 82/100 = 82%)
      {
        id: 906,
        assignment_id: 506,
        student_id: 1,
        graded_by_id: 5,
        submission_status: 'GRADED',
        content_url: 'Completed IT 108 Midterm Written Exam (CO1).',
        raw_score: 82,
        percentage_score: 82.0,
        performance_status: 'PASSED',
        feedback: 'Strong command of subqueries and normalization theory.',
        submitted_at: daysAgo(2),
        graded_at: daysAgo(1),
      },
      // Jane Doe (id 1) - IT 108 Assignment 507 (SUBMITTED - awaiting instructor grading & file view/download!)
      {
        id: 907,
        assignment_id: 507,
        student_id: 1,
        graded_by_id: null,
        submission_status: 'SUBMITTED',
        content_url: 'Uploaded MCO1 Technical Paper PDF for IT 108.',
        raw_score: null,
        percentage_score: null,
        performance_status: 'PENDING',
        feedback: null,
        submitted_at: daysAgo(1),
        graded_at: null,
      },
    ],
    submission_attachments: [
      {
        id: 1,
        submission_id: 901,
        file_name: 'academiasync-erd-14tables.pdf',
        file_url: '/api/v1/submissions/files/seed-erd-14tables.pdf',
        file_type: 'PDF',
        uploaded_at: daysAgo(13),
      },
      {
        id: 2,
        submission_id: 902,
        file_name: 'rbac-postman-collection-v2.json',
        file_url: '/api/v1/submissions/files/seed-rbac-postman.json',
        file_type: 'JSON',
        uploaded_at: daysAgo(4),
      },
      {
        id: 3,
        submission_id: 904,
        file_name: 'jwt-guard-demo-screenshots.pdf',
        file_url: '/api/v1/submissions/files/seed-jwt-guard-demo.pdf',
        file_type: 'PDF',
        uploaded_at: daysAgo(5),
      },
      {
        id: 4,
        submission_id: 905,
        file_name: 'it108-activity1-sql-joins.sql',
        file_url: '/api/v1/submissions/files/seed-it108-sql-joins.sql',
        file_type: 'SQL',
        uploaded_at: daysAgo(5),
      },
      {
        id: 5,
        submission_id: 907,
        file_name: 'it108-mco1-organization-db-model.pdf',
        file_url: '/api/v1/submissions/files/seed-it108-mco1-paper.pdf',
        file_type: 'PDF',
        uploaded_at: daysAgo(1),
      },
    ],
    submission_histories: [
      {
        id: 1,
        submission_id: 901,
        acted_by_id: 1,
        version_number: 1,
        status_snapshot: 'SUBMITTED',
        content_url_snapshot: 'https://github.com/janedoe/ite18-lab1-erd-api',
        score_snapshot: null,
        remarks: 'Initial Lab 1 submission with 14-table ERD PDF.',
        recorded_at: daysAgo(13),
      },
      {
        id: 2,
        submission_id: 901,
        acted_by_id: 2,
        version_number: 2,
        status_snapshot: 'GRADED',
        content_url_snapshot: 'https://github.com/janedoe/ite18-lab1-erd-api',
        score_snapshot: 88,
        remarks: 'Graded 88/100 (88%). Strong 3NF schema.',
        recorded_at: daysAgo(10),
      },
      {
        id: 3,
        submission_id: 902,
        acted_by_id: 1,
        version_number: 1,
        status_snapshot: 'SUBMITTED',
        content_url_snapshot: 'https://github.com/janedoe/ite18-lab2-auth-rbac/tree/v1',
        score_snapshot: null,
        remarks: 'Initial Lab 2 submission before deadline.',
        recorded_at: daysAgo(6),
      },
      {
        id: 4,
        submission_id: 902,
        acted_by_id: 2,
        version_number: 2,
        status_snapshot: 'RETURNED',
        content_url_snapshot: 'https://github.com/janedoe/ite18-lab2-auth-rbac/tree/v1',
        score_snapshot: null,
        remarks: 'Please add DTO validation for score bounds and attach Postman export, then resubmit.',
        recorded_at: daysAgo(5),
      },
      {
        id: 5,
        submission_id: 902,
        acted_by_id: 1,
        version_number: 3,
        status_snapshot: 'SUBMITTED',
        content_url_snapshot: 'https://github.com/janedoe/ite18-lab2-auth-rbac/tree/v2',
        score_snapshot: null,
        remarks: 'Resubmitted v2 with DTO validation and Postman collection attached.',
        recorded_at: daysAgo(4),
      },
      {
        id: 6,
        submission_id: 902,
        acted_by_id: 2,
        version_number: 4,
        status_snapshot: 'GRADED',
        content_url_snapshot: 'https://github.com/janedoe/ite18-lab2-auth-rbac/tree/v2',
        score_snapshot: 46,
        remarks: 'All rubric criteria met. Graded 46/50 (92%).',
        recorded_at: daysAgo(3),
      },
      {
        id: 7,
        submission_id: 903,
        acted_by_id: 4,
        version_number: 1,
        status_snapshot: 'SUBMITTED',
        content_url_snapshot: 'https://github.com/marksantos/ite18-lab1-erd',
        score_snapshot: null,
        remarks: 'Lab 1 submission.',
        recorded_at: daysAgo(12),
      },
      {
        id: 8,
        submission_id: 903,
        acted_by_id: 2,
        version_number: 2,
        status_snapshot: 'GRADED',
        content_url_snapshot: 'https://github.com/marksantos/ite18-lab1-erd',
        score_snapshot: 54,
        remarks: 'Graded 54/100 (54%) — Needs improvement on 3NF normalization.',
        recorded_at: daysAgo(9),
      },
      {
        id: 9,
        submission_id: 904,
        acted_by_id: 4,
        version_number: 1,
        status_snapshot: 'SUBMITTED',
        content_url_snapshot: 'https://github.com/marksantos/ite18-lab2-rbac-guards',
        score_snapshot: null,
        remarks: 'Submitted Lab 2 with JWT guard screenshots.',
        recorded_at: daysAgo(5),
      },
      {
        id: 10,
        submission_id: 905,
        acted_by_id: 1,
        version_number: 1,
        status_snapshot: 'SUBMITTED',
        content_url_snapshot: 'Uploaded SQL script for IT 108 Activity Sheet #1.',
        score_snapshot: null,
        remarks: 'Submitted Activity Sheet #1 SQL queries.',
        recorded_at: daysAgo(5),
      },
      {
        id: 11,
        submission_id: 905,
        acted_by_id: 5,
        version_number: 2,
        status_snapshot: 'GRADED',
        content_url_snapshot: 'Uploaded SQL script for IT 108 Activity Sheet #1.',
        score_snapshot: 44,
        remarks: 'Graded 44/50 (88%). Clean JOIN and normalization analysis.',
        recorded_at: daysAgo(3),
      },
      {
        id: 12,
        submission_id: 906,
        acted_by_id: 1,
        version_number: 1,
        status_snapshot: 'SUBMITTED',
        content_url_snapshot: 'Completed IT 108 Midterm Written Exam (CO1).',
        score_snapshot: null,
        remarks: 'Midterm written examination recorded.',
        recorded_at: daysAgo(2),
      },
      {
        id: 13,
        submission_id: 906,
        acted_by_id: 5,
        version_number: 2,
        status_snapshot: 'GRADED',
        content_url_snapshot: 'Completed IT 108 Midterm Written Exam (CO1).',
        score_snapshot: 82,
        remarks: 'Graded 82/100 (82%).',
        recorded_at: daysAgo(1),
      },
      {
        id: 14,
        submission_id: 907,
        acted_by_id: 1,
        version_number: 1,
        status_snapshot: 'SUBMITTED',
        content_url_snapshot: 'Uploaded MCO1 Technical Paper PDF for IT 108.',
        score_snapshot: null,
        remarks: 'Uploaded MCO1 technical paper PDF for evaluation.',
        recorded_at: daysAgo(1),
      },
    ],
    messages: [
      {
        id: 1,
        sender_id: 1,
        recipient_id: 2,
        course_id: 1,
        subject: 'Question on Final Project CO3 Rubric Weighting',
        body: 'Good day Sir Ramon! For the Final Project mapped to CO3, do we need to demonstrate all three rubric criteria live during the demo?',
        is_read: true,
        sent_at: daysAgo(2),
      },
      {
        id: 2,
        sender_id: 2,
        recipient_id: 1,
        course_id: 1,
        subject: 'Re: Question on Final Project CO3 Rubric Weighting',
        body: 'Hi Jane! Yes, please walk through the CO & Rubric grading flow, the updated color palette & accessibility contrast, and the unenrolled student status list.',
        is_read: false,
        sent_at: daysAgo(1),
      },
      {
        id: 3,
        sender_id: 6,
        recipient_id: 2,
        course_id: 1,
        subject: 'Enrollment Approval Request — ITE-18',
        body: 'Hello Prof. Dela Cruz, I submitted my enrollment request for ITE-18 yesterday. Kindly review when convenient. Thank you!',
        is_read: false,
        sent_at: daysAgo(1),
      },
      {
        id: 4,
        sender_id: 3,
        recipient_id: 2,
        course_id: null,
        subject: 'Semester CO Attainment Monitoring Reminder',
        body: 'Hi Ramon, please remind faculty-in-charge to review pending student enrollments and ensure all formative rubrics are mapped to Course Outcomes.',
        is_read: false,
        sent_at: daysAgo(1),
      },
    ],
    course_interventions: [],
    notifications: [
      {
        id: 1,
        user_id: 3,
        type: 'STUDENT_VERIFICATION',
        title: 'New student verification request: Carlo Mendoza',
        subtitle: 'Student ID 2026-01409 (pending@example.com) is awaiting identity verification.',
        link: '/admin/users?filter=PENDING_VERIFICATION',
        is_read: false,
        created_at: daysAgo(1),
      },
      {
        id: 2,
        user_id: 1,
        type: 'SUBMISSION_RETURNED',
        title: 'Returned for revision: Lab 3: Nuxt 3 Client & Pinia State',
        subtitle: 'Please attach screenshots of the Pinia course filter in action and resubmit.',
        link: '/assignments/503',
        is_read: false,
        created_at: daysAgo(1),
      },
    ],
    seq: {
      users: 9,
      profiles: 9,
      refresh_tokens: 1,
      courses: 4,
      course_instructors: 5,
      course_modules: 8,
      course_announcements: 4,
      course_outcomes: 8,
      enrollments: 7,
      assignments: 512,
      assignment_rubrics: 19,
      submissions: 907,
      submission_attachments: 5,
      submission_histories: 14,
      messages: 4,
      course_interventions: 0,
      notifications: 2,
    },
  }
}

// Singleton in-memory database across Nitro hot-reloads + Supabase/disk persistence
const globalForDb = globalThis as unknown as {
  __academiasyncDb?: DatabaseState
  __academiasyncHydratePromise?: Promise<DatabaseState> | null
}

function getSupabasePersistenceConfig() {
  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '')
  const key = String(process.env.SUPABASE_PUBLISHABLE_KEY || '').trim()
  const secret = String(process.env.ACADEMIA_STATE_SECRET || '').trim()
  if (url && key && secret) return { url, key, secret }
  return null
}

function resolveLocalDbPath(): string {
  if (process.env.ACADEMIA_LOCAL_DB_PATH) {
    return path.resolve(process.env.ACADEMIA_LOCAL_DB_PATH)
  }
  const preferredDir = path.resolve(process.cwd(), '.data')
  try {
    fs.mkdirSync(preferredDir, { recursive: true })
    return path.join(preferredDir, 'academiasync-db.json')
  } catch {
    const tmpDir = path.resolve(os.tmpdir(), 'academiasync-data')
    fs.mkdirSync(tmpDir, { recursive: true })
    return path.join(tmpDir, 'academiasync-db.json')
  }
}

export async function persistDb(): Promise<void> {
  const db = getDb()
  db.schema_version = DB_SCHEMA_VERSION
  const supa = getSupabasePersistenceConfig()
  if (supa) {
    const body = JSON.stringify({
      p_secret: supa.secret,
      p_schema_version: DB_SCHEMA_VERSION,
      p_state: db,
    })
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const resp = await fetch(`${supa.url}/rest/v1/rpc/academiasync_put_state`, {
          method: 'POST',
          headers: {
            apikey: supa.key,
            Authorization: `Bearer ${supa.key}`,
            'Content-Type': 'application/json',
          },
          body,
        })
        if (resp.ok) return
        const errText = await resp.text().catch(() => '')
        console.error(
          `[academiasync] Failed to persist state to Supabase (attempt ${attempt}, ${resp.status}): ${errText}`
        )
      } catch (err) {
        console.error(`[academiasync] Supabase persist network error (attempt ${attempt}):`, err)
      }
      if (attempt === 1) {
        await new Promise((r) => setTimeout(r, 250))
      }
    }
    return
  }

  try {
    const filePath = resolveLocalDbPath()
    const tmpPath = `${filePath}.${process.pid}.tmp`
    fs.writeFileSync(tmpPath, JSON.stringify(db), 'utf8')
    fs.renameSync(tmpPath, filePath)
  } catch (err) {
    console.error('[academiasync] Failed to persist local DB file:', err)
  }
}

export async function hydrateDb(): Promise<DatabaseState> {
  if (globalForDb.__academiasyncHydratePromise) {
    return globalForDb.__academiasyncHydratePromise
  }

  globalForDb.__academiasyncHydratePromise = (async () => {
    const supa = getSupabasePersistenceConfig()
    if (supa) {
      try {
        const resp = await fetch(`${supa.url}/rest/v1/rpc/academiasync_get_state`, {
          method: 'POST',
          headers: {
            apikey: supa.key,
            Authorization: `Bearer ${supa.key}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ p_secret: supa.secret }),
        })
        if (resp.ok) {
          const data: any = await resp.json().catch(() => null)
          const loadedState = data?.state
          if (
            loadedState &&
            typeof loadedState === 'object' &&
            Number(data?.schema_version ?? loadedState.schema_version ?? 0) === DB_SCHEMA_VERSION &&
            Array.isArray(loadedState.users) &&
            Array.isArray(loadedState.courses)
          ) {
            globalForDb.__academiasyncDb = loadedState as DatabaseState
            return globalForDb.__academiasyncDb
          }
          // Missing row or older schema_version: seed cleanly and persist to Supabase
          globalForDb.__academiasyncDb = createInitialDb()
          await persistDb()
          return globalForDb.__academiasyncDb
        }
        const errText = await resp.text().catch(() => '')
        console.error(`[academiasync] Failed to hydrate from Supabase (${resp.status}): ${errText}`)
      } catch (err) {
        console.error('[academiasync] Error hydrating from Supabase:', err)
      }
      if (!globalForDb.__academiasyncDb) {
        globalForDb.__academiasyncDb = createInitialDb()
      }
      return globalForDb.__academiasyncDb
    }

    // Local disk persistence fallback when Supabase env vars are not configured
    try {
      const filePath = resolveLocalDbPath()
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8')
        const parsed = JSON.parse(raw)
        if (
          parsed &&
          Number(parsed.schema_version ?? 0) === DB_SCHEMA_VERSION &&
          Array.isArray(parsed.users) &&
          Array.isArray(parsed.courses)
        ) {
          globalForDb.__academiasyncDb = parsed as DatabaseState
          return globalForDb.__academiasyncDb
        }
      }
    } catch (err) {
      console.error('[academiasync] Failed to read local DB file:', err)
    }

    if (!globalForDb.__academiasyncDb) {
      globalForDb.__academiasyncDb = createInitialDb()
      await persistDb()
    }
    return globalForDb.__academiasyncDb
  })().finally(() => {
    globalForDb.__academiasyncHydratePromise = null
  })

  return globalForDb.__academiasyncHydratePromise
}

export function getDb(): DatabaseState {
  if (!globalForDb.__academiasyncDb) {
    globalForDb.__academiasyncDb = createInitialDb()
  }
  return globalForDb.__academiasyncDb
}

export function nextId(table: keyof DatabaseState['seq']): number {
  const db = getDb()
  db.seq[table] = (db.seq[table] || 0) + 1
  return db.seq[table]
}

export function formatUser(userId: number) {
  const db = getDb()
  const u = db.users.find((x) => x.id === userId)
  if (!u) return null
  const p = db.profiles.find((x) => x.user_id === userId) || {
    id: 0,
    user_id: userId,
    first_name: 'User',
    last_name: '',
    institutional_id: null,
    department: null,
    program_or_title: null,
    contact_number: null,
  }
  return {
    id: u.id,
    email: u.email,
    role: u.role,
    is_active: u.is_active,
    verification_status: u.verification_status ?? 'VERIFIED',
    verification_proof_url: u.verification_proof_url ?? null,
    verification_proof_name: u.verification_proof_name ?? null,
    verification_notes: u.verification_notes ?? null,
    verified_at: u.verified_at ?? null,
    created_at: u.created_at,
    updated_at: u.updated_at,
    profile: p,
  }
}

export function generateJoinCode(): string {
  const db = getDb()
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  for (let attempt = 0; attempt < 15; attempt++) {
    const bytes = crypto.randomBytes(6)
    let code = ''
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length]
    }
    if (
      !db.courses.some((c) => c.join_code === code) &&
      !db.course_instructors.some((ci) => ci.join_code === code)
    ) {
      return code
    }
  }
  return `CRS${Date.now().toString(36).toUpperCase().slice(-5)}`
}

export function generateUniqueSectionJoinCode(): string {
  return generateJoinCode()
}

export function nextAvailableSectionName(existingNames: Iterable<string>): string {
  const used = new Set(Array.from(existingNames, (n) => n.trim().toLowerCase()))
  for (let i = 0; i < 26; i++) {
    const candidate = `Section ${String.fromCharCode(65 + i)}`
    if (!used.has(candidate.toLowerCase())) return candidate
  }
  let n = 27
  while (used.has(`section ${n}`)) n++
  return `Section ${n}`
}

export function getCourseSectionById(courseId: number, sectionId: number) {
  const db = getDb()
  return (
    db.course_instructors.find(
      (ci) => ci.id === sectionId && ci.course_id === courseId
    ) || null
  )
}

export function getInstructorSectionsForCourse(courseId: number, instructorId: number) {
  const db = getDb()
  return db.course_instructors
    .filter((ci) => ci.course_id === courseId && ci.instructor_id === instructorId)
    .sort((a, b) => (a.is_primary === b.is_primary ? a.id - b.id : a.is_primary ? -1 : 1))
}

export function getCourseSectionForInstructor(
  courseId: number,
  instructorId: number,
  requestedSectionId?: number | null
) {
  const db = getDb()
  if (requestedSectionId) {
    return (
      db.course_instructors.find(
        (ci) =>
          ci.id === requestedSectionId &&
          ci.course_id === courseId &&
          ci.instructor_id === instructorId
      ) || null
    )
  }
  return getInstructorSectionsForCourse(courseId, instructorId)[0] || null
}

export function enrollmentMatchesInstructorSection(
  enrollment: Pick<DbEnrollment, 'course_id' | 'section_id' | 'faculty_in_charge_id'>,
  instructorId: number,
  sectionId?: number | null
): boolean {
  const db = getDb()
  if (sectionId) {
    if (enrollment.section_id) return enrollment.section_id === sectionId
    const sec = db.course_instructors.find((ci) => ci.id === sectionId)
    return Boolean(sec && sec.instructor_id === instructorId && enrollment.faculty_in_charge_id === instructorId)
  }
  if (enrollment.section_id) {
    const sec = db.course_instructors.find((ci) => ci.id === enrollment.section_id)
    if (sec) return sec.instructor_id === instructorId
  }
  return enrollment.faculty_in_charge_id === instructorId
}

export function formatCourseSection(ci: DbCourseInstructor, viewerRole?: Role) {
  const db = getDb()
  const u = db.users.find((x) => x.id === ci.instructor_id)
  const p = db.profiles.find((x) => x.user_id === ci.instructor_id)
  const courseEnrollments = db.enrollments.filter((e) => e.course_id === ci.course_id)
  const matching = courseEnrollments.filter((e) =>
    enrollmentMatchesInstructorSection(e, ci.instructor_id, ci.id)
  )
  return {
    id: ci.id,
    course_id: ci.course_id,
    instructor_id: ci.instructor_id,
    section_name: ci.section_name || 'Section A',
    ...(viewerRole !== 'STUDENT' ? { join_code: ci.join_code } : {}),
    enrolled_count: matching.filter((e) => e.enrollment_status === 'APPROVED').length,
    pending_count: matching.filter((e) => e.enrollment_status === 'PENDING').length,
    name: getUserFullName(ci.instructor_id),
    email: u?.email || '',
    institutional_id: p?.institutional_id || null,
    title: p?.program_or_title || null,
    avatar_url: p?.avatar_url || null,
    is_primary: ci.is_primary,
    assigned_at: ci.assigned_at,
  }
}

export function createNotification(
  userId: number,
  payload: { type: string; title: string; subtitle?: string | null; link?: string | null }
) {
  const db = getDb()
  const item: DbNotification = {
    id: nextId('notifications'),
    user_id: userId,
    type: payload.type,
    title: payload.title,
    subtitle: payload.subtitle ?? null,
    link: payload.link ?? null,
    is_read: false,
    created_at: new Date().toISOString(),
  }
  db.notifications.unshift(item)
  return item
}

export function createNotificationsForMany(
  userIds: number[],
  payload: { type: string; title: string; subtitle?: string | null; link?: string | null }
) {
  const unique = [...new Set(userIds.filter((id) => id > 0))]
  for (const id of unique) {
    createNotification(id, payload)
  }
}

export function getUserFullName(userId: number): string {
  const db = getDb()
  const p = db.profiles.find((x) => x.user_id === userId)
  if (!p) return `User #${userId}`
  return `${p.first_name} ${p.last_name}`.trim()
}

export function getCourseInstructors(courseId: number, viewerRole?: Role) {
  const db = getDb()
  const rows = db.course_instructors
    .filter((ci) => ci.course_id === courseId)
    .sort((a, b) => (a.is_primary === b.is_primary ? a.id - b.id : a.is_primary ? -1 : 1))
  return rows.map((ci) => formatCourseSection(ci, viewerRole))
}

export function isCourseInstructor(courseId: number, userId: number): boolean {
  const db = getDb()
  return db.course_instructors.some((ci) => ci.course_id === courseId && ci.instructor_id === userId)
}
