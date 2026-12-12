// Shared Domain Types matching the 14-table AcademiaSync Backend Schema

export type Role = 'ADMIN' | 'INSTRUCTOR' | 'STUDENT'
export type VerificationStatus = 'VERIFIED' | 'PENDING_VERIFICATION' | 'REJECTED'
export type EnrollmentStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'DROPPED' | 'WITHDRAWN'
export type RosterStudentStatus = 'APPROVED' | 'PENDING' | 'REJECTED' | 'DROPPED' | 'WITHDRAWN' | 'UNENROLLED'
export type FinalGradeStatus = 'INC' | 'GRADED'
export type AssignmentCategory = 'QUIZ' | 'ACTIVITY' | 'LABORATORY' | 'PROJECT' | 'EXAM' | 'PRESENTATION'
export type SubmissionStatus = 'NOT_SUBMITTED' | 'SUBMITTED' | 'LATE' | 'RETURNED' | 'GRADED'
export type PerformanceStatus = 'PENDING' | 'PASSED' | 'NEEDS_IMPROVEMENT'

export interface AssignedCourseSummary {
  course_id: number
  course_code: string
  title: string
  section_id?: number
  section_name?: string
  join_code?: string | null
  is_primary: boolean
}

// 1. users
export interface User {
  id: number
  email: string
  role: Role
  is_active: boolean
  verification_status: VerificationStatus
  verification_proof_url?: string | null
  verification_proof_name?: string | null
  verification_notes?: string | null
  verified_at?: string | null
  created_at: string
  updated_at: string
  profile: Profile
  assigned_courses?: AssignedCourseSummary[]
}

