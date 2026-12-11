# AcademiaSync — Academic Management Platform

A full-stack, role-based **Outcomes-Based Education (OBE)** academic management platform built with **Nuxt 3, Vue 3, TypeScript, Pinia, Nitro (`/api/v1`)**, and a matching **NestJS + Prisma (PostgreSQL)** backend, aligned with CSU F-CID-010 OBE standards and WCAG 2.2 AA accessibility.

- **Live Demo:** https://academiasync-nine.vercel.app
- **Course:** ITE 18 – Application Development and Emerging Technologies (BSIT – AIEM1)

## Key Features
- **3-Layer Student Verification & Governance:**
  1. **Sign-Up Identity:** Public registration requires a unique Student ID (`institutional_id`), supports configurable institutional email domains (`ALLOWED_STUDENT_EMAIL_DOMAINS`), and accepts optional School ID / COR proof uploads.
  2. **Account Status Gate:** Self-registered students start as `PENDING_VERIFICATION` and are routed to `/pending-verification` (and gated by backend guards) until an Administrator verifies them in `/admin/users`.
  3. **Course-Level Enrollment Gate:** Verified students unlock course modules, announcements, assignments, and CO reports only after **Faculty-in-Charge approval** (`PENDING` → `APPROVED`) or by entering a course's **Join Code**. Unapproved students view a Course Syllabus Preview only.
- **Role-Based Governance & Delivery (`ADMIN`, `INSTRUCTOR`, `STUDENT`):**
  - **Admin:** User provisioning, student verification queue, user editing/deactivation, course creation, primary & co-instructor assignment (`course_instructors`), and read-only academic audit.
  - **Assigned Instructor:** Full academic delivery CRUD (modules, COs, assignments & rubrics, announcements), roster management, rubric grading, CSU intervention logging, class-wide CO attainment matrix + CSV export, and official final grade recording.
  - **Student:** Multi-course dashboard with CO switcher, upcoming deadlines, versioned submissions (`SUBMITTED` → `RETURNED` → `GRADED`), rubric score transparency, and course withdrawal.
- **CSU F-CID-010 OBE Engine:** Live weighted Course Outcome attainment, 4-rule disposition (`PASS`, `INTERVENTION_KEEP_AVG`, `INTERVENTION_MAX_3_0`, `FAILED_5_0`), intervention remediation tracking, and pre-filled numerical final grade recording (`1.00–5.00` or `INC`).
- **Threaded Messaging & Persistent Notifications:** Course-contextual conversation threads across Student · Faculty · Admin and a real-time notification bell.

## Quick Start (Standalone Nuxt 3 + Nitro Mode)

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** and sign in with any demo account (password: `Password123!`):
- **Verified Student (Jane):** `student@example.com`
- **Verified Student (Mark):** `mark@example.com`
- **Pending Verification Student (Carlo):** `pending@example.com`
- **Instructor (Ramon):** `instructor@example.com`
- **Instructor (Maria):** `maria@example.com`
- **Admin (Ana):** `admin@example.com`

## Connecting to the NestJS + PostgreSQL Backend
1. In `backend/`, configure `.env` (`DATABASE_URL`, `JWT_ACCESS_SECRET`, optional `ALLOWED_STUDENT_EMAIL_DOMAINS`).
2. Run `npx prisma migrate dev && npx prisma db seed && npm run start:dev`.
3. Copy `frontend/.env.example` to `frontend/.env` and set:
```env
NUXT_PUBLIC_API_BASE=http://localhost:3000/api/v1
```
Restart `npm run dev` in `frontend/` to route all requests to the NestJS API.
