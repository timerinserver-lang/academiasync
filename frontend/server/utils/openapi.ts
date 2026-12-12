export interface OpenApiSpec {
  openapi: string
  info: Record<string, any>
  servers: Array<{ url: string; description: string }>
  tags: Array<{ name: string; description: string }>
  components: {
    securitySchemes: Record<string, any>
    schemas: Record<string, any>
  }
  paths: Record<string, Record<string, any>>
}

const err = (description: string) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ErrorResponse' },
    },
  },
})

const jsonRef = (schemaName: string) => ({
  required: true,
  content: {
    'application/json': {
      schema: { $ref: `#/components/schemas/${schemaName}` },
    },
  },
})

const idParam = (name: string, description: string, example = 1) => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'integer', example },
})

const stdAuthResponses = {
  401: err('Missing or invalid Bearer JWT token'),
  403: err('Insufficient role permissions or cross-section isolation violation'),
  404: err('Requested resource not found'),
}

export function buildOpenApiSpec(origin?: string): OpenApiSpec {
  const servers: Array<{ url: string; description: string }> = []
  const normalizedOrigin = origin ? origin.replace(/\/+$/, '') : ''

  if (normalizedOrigin) {
    servers.push({
      url: `${normalizedOrigin}/api/v1`,
      description: 'Current Server (Active Origin)',
    })
  }

  const defaults = [
    {
      url: 'https://academiasync-nine.vercel.app/api/v1',
      description: 'Production (Vercel + Supabase PostgreSQL)',
    },
    {
      url: 'http://localhost:3000/api/v1',
      description: 'Local NestJS API + PostgreSQL',
    },
  ]

  for (const s of defaults) {
    if (!servers.some((existing) => existing.url === s.url)) {
      servers.push(s)
    }
  }

  return {
    openapi: '3.0.3',
    info: {
      title: 'AcademiaSync REST API',
      version: '1.0.0',
      description: [
        'Complete interactive REST API specification for **AcademiaSync** — Outcomes-Based Education (OBE) Academic Management Platform (ITE 18).',
        '',
        '### Manual Testing Quick Start',
        '1. Run **`POST /auth/login`** with any demo account (password: `Password123!`).',
        '2. Copy the returned `access_token`, click **Authorize** (`bearerAuth`), and paste the token.',
        '3. Click **Try it out** on any endpoint to test RBAC, section isolation (`?section_id=`), rubric grading, and OBE attainment.',
        '',
        '### Demo Accounts (Password: `Password123!`)',
        '- **Admin**: `admin@example.com` (Ana Reyes)',
        '- **Instructor (Section A)**: `instructor@example.com` (Ramon Dela Cruz)',
        '- **Instructor (Section B)**: `maria@example.com` (Maria Lopez)',
        '- **Student (Verified)**: `student@example.com` (Jane Doe), `mark@example.com` (Mark Santos)',
        '- **Student (Pending Verification)**: `pending@example.com` (Carlo Mendoza)',
      ].join('\n'),
      contact: {
        name: 'AcademiaSync Team — Caraga State University (CCIS)',
        url: 'https://github.com/timerinserver-lang/academiasync',
      },
    },
    servers,
    tags: [
      { name: 'Auth', description: 'Registration policy, student verification proof upload, JWT login, refresh, and current session' },
      { name: 'Users & Profiles', description: 'Admin user management, student identity verification queue, and user profiles' },
      { name: 'Courses & Sections', description: 'Course catalog, 1-Section-to-1-Course Google Classroom isolation, and instructor-section assignments' },
      { name: 'Modules & Announcements', description: 'Section-scoped learning modules and announcements' },
      { name: 'Course Outcomes & OBE', description: 'Course Outcome (CO) definitions, CO attainment matrix, and CO interventions' },
      { name: 'Enrollments', description: 'Course enrollment requests, section join codes, approvals, section reassignment, and final grades' },
      { name: 'Assignments', description: 'Section-scoped assignments, rubrics, and upcoming deadlines' },
      { name: 'Submissions & Grading', description: 'Student file/URL coursework submissions, resubmissions, rubric grading, and version histories' },
      { name: 'Messages & Notifications', description: 'Role-gated messaging inbox and real-time in-app notifications' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Paste the JWT access_token returned by POST /auth/login (without the "Bearer " prefix).',
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            statusCode: { type: 'integer', example: 400 },
            error: { type: 'string', example: 'Bad Request' },
            message: {
              oneOf: [
                { type: 'string', example: 'Validation error message' },
                { type: 'array', items: { type: 'string' } },
              ],
            },
            timestamp: { type: 'string', format: 'date-time' },
          },
        },
        LoginDto: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email', example: 'instructor@example.com' },
            password: { type: 'string', example: 'Password123!' },
          },
        },
        RegisterDto: {
          type: 'object',
          required: ['first_name', 'last_name', 'email', 'password', 'institutional_id'],
          properties: {
            first_name: { type: 'string', example: 'Juan' },
            last_name: { type: 'string', example: 'Dela Cruz' },
            email: { type: 'string', format: 'email', example: 'juan.delacruz@carsu.edu.ph' },
            password: { type: 'string', example: 'Password123!' },
            institutional_id: { type: 'string', example: '2026-01999' },
            department: { type: 'string', example: 'CCIS' },
            program_or_title: { type: 'string', nullable: true, example: 'BSIT' },
            contact_number: { type: 'string', nullable: true, example: '+63 912 345 6789' },
            verification_proof_url: { type: 'string', nullable: true, example: '/api/v1/submissions/files/cor-sample.pdf' },
            verification_proof_name: { type: 'string', nullable: true, example: 'cor-sample.pdf' },
          },
        },
        RefreshDto: {
          type: 'object',
          required: ['refresh_token'],
          properties: {
            refresh_token: { type: 'string', example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' },
          },
        },
        VerificationProofPatchDto: {
          type: 'object',
          properties: {
            institutional_id: { type: 'string', example: '2026-01999' },
            verification_proof_url: { type: 'string', example: '/api/v1/submissions/files/id-front.png' },
            verification_proof_name: { type: 'string', example: 'id-front.png' },
          },
        },
        CreateUserDto: {
          type: 'object',
          required: ['first_name', 'last_name', 'email', 'role'],
          properties: {
            first_name: { type: 'string', example: 'Elena' },
            last_name: { type: 'string', example: 'Ramos' },
            email: { type: 'string', format: 'email', example: 'elena.ramos@carsu.edu.ph' },
            password: { type: 'string', example: 'Password123!' },
            role: { type: 'string', enum: ['ADMIN', 'INSTRUCTOR', 'STUDENT'], example: 'INSTRUCTOR' },
            institutional_id: { type: 'string', nullable: true, example: 'FAC-2026-09' },
            department: { type: 'string', example: 'CCIS' },
            program_or_title: { type: 'string', nullable: true, example: 'Instructor I' },
            contact_number: { type: 'string', nullable: true, example: '+63 917 000 1122' },
            course_ids: { type: 'array', items: { type: 'integer' }, example: [1] },
            primary_course_ids: { type: 'array', items: { type: 'integer' }, example: [] },
          },
        },
        UpdateUserDto: {
          type: 'object',
          properties: {
            is_active: { type: 'boolean', example: true },
            role: { type: 'string', enum: ['ADMIN', 'INSTRUCTOR', 'STUDENT'], example: 'INSTRUCTOR' },
            first_name: { type: 'string', example: 'Elena' },
            last_name: { type: 'string', example: 'Ramos' },
            department: { type: 'string', example: 'CCIS' },
            program_or_title: { type: 'string', example: 'Assistant Professor I' },
          },
        },
        VerifyUserDto: {
          type: 'object',
          required: ['status'],
          properties: {
            status: { type: 'string', enum: ['VERIFIED', 'REJECTED'], example: 'VERIFIED' },
            notes: { type: 'string', nullable: true, example: 'COR and CSU ID verified cleanly.' },
          },
        },
        AssignInstructorCoursesDto: {
          type: 'object',
          required: ['course_ids'],
          properties: {
            course_ids: { type: 'array', items: { type: 'integer' }, example: [1, 2] },
            primary_course_ids: { type: 'array', items: { type: 'integer' }, example: [1] },
          },
        },
        UpdateProfileDto: {
          type: 'object',
          properties: {
            first_name: { type: 'string', example: 'Jane' },
            last_name: { type: 'string', example: 'Doe' },
            department: { type: 'string', example: 'CCIS' },
            program_or_title: { type: 'string', example: 'BSIT' },
            contact_number: { type: 'string', example: '+63 917 123 4567' },
          },
        },
        CreateCourseDto: {
          type: 'object',
          required: ['course_code', 'title'],
          properties: {
            course_code: { type: 'string', example: 'IT-110' },
            title: { type: 'string', example: 'Information Assurance and Security' },
            description: { type: 'string', nullable: true, example: 'Fundamentals of cybersecurity, RBAC, and risk management.' },
            academic_term: { type: 'string', example: 'AY 2025-2026 · 2nd Semester' },
            instructor_id: { type: 'integer', example: 2 },
            instructor_ids: { type: 'array', items: { type: 'integer' }, example: [2, 6] },
            section_name: { type: 'string', example: 'Section A' },
            outcomes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  co_code: { type: 'string', example: 'CO1' },
                  description: { type: 'string', example: 'Evaluate web security threats and RBAC controls.' },
                  target_pct: { type: 'number', example: 60 },
                },
              },
            },
          },
        },
        UpdateCourseDto: {
          type: 'object',
          properties: {
            title: { type: 'string', example: 'Application Development and Emerging Technologies' },
            description: { type: 'string', example: 'Updated course syllabus summary.' },
            academic_term: { type: 'string', example: 'AY 2025-2026 · 2nd Semester' },
            regenerate_join_code: { type: 'boolean', example: false },
            section_id: { type: 'integer', example: 1 },
          },
        },
        AddSectionInstructorDto: {
          type: 'object',
          required: ['instructor_id'],
          properties: {
            instructor_id: { type: 'integer', example: 6 },
            section_name: { type: 'string', example: 'Section C' },
            is_primary: { type: 'boolean', example: false },
          },
        },
        SyncCourseSectionsDto: {
          type: 'object',
          required: ['sections'],
          properties: {
            sections: {
              type: 'array',
              items: {
                type: 'object',
                required: ['instructor_id'],
                properties: {
                  id: { type: 'integer', nullable: true, example: 1 },
                  section_name: { type: 'string', example: 'Section A' },
                  instructor_id: { type: 'integer', example: 2 },
                  is_primary: { type: 'boolean', example: true },
                },
              },
            },
          },
        },
        ModuleDto: {
          type: 'object',
          required: ['title'],
          properties: {
            section_id: { type: 'integer', example: 1 },
            title: { type: 'string', example: 'Module 4: RESTful API & Swagger Documentation' },
            summary: { type: 'string', nullable: true, example: 'OpenAPI 3.0 contracts and Postman verification.' },
            sequence_order: { type: 'integer', example: 4 },
            is_published: { type: 'boolean', example: true },
          },
        },
        AnnouncementDto: {
          type: 'object',
          required: ['title', 'content'],
          properties: {
            section_id: { type: 'integer', example: 1 },
            title: { type: 'string', example: 'Swagger Manual Testing Guidelines' },
            content: { type: 'string', example: 'Please test your endpoints using Swagger UI before the midterm demo.' },
            is_pinned: { type: 'boolean', example: true },
          },
        },
        CourseOutcomeDto: {
          type: 'object',
          required: ['co_code', 'description'],
          properties: {
            co_code: { type: 'string', example: 'CO4' },
            description: { type: 'string', example: 'Document and validate REST APIs using OpenAPI 3.0.' },
            target_pct: { type: 'number', example: 60 },
            weight_pct: { type: 'number', nullable: true, example: 25 },
            po_mapping: { type: 'string', nullable: true, example: 'PO-c, PO-e' },
            domain_tag: { type: 'string', nullable: true, example: 'C/P' },
          },
        },
        InterventionDto: {
          type: 'object',
          required: ['enrollment_id', 'co_id', 'intervention_score_pct', 'passed'],
          properties: {
            enrollment_id: { type: 'integer', example: 1 },
            co_id: { type: 'integer', example: 1 },
            intervention_score_pct: { type: 'number', example: 78.5 },
            passed: { type: 'boolean', example: true },
            remarks: { type: 'string', nullable: true, example: 'Completed remedial lab assessment.' },
          },
        },
        CreateEnrollmentDto: {
          type: 'object',
          required: ['course_id'],
          properties: {
            course_id: { type: 'integer', example: 1 },
            section_id: { type: 'integer', nullable: true, example: 1 },
            student_id: { type: 'integer', nullable: true, description: 'Required only when Admin or Instructor creates enrollment', example: 3 },
          },
        },
        JoinCodeDto: {
          type: 'object',
          required: ['join_code'],
          properties: {
            join_code: { type: 'string', example: 'ITE18A' },
          },
        },
        ApproveEnrollmentDto: {
          type: 'object',
          required: ['enrollment_status'],
          properties: {
            enrollment_status: { type: 'string', enum: ['APPROVED', 'REJECTED', 'DROPPED', 'WITHDRAWN', 'PENDING'], example: 'APPROVED' },
            status_reason: { type: 'string', nullable: true, example: 'Approved for Section A roster.' },
          },
        },
        ReassignSectionDto: {
          type: 'object',
          required: ['section_id'],
          properties: {
            section_id: { type: 'integer', example: 2 },
          },
        },
        WithdrawEnrollmentDto: {
          type: 'object',
          properties: {
            status_reason: { type: 'string', example: 'Schedule adjustment.' },
          },
        },
        FinalGradeDto: {
          type: 'object',
          required: ['status'],
          properties: {
            status: { type: 'string', enum: ['GRADED', 'INC'], example: 'GRADED' },
            final_grade: { type: 'number', nullable: true, minimum: 1.0, maximum: 5.0, example: 1.5 },
            grade_remarks: { type: 'string', nullable: true, example: 'All Course Outcomes attained.' },
          },
        },
        CreateAssignmentDto: {
          type: 'object',
          required: ['title', 'co_id', 'max_score', 'due_date'],
          properties: {
            section_id: { type: 'integer', nullable: true, example: 1 },
            title: { type: 'string', example: 'Lab 4: OpenAPI 3.0 & Postman Verification' },
            description: { type: 'string', nullable: true, example: 'Export OpenAPI spec and verify RBAC endpoints.' },
            co_id: { type: 'integer', example: 1 },
            module_id: { type: 'integer', nullable: true, example: 1 },
            category: { type: 'string', enum: ['QUIZ', 'ACTIVITY', 'LABORATORY', 'PROJECT', 'EXAM', 'PRESENTATION'], example: 'LABORATORY' },
            domain_tag: { type: 'string', example: 'C/P' },
            max_score: { type: 'integer', example: 50 },
            passing_score: { type: 'integer', example: 30 },
            weight_percentage: { type: 'number', example: 25 },
            due_date: { type: 'string', format: 'date-time', example: '2026-12-20T15:00:00.000Z' },
            rubrics: {
              type: 'array',
              items: {
                type: 'object',
                required: ['criterion_title', 'max_points'],
                properties: {
                  criterion_title: { type: 'string', example: 'API Contract Completeness' },
                  criterion_desc: { type: 'string', example: 'All endpoints documented with examples.' },
                  max_points: { type: 'integer', example: 30 },
                },
              },
            },
          },
        },
        SubmissionDto: {
          type: 'object',
          properties: {
            content_url: { type: 'string', example: 'https://github.com/student/academiasync-lab4' },
            remarks: { type: 'string', example: 'Submitted initial OpenAPI spec.' },
            attachments: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  file_name: { type: 'string', example: 'lab4-report.pdf' },
                  file_url: { type: 'string', example: '/api/v1/submissions/files/lab4-report.pdf' },
                  file_type: { type: 'string', example: 'PDF' },
                },
              },
            },
          },
        },
        GradeSubmissionDto: {
          type: 'object',
          properties: {
            submission_status: { type: 'string', enum: ['GRADED', 'RETURNED'], example: 'GRADED' },
            raw_score: { type: 'integer', nullable: true, example: 46 },
            feedback: { type: 'string', nullable: true, example: 'Strong REST contract coverage and clean JWT testing.' },
            rubric_scores: {
              type: 'array',
              items: {
                type: 'object',
                required: ['rubric_id', 'points_awarded'],
                properties: {
                  rubric_id: { type: 'integer', example: 1 },
                  points_awarded: { type: 'number', example: 28 },
                  comment: { type: 'string', nullable: true, example: 'Well documented.' },
                },
              },
            },
          },
        },
        MessageDto: {
          type: 'object',
          required: ['recipient_id', 'subject', 'body'],
          properties: {
            recipient_id: { type: 'integer', example: 2 },
            course_id: { type: 'integer', nullable: true, example: 1 },
            subject: { type: 'string', example: 'Question about ITE-18 Swagger Demo' },
            body: { type: 'string', example: 'Hello Sir, may I confirm our Swagger testing rubric?' },
          },
        },
      },
    },
    paths: {
      '/auth/registration-policy': {
        get: {
          tags: ['Auth'],
          summary: 'Get student self-registration policy',
          description: 'Public endpoint returning allowed student email domains (if configured) and Student ID requirement.',
          security: [],
          responses: { 200: { description: 'Active registration policy' } },
        },
      },
      '/auth/verification-proof': {
        post: {
          tags: ['Auth'],
          summary: 'Upload Student ID / COR verification proof (pre-registration)',
          description: 'Public multipart upload (max 10 MB; PDF, PNG, JPG, JPEG, WEBP) returning file metadata for `/auth/register`.',
          security: [],
          requestBody: {
            required: true,
            content: {
              'multipart/form-data': {
                schema: {
                  type: 'object',
                  required: ['file'],
                  properties: { file: { type: 'string', format: 'binary' } },
                },
              },
            },
          },
          responses: { 200: { description: 'Uploaded file metadata' }, 400: err('Invalid file type or size') },
        },
        patch: {
          tags: ['Auth'],
          summary: 'Resubmit student verification proof',
          description: 'Allows an unverified or rejected STUDENT account to update their Student ID or proof document.',
          security: [{ bearerAuth: [] }],
          requestBody: jsonRef('VerificationProofPatchDto'),
          responses: { 200: { description: 'Updated student verification record' }, ...stdAuthResponses },
        },
      },
      '/auth/register': {
        post: {
          tags: ['Auth'],
          summary: 'Register a new student account',
          description: 'Public self-registration (STUDENT role only). Creates an account in `PENDING_VERIFICATION` status until Admin verification.',
          security: [],
          requestBody: jsonRef('RegisterDto'),
          responses: {
            200: { description: 'Student registered with JWT tokens and PENDING_VERIFICATION profile' },
            400: err('Validation error'),
            409: err('Email or Student ID already exists'),
          },
        },
      },
      '/auth/login': {
        post: {
          tags: ['Auth'],
          summary: 'Authenticate and obtain JWT access & refresh tokens',
          description: 'Authenticates an active user across ADMIN, INSTRUCTOR, or STUDENT roles and returns `access_token`, `refresh_token`, and `user`.',
          security: [],
          requestBody: jsonRef('LoginDto'),
          responses: {
            200: { description: 'Authenticated user payload with JWT access_token and refresh_token' },
            400: err('Missing email or password'),
            401: err('Invalid credentials'),
          },
        },
      },
      '/auth/refresh': {
        post: {
          tags: ['Auth'],
          summary: 'Refresh JWT access token',
          description: 'Exchanges a valid refresh_token for a new access_token and rotated refresh_token.',
          security: [],
          requestBody: jsonRef('RefreshDto'),
          responses: { 200: { description: 'Rotated token pair' }, 401: err('Invalid or expired refresh token') },
        },
      },
      '/auth/logout': {
        post: {
          tags: ['Auth'],
          summary: 'Sign out current session',
          description: 'Revokes the current user refresh token.',
          security: [{ bearerAuth: [] }],
          responses: { 200: { description: 'Signed out' }, 401: err('Unauthorized') },
        },
      },
      '/auth/me': {
        get: {
          tags: ['Auth'],
          summary: 'Get authenticated user profile',
          description: 'Returns the currently authenticated user profile (including unverified students).',
          security: [{ bearerAuth: [] }],
          responses: { 200: { description: 'Authenticated user object' }, 401: err('Unauthorized') },
        },
      },

      '/users': {
        get: {
          tags: ['Users & Profiles'],
          summary: 'List users (Admin or directory)',
          description: 'Supports optional filters `role`, `verification_status`, and `search`. Admins see full verification details and instructor course links.',
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: 'role', in: 'query', schema: { type: 'string', enum: ['ADMIN', 'INSTRUCTOR', 'STUDENT'] } },
            { name: 'verification_status', in: 'query', schema: { type: 'string', enum: ['VERIFIED', 'PENDING_VERIFICATION', 'REJECTED'] } },
            { name: 'search', in: 'query', schema: { type: 'string' } },
          ],
          responses: { 200: { description: 'Array of users' }, ...stdAuthResponses },
        },
        post: {
          tags: ['Users & Profiles'],
          summary: 'Provision user account (Admin only)',
          description: 'Creates a VERIFIED Admin, Instructor, or Student account. Optionally assigns courses/sections when role is INSTRUCTOR.',
          security: [{ bearerAuth: [] }],
          requestBody: jsonRef('CreateUserDto'),
          responses: { 200: { description: 'Created user record' }, 400: err('Validation error'), 409: err('Duplicate email/ID'), ...stdAuthResponses },
        },
      },
      '/users/{userId}': {
        patch: {
          tags: ['Users & Profiles'],
          summary: 'Update user status, role, or profile (Admin only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('userId', 'Target user ID', 3)],
          requestBody: jsonRef('UpdateUserDto'),
          responses: { 200: { description: 'Updated user record' }, ...stdAuthResponses },
        },
      },
      '/users/{userId}/verify': {
        patch: {
          tags: ['Users & Profiles'],
          summary: 'Approve or reject student verification (Admin only)',
          description: 'Moves a `PENDING_VERIFICATION` student account to `VERIFIED` or `REJECTED` and triggers a student notification.',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('userId', 'Student user ID', 7)],
          requestBody: jsonRef('VerifyUserDto'),
          responses: { 200: { description: 'Verified/rejected student user' }, ...stdAuthResponses },
        },
      },
      '/users/{userId}/courses': {
        put: {
          tags: ['Users & Profiles'],
          summary: 'Sync instructor assigned courses (Admin only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('userId', 'Instructor user ID', 2)],
          requestBody: jsonRef('AssignInstructorCoursesDto'),
          responses: { 200: { description: 'Updated instructor course/section links' }, ...stdAuthResponses },
        },
      },
      '/profiles/{userId}': {
        get: {
          tags: ['Users & Profiles'],
          summary: 'Get user profile',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('userId', 'User ID', 3)],
          responses: { 200: { description: 'User profile object' }, ...stdAuthResponses },
        },
        patch: {
          tags: ['Users & Profiles'],
          summary: 'Update own profile or Admin profile override',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('userId', 'User ID', 3)],
          requestBody: jsonRef('UpdateProfileDto'),
          responses: { 200: { description: 'Updated profile object' }, ...stdAuthResponses },
        },
      },

      '/courses': {
        get: {
          tags: ['Courses & Sections'],
          summary: 'List courses (role & section filtered)',
          description: 'Instructors see courses/sections they handle (1 Section -> 1 Course); Students see catalog + their enrollment status; Admins see all courses.',
          security: [{ bearerAuth: [] }],
          responses: { 200: { description: 'List of courses with sections, CO counts, and enrollment counts' }, ...stdAuthResponses },
        },
        post: {
          tags: ['Courses & Sections'],
          summary: 'Create a course with initial instructor section(s) (Admin only)',
          security: [{ bearerAuth: [] }],
          requestBody: jsonRef('CreateCourseDto'),
          responses: { 200: { description: 'Created course with auto-generated section join codes' }, 400: err('Validation error'), 409: err('Duplicate course_code'), ...stdAuthResponses },
        },
      },
      '/courses/{courseId}': {
        get: {
          tags: ['Courses & Sections'],
          summary: 'Get course workspace details (section-isolated)',
          description: 'Returns modules, announcements, outcomes, assignments, and roster scoped strictly to the active section (`?section_id=`). Returns `403` if an instructor tries to open another instructor’s section.',
          security: [{ bearerAuth: [] }],
          parameters: [
            idParam('courseId', 'Course ID', 1),
            { name: 'section_id', in: 'query', description: 'Section ID to inspect (must be owned by caller if INSTRUCTOR)', schema: { type: 'integer', example: 1 } },
          ],
          responses: { 200: { description: 'Section-scoped course workspace payload' }, ...stdAuthResponses },
        },
        patch: {
          tags: ['Courses & Sections'],
          summary: 'Update course metadata or regenerate join code',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1)],
          requestBody: jsonRef('UpdateCourseDto'),
          responses: { 200: { description: 'Updated course' }, ...stdAuthResponses },
        },
      },
      '/courses/{courseId}/instructors': {
        post: {
          tags: ['Courses & Sections'],
          summary: 'Add a section & instructor to a course (Admin only)',
          description: 'Creates a new course section (1 Section -> 1 Course) with its own unique `join_code` and assigned instructor.',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1)],
          requestBody: jsonRef('AddSectionInstructorDto'),
          responses: { 200: { description: 'Updated list of course sections' }, 409: err('Duplicate section name'), ...stdAuthResponses },
        },
        put: {
          tags: ['Courses & Sections'],
          summary: 'Replace/sync all sections & instructors for a course (Admin only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1)],
          requestBody: jsonRef('SyncCourseSectionsDto'),
          responses: { 200: { description: 'Synced course sections' }, 409: err('Cannot remove section with active students'), ...stdAuthResponses },
        },
      },
      '/courses/{courseId}/instructors/{instructorId}': {
        delete: {
          tags: ['Courses & Sections'],
          summary: 'Remove a section/instructor from a course (Admin only)',
          description: 'Removes an instructor section link (`section_id` optional query param if instructor handles multiple sections).',
          security: [{ bearerAuth: [] }],
          parameters: [
            idParam('courseId', 'Course ID', 1),
            idParam('instructorId', 'Instructor user ID', 6),
            { name: 'section_id', in: 'query', schema: { type: 'integer' } },
          ],
          responses: { 200: { description: 'Remaining course sections' }, 409: err('Active students assigned to section'), ...stdAuthResponses },
        },
      },

      '/courses/{courseId}/modules': {
        get: {
          tags: ['Modules & Announcements'],
          summary: 'List modules for a course/section',
          security: [{ bearerAuth: [] }],
          parameters: [
            idParam('courseId', 'Course ID', 1),
            { name: 'section_id', in: 'query', schema: { type: 'integer', example: 1 } },
          ],
          responses: { 200: { description: 'Ordered module list' }, ...stdAuthResponses },
        },
        post: {
          tags: ['Modules & Announcements'],
          summary: 'Create module in owned section (Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1)],
          requestBody: jsonRef('ModuleDto'),
          responses: { 200: { description: 'Created module' }, 409: err('Duplicate sequence_order in section'), ...stdAuthResponses },
        },
      },
      '/courses/{courseId}/modules/{moduleId}': {
        patch: {
          tags: ['Modules & Announcements'],
          summary: 'Update module in owned section (Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1), idParam('moduleId', 'Module ID', 1)],
          requestBody: jsonRef('ModuleDto'),
          responses: { 200: { description: 'Updated module' }, ...stdAuthResponses },
        },
        delete: {
          tags: ['Modules & Announcements'],
          summary: 'Delete module in owned section (Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1), idParam('moduleId', 'Module ID', 1)],
          responses: { 200: { description: 'Deletion confirmation' }, ...stdAuthResponses },
        },
      },
      '/courses/{courseId}/announcements': {
        get: {
          tags: ['Modules & Announcements'],
          summary: 'List announcements for a course/section',
          security: [{ bearerAuth: [] }],
          parameters: [
            idParam('courseId', 'Course ID', 1),
            { name: 'section_id', in: 'query', schema: { type: 'integer', example: 1 } },
          ],
          responses: { 200: { description: 'Announcements sorted with pinned first' }, ...stdAuthResponses },
        },
        post: {
          tags: ['Modules & Announcements'],
          summary: 'Post section announcement (Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1)],
          requestBody: jsonRef('AnnouncementDto'),
          responses: { 200: { description: 'Created announcement' }, ...stdAuthResponses },
        },
      },
      '/courses/{courseId}/announcements/{annId}': {
        patch: {
          tags: ['Modules & Announcements'],
          summary: 'Update announcement in owned section (Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1), idParam('annId', 'Announcement ID', 1)],
          requestBody: jsonRef('AnnouncementDto'),
          responses: { 200: { description: 'Updated announcement' }, ...stdAuthResponses },
        },
        delete: {
          tags: ['Modules & Announcements'],
          summary: 'Delete announcement in owned section (Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1), idParam('annId', 'Announcement ID', 1)],
          responses: { 200: { description: 'Deletion confirmation' }, ...stdAuthResponses },
        },
      },

      '/courses/{courseId}/outcomes': {
        get: {
          tags: ['Course Outcomes & OBE'],
          summary: 'List Course Outcomes (COs) for a course',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1)],
          responses: { 200: { description: 'Shared Course Outcomes for all sections in the course' }, ...stdAuthResponses },
        },
        post: {
          tags: ['Course Outcomes & OBE'],
          summary: 'Create Course Outcome (Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1)],
          requestBody: jsonRef('CourseOutcomeDto'),
          responses: { 200: { description: 'Created Course Outcome' }, 409: err('Duplicate co_code'), ...stdAuthResponses },
        },
      },
      '/courses/{courseId}/outcomes/{coId}': {
        patch: {
          tags: ['Course Outcomes & OBE'],
          summary: 'Update Course Outcome (Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1), idParam('coId', 'Course Outcome ID', 1)],
          requestBody: jsonRef('CourseOutcomeDto'),
          responses: { 200: { description: 'Updated Course Outcome' }, ...stdAuthResponses },
        },
        delete: {
          tags: ['Course Outcomes & OBE'],
          summary: 'Delete Course Outcome (Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1), idParam('coId', 'Course Outcome ID', 1)],
          responses: { 200: { description: 'Deletion confirmation' }, ...stdAuthResponses },
        },
      },
      '/courses/{courseId}/co-attainment-matrix': {
        get: {
          tags: ['Course Outcomes & OBE'],
          summary: 'Get section-scoped OBE CO attainment matrix (Instructor / Admin)',
          description: 'Computes weighted CO attainment percentages, pass/fail thresholds (60%), and CSU 1.00–5.00 tentative grades for students in the requested section.',
          security: [{ bearerAuth: [] }],
          parameters: [
            idParam('courseId', 'Course ID', 1),
            { name: 'section_id', in: 'query', schema: { type: 'integer', example: 1 } },
          ],
          responses: { 200: { description: 'CO attainment matrix and summary metrics' }, ...stdAuthResponses },
        },
      },
      '/courses/{courseId}/interventions': {
        post: {
          tags: ['Course Outcomes & OBE'],
          summary: 'Record CO remedial intervention (Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1)],
          requestBody: jsonRef('InterventionDto'),
          responses: { 200: { description: 'Recorded CO intervention' }, ...stdAuthResponses },
        },
      },
      '/courses/{courseId}/students/{studentId}/co-attainment': {
        get: {
          tags: ['Course Outcomes & OBE'],
          summary: 'Get individual student CO attainment breakdown',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1), idParam('studentId', 'Student user ID', 3)],
          responses: { 200: { description: 'Student CO breakdown with tentative CSU grade' }, ...stdAuthResponses },
        },
      },

      '/enrollments': {
        get: {
          tags: ['Enrollments'],
          summary: 'List enrollments (role & section scoped)',
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: 'course_id', in: 'query', schema: { type: 'integer' } },
            { name: 'section_id', in: 'query', schema: { type: 'integer' } },
            { name: 'status', in: 'query', schema: { type: 'string', enum: ['PENDING', 'APPROVED', 'REJECTED', 'DROPPED', 'WITHDRAWN'] } },
          ],
          responses: { 200: { description: 'Enrollment list' }, ...stdAuthResponses },
        },
        post: {
          tags: ['Enrollments'],
          summary: 'Request course/section enrollment (Student) or assign directly (Admin/Instructor)',
          description: 'Enforces 1 section per student per course. Students enter `PENDING`; Admin/Instructor enrollments become `APPROVED`.',
          security: [{ bearerAuth: [] }],
          requestBody: jsonRef('CreateEnrollmentDto'),
          responses: { 200: { description: 'Enrollment created' }, 409: err('Already enrolled or pending in this course'), ...stdAuthResponses },
        },
      },
      '/enrollments/join-code': {
        post: {
          tags: ['Enrollments'],
          summary: 'Join a specific course section immediately using its join code (Student only)',
          security: [{ bearerAuth: [] }],
          requestBody: jsonRef('JoinCodeDto'),
          responses: { ...stdAuthResponses, 200: { description: 'Enrollment approved into matched section' }, 404: err('Invalid join code'), 409: err('Already enrolled') },
        },
      },
      '/enrollments/{id}/approve': {
        patch: {
          tags: ['Enrollments'],
          summary: 'Approve, reject, or drop enrollment request (Section Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('id', 'Enrollment ID', 1)],
          requestBody: jsonRef('ApproveEnrollmentDto'),
          responses: { 200: { description: 'Updated enrollment status' }, ...stdAuthResponses },
        },
      },
      '/enrollments/{id}/section': {
        patch: {
          tags: ['Enrollments'],
          summary: 'Reassign student to another section within the course (Admin only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('id', 'Enrollment ID', 1)],
          requestBody: jsonRef('ReassignSectionDto'),
          responses: { 200: { description: 'Updated enrollment section and faculty-in-charge' }, ...stdAuthResponses },
        },
      },
      '/enrollments/{id}/withdraw': {
        patch: {
          tags: ['Enrollments'],
          summary: 'Withdraw own active enrollment (Student only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('id', 'Enrollment ID', 1)],
          requestBody: jsonRef('WithdrawEnrollmentDto'),
          responses: { 200: { description: 'Withdrawn enrollment' }, ...stdAuthResponses },
        },
      },
      '/enrollments/{id}/final-grade': {
        patch: {
          tags: ['Enrollments'],
          summary: 'Record official CSU final grade 1.00–5.00 or INC (Section Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('id', 'Enrollment ID', 1)],
          requestBody: jsonRef('FinalGradeDto'),
          responses: { 200: { description: 'Recorded official final grade' }, ...stdAuthResponses },
        },
      },

      '/courses/{courseId}/assignments': {
        get: {
          tags: ['Assignments'],
          summary: 'List assignments for a course/section',
          security: [{ bearerAuth: [] }],
          parameters: [
            idParam('courseId', 'Course ID', 1),
            { name: 'section_id', in: 'query', schema: { type: 'integer', example: 1 } },
          ],
          responses: { 200: { description: 'Section-scoped assignments with rubrics' }, ...stdAuthResponses },
        },
        post: {
          tags: ['Assignments'],
          summary: 'Create assignment with optional rubrics in owned section (Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('courseId', 'Course ID', 1)],
          requestBody: jsonRef('CreateAssignmentDto'),
          responses: { 200: { description: 'Created assignment with saved rubrics' }, 400: err('Rubric sum mismatch or validation error'), ...stdAuthResponses },
        },
      },
      '/assignments/upcoming': {
        get: {
          tags: ['Assignments'],
          summary: 'Get upcoming assignments for the signed-in user',
          security: [{ bearerAuth: [] }],
          responses: { 200: { description: 'Upcoming deadlines ordered by due_date' }, ...stdAuthResponses },
        },
      },
      '/assignments/{id}': {
        get: {
          tags: ['Assignments'],
          summary: 'Get assignment details & rubrics (section-isolated)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('id', 'Assignment ID', 1)],
          responses: { 200: { description: 'Assignment details with rubrics' }, ...stdAuthResponses },
        },
        patch: {
          tags: ['Assignments'],
          summary: 'Update assignment in owned section (Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('id', 'Assignment ID', 1)],
          requestBody: jsonRef('CreateAssignmentDto'),
          responses: { 200: { description: 'Updated assignment' }, ...stdAuthResponses },
        },
        delete: {
          tags: ['Assignments'],
          summary: 'Delete assignment in owned section (Instructor only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('id', 'Assignment ID', 1)],
          responses: { 200: { description: 'Deletion confirmation' }, ...stdAuthResponses },
        },
      },

      '/assignments/{id}/submissions': {
        get: {
          tags: ['Submissions & Grading'],
          summary: 'List submissions for an assignment (Section Instructor or own Student submission)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('id', 'Assignment ID', 1)],
          responses: { 200: { description: 'Submissions with attachments and histories' }, ...stdAuthResponses },
        },
        post: {
          tags: ['Submissions & Grading'],
          summary: 'Submit coursework (Student only; JSON or multipart/form-data)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('id', 'Assignment ID', 1)],
          requestBody: jsonRef('SubmissionDto'),
          responses: { 200: { description: 'Recorded submission (SUBMITTED or LATE)' }, 409: err('Already submitted'), ...stdAuthResponses },
        },
        patch: {
          tags: ['Submissions & Grading'],
          summary: 'Resubmit returned coursework (Student only)',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('id', 'Assignment ID', 1)],
          requestBody: jsonRef('SubmissionDto'),
          responses: { 200: { description: 'Updated submission with incremented version history' }, ...stdAuthResponses },
        },
      },
      '/submissions/mine': {
        get: {
          tags: ['Submissions & Grading'],
          summary: 'List all submissions of the authenticated student',
          security: [{ bearerAuth: [] }],
          responses: { 200: { description: 'Student submission history' }, ...stdAuthResponses },
        },
      },
      '/submissions/upload': {
        post: {
          tags: ['Submissions & Grading'],
          summary: 'Upload coursework attachment file (Student only)',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'multipart/form-data': {
                schema: {
                  type: 'object',
                  required: ['file'],
                  properties: { file: { type: 'string', format: 'binary' } },
                },
              },
            },
          },
          responses: { 200: { description: 'Stored attachment metadata with download URL' }, ...stdAuthResponses },
        },
      },
      '/submissions/files/{filename}': {
        get: {
          tags: ['Submissions & Grading'],
          summary: 'Download stored submission or verification proof file',
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: 'filename', in: 'path', required: true, schema: { type: 'string', example: 'sample-submission.pdf' } },
          ],
          responses: { 200: { description: 'Binary file stream' }, 404: err('File not found') },
        },
      },
      '/submissions/{id}/grade': {
        patch: {
          tags: ['Submissions & Grading'],
          summary: 'Grade submission or return for revision (Section Instructor only)',
          description: 'Evaluates using `rubric_scores` or direct `raw_score`, or sets `submission_status: "RETURNED"` with mandatory `feedback`.',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('id', 'Submission ID', 1)],
          requestBody: jsonRef('GradeSubmissionDto'),
          responses: { 200: { description: 'Graded or returned submission with updated history' }, ...stdAuthResponses },
        },
      },
      '/submissions/{id}/histories': {
        get: {
          tags: ['Submissions & Grading'],
          summary: 'Get immutable audit trail for a submission',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('id', 'Submission ID', 1)],
          responses: { 200: { description: 'Ordered version history entries' }, ...stdAuthResponses },
        },
      },

      '/messages': {
        get: {
          tags: ['Messages & Notifications'],
          summary: 'List inbox or sent messages',
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: 'box', in: 'query', schema: { type: 'string', enum: ['inbox', 'sent', 'all'], default: 'inbox' } },
          ],
          responses: { 200: { description: 'Messages list' }, ...stdAuthResponses },
        },
        post: {
          tags: ['Messages & Notifications'],
          summary: 'Send message (Student->Instructor/Admin; Instructor/Admin->Any)',
          security: [{ bearerAuth: [] }],
          requestBody: jsonRef('MessageDto'),
          responses: { ...stdAuthResponses, 200: { description: 'Sent message payload' }, 403: err('Student-to-student direct messaging disabled') },
        },
      },
      '/messages/{id}/read': {
        patch: {
          tags: ['Messages & Notifications'],
          summary: 'Mark message as read',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('id', 'Message ID', 1)],
          responses: { 200: { description: 'Updated message' }, ...stdAuthResponses },
        },
      },
      '/notifications': {
        get: {
          tags: ['Messages & Notifications'],
          summary: 'List user notifications',
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: 'unread_only', in: 'query', schema: { type: 'boolean', example: false } },
          ],
          responses: { 200: { description: 'Notifications list with unread count' }, ...stdAuthResponses },
        },
      },
      '/notifications/read-all': {
        patch: {
          tags: ['Messages & Notifications'],
          summary: 'Mark all notifications as read',
          security: [{ bearerAuth: [] }],
          responses: { 200: { description: 'Updated unread count' }, ...stdAuthResponses },
        },
      },
      '/notifications/{id}/read': {
        patch: {
          tags: ['Messages & Notifications'],
          summary: 'Mark single notification as read',
          security: [{ bearerAuth: [] }],
          parameters: [idParam('id', 'Notification ID', 1)],
          responses: { 200: { description: 'Updated notification' }, ...stdAuthResponses },
        },
      },
    },
  }
}
