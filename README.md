# AcademiaSync — Academic Management Platform

A full-stack, role-based **Outcomes-Based Education (OBE)** academic management platform built with **Nuxt 3, Vue 3, TypeScript, Pinia, and Nitro (`/api/v1`)**, aligned with a normalized 14-table relational architecture and WCAG 2.2 AA accessibility standards.

- **Live Demo:** https://academiasync-nine.vercel.app
- **Course:** ITE 18 – Application Development and Emerging Technologies (BSIT – AIEM1)

## Key Features
- **Three-Role RBAC (`STUDENT`, `INSTRUCTOR`, `ADMIN`)** with JWT access tokens and refresh token rotation.
- **Google Classroom-Style Course Cards** with circular instructor portraits and live OBE Course Outcome (CO) attainment progress bars.
- **CO-Mapped Assignments & Interactive Rubric Grading**: Score individual rubric criteria with live raw score, percentage, `PASSED` / `NEEDS_IMPROVEMENT` status, and CO attainment target preview.
- **Faculty-Supervised Enrollment & Unenrolled Student Roster**: Explicit statuses (`Enrolled`, `Pending Approval`, `Unenrolled`, `Dropped (Unenrolled)`, `Rejected (Unenrolled)`), live search, bulk approve/enroll actions, and confirmation modals with toast feedback.
- **Chronological Submission Histories & Attachments**: Immutable version timeline (`SUBMITTED` → `RETURNED` → `GRADED`).
- **Student Dashboard**: Upcoming Deadlines / To-Do widget, CO Attainment analytics, and Notification Bell popover.
- **Three-Role Messaging, Profile Management, Admin User Provisioning, & Dark Mode**.

> **Scope Note:** AcademiaSync tracks formative coursework and OBE Course Outcome attainment only. Official registrar class records and final semester grades are intentionally excluded.

## Quick Start

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** and sign in with any demo account (password: `Password123!`):
- **Student:** `student@example.com`
- **Instructor:** `instructor@example.com`
- **Admin:** `admin@example.com`

## Connecting to an External NestJS Backend
Copy `frontend/.env.example` to `frontend/.env` and set:
```env
NUXT_PUBLIC_API_BASE=http://localhost:3000/api/v1
```
Restart `npm run dev` to route all requests to the NestJS API.
