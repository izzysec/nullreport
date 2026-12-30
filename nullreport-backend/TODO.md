# NullReport Backend - TODO

## Completed
- [x] Base server setup (Fastify, Prisma, plugins)
- [x] Prisma schema (User, Report, Section, Finding, FindingTemplate, ReportTemplate)
- [x] Auth routes (login, logout, me, change-password)
- [x] Auth middleware (authenticate, requireRole, sliding window)
- [x] Reports CRUD (list, create, get, update, delete)
- [x] Sections CRUD (list, create, update, delete, reorder)
- [x] Findings CRUD (list, create, get, update, delete, reorder)
- [x] Finding Templates CRUD (list, create, get, update, delete, categories)
- [x] Report Templates CRUD (`/api/templates/reports`)
- [x] File upload for TipTap images (`/api/uploads`)
- [x] Export to DOCX (`/api/reports/:id/export`)
- [x] User settings (finding fields, sections, metadata, statuses, severity colors)
- [x] Search (findings, templates)
- [x] User management (admin)

## Future Enhancements
- [ ] Token blacklist for logout (see comment in auth.js)
- [ ] PDF export option
- [ ] Bulk finding import from CSV/JSON
- [ ] Report sharing between users
- [ ] Demo report on first DB startup
