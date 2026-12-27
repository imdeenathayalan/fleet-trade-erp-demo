# Inaivo Fleet & Trade ERP

A multi-tenant business operations, fleet, HR, and document-centric financial management platform built with Next.js App Router, TypeScript, Tailwind CSS, Motion for React, and Supabase (PostgreSQL + Auth + RLS + Storage).

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [Design System & 20 Motion Patterns](docs/DESIGN_SYSTEM.md)
- [Permissions & Roles](docs/PERMISSIONS_AND_ROLES.md)
- [Deployment & Migrations](docs/DEPLOYMENT.md)
- [Acceptance Checklist](docs/IMPLEMENTATION_CHECKLIST.md)

## Quick Start
1. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
2. Push or apply SQL migrations in `supabase/migrations/`.
3. Run `npm install`, `npm run typecheck`, `npm test`, and `npm run dev`.