// 2. profiles
export interface Profile {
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

// 3. refresh_tokens
export interface RefreshToken {
  id: number
  user_id: number
  token_hash: string
  expires_at: string
  revoked_at: string | null
  created_at: string
}

// Bridging entity: course_instructors (M:N COURSES <-> INSTRUCTORS)
// Each row represents one Instructor's dedicated Section within a Course.
export interface CourseInstructorItem {
  id: number
  course_id: number
  instructor_id: number
  section_name: string
  join_code?: string | null
  enrolled_count?: number
  pending_count?: number
  name: string
  email: string
  institutional_id: string | null
  title: string | null
  avatar_url: string | null
  is_primary: boolean
  assigned_at: string
}

// 4. courses
export interface Course {
  id: number
  course_code: string
  title: string
  description: string | null
  academic_term?: string | null
  join_code?: string | null
  instructor_id: number
  instructor_name?: string
  instructor_title?: string | null
  instructor_avatar?: string | null
  instructors?: CourseInstructorItem[]
  sections?: CourseInstructorItem[]
  my_section?: CourseInstructorItem | null
  created_at: string
  updated_at: string
  assignment_count?: number
  enrolled_count?: number
  pending_enrollment_count?: number
  co_count?: number
  co_attainment_pct?: number | null
  co_attained_count?: number
  enrollment_status?: RosterStudentStatus
  enrollment_id?: number | null
  section_id?: number | null
  section_name?: string | null
  status_reason?: string | null
  final_grade?: number | null
  final_grade_status?: FinalGradeStatus | null
  grade_remarks?: string | null
  graded_at?: string | null
}

// 5. course_modules
export interface CourseModule {
  id: number
  course_id: number
  section_id?: number | null
  title: string
  summary: string | null
  sequence_order: number
  is_published: boolean
}

// 6. course_announcements
export interface CourseAnnouncement {
  id: number
  course_id: number
  section_id?: number | null
  author_id: number
  author_name?: string
  author_role?: Role
  title: string
  content: string
  is_pinned: boolean
  created_at: string
  updated_at: string
}

// 7. course_outcomes
export interface CourseOutcome {
  id: number
  course_id: number
  co_code: string
  description: string
  target_pct: number
  weight_pct?: number | null
  po_mapping?: string | null
  domain_tag?: string | null
  assignment_count?: number
}

// 8. enrollments
export interface Enrollment {
  id: number
  student_id: number
  course_id: number
  section_id?: number | null
  section_name?: string | null
  faculty_in_charge_id: number | null
  enrollment_status: EnrollmentStatus
  status_reason?: string | null
  enrolled_at: string
  final_grade?: number | null
  final_grade_status?: FinalGradeStatus | null
  grade_remarks?: string | null
  graded_by_id?: number | null
  graded_at?: string | null
  student_name?: string
  student_email?: string
  student_institutional_id?: string | null
  student_program?: string | null
  course_code?: string
  course_title?: string
  faculty_name?: string | null
  graded_by_name?: string | null
}

// Enriched roster item including UNENROLLED students with explicit status
export interface CourseRosterStudent {
  student_id: number
  first_name: string
  last_name: string
  email: string
  institutional_id: string | null
  department: string | null
  program_or_title: string | null
  enrollment_id: number | null
  status: RosterStudentStatus
  status_label: string
  status_note: string
  status_reason?: string | null
  enrolled_at: string | null
  section_id?: number | null
  section_name?: string | null
  faculty_in_charge_id?: number | null
  faculty_in_charge_name: string | null
  in_other_section?: boolean
  final_grade?: number | null
  final_grade_status?: FinalGradeStatus | null
  grade_remarks?: string | null
  graded_at?: string | null
}

// 9. assignments
export interface Assignment {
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
  final_weight_pct?: number | null
  due_date: string
  course_code?: string
  course_title?: string
  co_code?: string
  co_description?: string
  co_target_pct?: number
  module_title?: string | null
  rubrics: AssignmentRubric[]
  my_submission?: Submission | null
  submission_count?: number
  ungraded_count?: number
}

// 10. assignment_rubrics
export interface AssignmentRubric {
  id: number
  assignment_id: number
  criterion_title: string
  criterion_desc: string | null
  max_points: number
  weight_pct: number
}

// Per-criterion rubric breakdown score stored during grading
export interface RubricScoreInput {
  rubric_id: number
  criterion_title?: string
  max_points?: number
  points_awarded: number
  comment?: string
}

// 11. submissions
export interface Submission {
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
  student_name?: string
  student_email?: string
  student_institutional_id?: string | null
  graded_by_name?: string | null
  assignment_title?: string
  assignment_max_score?: number
  assignment_passing_score?: number
  assignment_co_code?: string
  course_id?: number
  course_code?: string
  section_id?: number | null
  section_name?: string | null
  attachments: SubmissionAttachment[]
  histories?: SubmissionHistory[]
}

// 12. submission_attachments
export interface SubmissionAttachment {
  id: number
  submission_id: number
  file_name: string
  file_url: string
  file_type: string | null
  uploaded_at: string
}

// 13. submission_histories
export interface SubmissionHistory {
  id: number
  submission_id: number
  acted_by_id: number
  acted_by_name?: string
  acted_by_role?: Role
  version_number: number
  status_snapshot: Exclude<SubmissionStatus, 'NOT_SUBMITTED'>
  content_url_snapshot: string | null
  score_snapshot: number | null
  remarks: string | null
  recorded_at: string
}

// 14. messages
export interface Message {
  id: number
  sender_id: number
  recipient_id: number
  course_id: number | null
  subject: string
  body: string
  is_read: boolean
  sent_at: string
  sender_name?: string
  sender_role?: Role
  recipient_name?: string
  recipient_role?: Role
  course_code?: string | null
}

export interface CourseIntervention {
  id: number
  enrollment_id: number
  co_id: number
  recorded_by_id: number
  recorded_by_name?: string
  original_score_pct: number
  intervention_score_pct: number
  passed: boolean
  remarks: string | null
  recorded_at: string
}

// Course Outcome Attainment Summary
export interface COAttainmentItem {
  co_id: number
  co_code: string
  description: string
  co_weight_pct?: number
  po_mapping?: string | null
  domain_tag?: string
  points_earned: number
  points_possible: number
  co_score_pct: number | null
  target_pct: number
  attained: boolean
  effective_attained?: boolean
  intervention?: CourseIntervention | null
  graded_count: number
  total_assignments: number
  assignments: {
    id: number
    title: string
    category: AssignmentCategory
    weight_percentage: number
    final_weight_pct?: number
    domain_tag?: string | null
    raw_score: number | null
    max_score: number
    percentage_score: number | null
    submission_status: SubmissionStatus
    performance_status: PerformanceStatus
  }[]
}

export interface CsuGradingSummary {
  weighted_average_pct: number | null
  disposition: 'PASS' | 'INTERVENTION_KEEP_AVG' | 'INTERVENTION_MAX_3_0' | 'FAILED_5_0' | 'NO_DATA'
  disposition_label: string
  disposition_detail: string
  numerical_grade: string | null
  letter_grade: string | null
  descriptive_rating: string | null
  max_grade_after_intervention: string | null
  attained_ratio_pct: number
}

export interface StudentCOAttainment {
  course_id: number
  course_code: string
  course_title: string
  enrollment_id?: number | null
  section_id?: number | null
  section_name?: string | null
  instructor_name?: string | null
  student_id: number
  student_name: string
  overall_attainment_pct: number | null
  attained_count: number
  total_outcomes: number
  graded_tasks_count?: number
  total_tasks_count?: number
  final_grade?: number | null
  final_grade_status?: FinalGradeStatus | null
  grade_remarks?: string | null
  graded_at?: string | null
  csu_grading?: CsuGradingSummary
  outcomes: COAttainmentItem[]
}

export interface ClassCOAttainmentRow {
  enrollment_id: number
  student_id: number
  student_name: string
  institutional_id: string | null
  program_or_title: string | null
  section_id?: number | null
  section_name?: string | null
  instructor_name?: string | null
  outcomes: {
    co_id: number
    co_code: string
    co_score_pct: number | null
    target_pct: number
    attained: boolean
    effective_attained: boolean
    intervention: CourseIntervention | null
  }[]
  weighted_average_pct: number | null
  attained_count: number
  total_outcomes: number
  graded_tasks_count: number
  total_tasks_count: number
  csu_grading: CsuGradingSummary
  final_grade: number | null
  final_grade_status: FinalGradeStatus | null
  grade_remarks: string | null
}

export interface ClassCOAttainmentMatrix {
  course_id: number
  course_code: string
  course_title: string
  academic_term?: string | null
  outcomes: { id: number; co_code: string; target_pct: number; weight_pct: number }[]
  rows: ClassCOAttainmentRow[]
}

export interface AppNotification {
  id: number
  user_id: number
  type: string
  title: string
  subtitle: string | null
  link: string | null
  is_read: boolean
  created_at: string
}

export interface AuthResponse {
  access_token: string
  refresh_token: string
  user: User
}

export interface ApiErrorPayload {
  statusCode: number
  error: string
  message: string | string[]
  timestamp?: string
  path?: string
}
