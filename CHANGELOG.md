# Changelog

## Stage 1 – Foundations (29 Nov 2026)

**Added**
- Next.js 16 app (TypeScript strict, Tailwind, ESLint), with Vitest for tests and the Supabase CLI running a local Docker database.
- Database tables: companies, profiles, company members (admin, moderator, member, plus authoring rights), projects, project members (construction manager, site manager, H&S manager, subcontractor, viewer).
- Row-level security on every table. People only see their own company and the projects they're on; company admins see every project in their company. Only admins can create projects and manage members. Subcontractors and viewers are guests on a single project.
- Sign-up creates the person, a new company, and makes them company admin.
- Log in, sign up, forgot password and reset password. Microsoft and Google sign-in are placeholders ("Coming soon").
- App shell: sidebar on laptop, bottom navigation on phone, and a project switcher showing only the person's projects.
- Screens: all projects, new project (admins only), project overview (placeholder sections), account and log out.
- Seed data: Kauri Construction (admin, manager, subcontractor guest, 2 projects) and a second company for cross-company tests. Password: `password123`.
- 17 tests: RLS rules (project visibility, cross-company access, who can create projects and manage members) and date formatting.
- Docs: common commands and code layout in CLAUDE.md, and setup steps in README.md.

**Notes**
- Local Supabase uses ports 544xx because Windows reserves 54225–54324 on this machine.
- Email confirmation is off locally. Turn it on in the production Supabase project.
- Next.js "cache components" mode is off to keep session handling simple.
