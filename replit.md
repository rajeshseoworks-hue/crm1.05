# LeadsLMS — Real Estate Lead Management System

## Overview
LeadsLMS is a production-ready CRM designed for real estate lead management. It handles lead tracking, follow-ups, site visit scheduling, and performance reporting across multiple real estate projects. The system supports role-based access for Admins, Managers, and Staff, includes bulk lead import functionality, and generates auto-reports. Its primary purpose is to streamline lead management for real estate businesses, improving conversion rates and operational efficiency.

## User Preferences
I prefer simple language. I want iterative development. Ask before making major changes.

## System Architecture
LeadsLMS is a standalone Node.js application built with Express 4, utilizing server-rendered EJS templates and Bootstrap 5 for the UI. It runs on Node.js 24 (CommonJS).

**UI/UX Decisions:**
- **Templating:** EJS for server-side rendering, using a master `main.ejs` layout for authenticated pages.
- **Styling:** Bootstrap 5.3 + Bootstrap Icons for responsive design. The Inter font is used.
- **Mobile Responsiveness:** Features a dedicated mobile UI with a bottom navigation bar, slide-out sidebar, enlarged stat cards, and dynamic table-to-card views based on screen size (`.desktop-table` for >=992px, `.mobile-lead-card` for <992px).
- **Branding:** LeadsLMS.com, with a brand logo at `public/img/logo.png`.
- **Login Page:** Premium dark theme.

**Technical Implementations & Feature Specifications:**
- **Authentication & Authorization:** `express-session` and `bcryptjs` for secure authentication. Role-based access control (Admin, Manager, Staff) is enforced via middleware (`src/middleware/auth.js`), restricting features based on user roles (e.g., Admins manage all, Managers handle their projects, Staff manage assigned leads).
- **Lead Management:**
    - **CRUD Operations:** Full lead lifecycle management (create, read, update, delete).
    - **Bulk Import:** Supports CSV/Excel (`.csv`, `.xlsx`, `.xls`) file uploads up to 5MB, with smart column detection and error reporting for skipped rows. CSRF protection for multipart forms is handled via query strings.
    - **Lead Detail & Timeline:** Comprehensive lead view with activity logs, remarks, and dynamic custom fields. Includes click-to-call/WhatsApp integration and visit scheduling.
    - **Lead Statuses:** Customizable via admin settings. Default pipeline: `New Lead`, `Contacted`, `Interested`, `Not Interested`, `HOT Client`, `Visit Planned`, `Visit Done`, `Booked`. Stored in `lead_statuses` table with color keys and sort order.
- **Project Management:** Admins can create, edit, and toggle the status of real estate projects.
- **User Management:** Admins can manage all users (create, edit, toggle status). Managers can view their team members. Users can be assigned to multiple projects via `user_projects` junction table (checkbox selection on user form).
- **Custom Fields:** Admins can define dynamic custom fields per project, with various field types (text, select, number, textarea) and JSON options for dropdowns.
- **Reporting:**
    - **Dashboard:** Redesigned for all roles. Top section shows "All Leads Overview" stat cards (total leads, per-status counts, today/due follow-ups). Below that, "Project Overview" shows per-project cards with status breakdowns + 5 due/today follow-up leads inline. All roles (admin/manager/staff) see project cards for their assigned projects. Global "All Due & Today's Follow-ups" table at the bottom. Optimized with grouped aggregation queries (no N+1).
    - **Performance Reports:** Includes "My Performance" (individual metrics), "Team Report" (manager's team performance), and "Admin Report" (organization-wide metrics).
- **Admin Settings:** Customizable lead statuses (`/statuses`) and lead sources (`/sources`) with CRUD, sort order, color keys, and active/inactive toggle. Sidebar links under "Settings" section.
- **WhatsApp Templates:** Staff-wise WhatsApp message template system. Each user can save up to 10 personal templates with placeholders (`{name}`, `{phone}`, `{project}`, `{status}`, `{assigned_to}`). One template can be set as active/default per user. When clicking any WhatsApp button on leads, the active template's placeholders are replaced with lead data and pre-filled into the WhatsApp message. Managed at `/wa-templates`. Falls back to plain WhatsApp link if no active template.
- **Database Schema:** Eleven core tables: `users`, `projects`, `leads`, `lead_sources`, `lead_statuses`, `lead_custom_fields`, `lead_custom_field_values`, `lead_activity_logs`, `lead_visits`, `user_projects`, and `whatsapp_templates`.
- **Auto-Initialization:** On startup, `src/index.js` checks for database schema and seeds default data (5 projects, 5 lead sources, 16 users, 30 sample leads, custom fields, and activity logs) if the database is empty, ensuring a ready-to-use system on first deployment.
- **PWA / Installable Web App:** The CRM is configured as a Progressive Web App for mobile and desktop install. Includes `public/manifest.json` (app name, icons, standalone display), `public/sw.js` (service worker caching only static assets like images — no dynamic CRM data caching), `public/offline.html` (offline fallback page), and app icons (`icon-192.png`, `icon-512.png`, `apple-touch-icon.png`). An "Install App" button appears in the sidebar when the browser supports install prompts. Apple meta tags enable iOS home screen install.
- **CSRF Handling:** Uses `csurf` middleware; tokens are included in all POST forms and passed via query string for multipart uploads.
- **Activity Logging:** A detailed audit trail of lead actions is maintained in `lead_activity_logs` and displayed on the lead detail page timeline.

## External Dependencies

-   **Runtime:** Node.js 24
-   **Web Framework:** Express 4
-   **Templating:** EJS
-   **CSS Framework:** Bootstrap 5.3 + Bootstrap Icons
-   **Font:** Inter (Google Fonts)
-   **Database:**
    -   Development: PostgreSQL (Replit built-in)
    -   Production: MySQL 8 (Hostinger shared hosting)
-   **Authentication:** `express-session`, `bcryptjs`
-   **Security:** `csurf` (CSRF protection)
-   **File Upload:** `multer`
-   **Import Parsing:** `csv-parse`, `xlsx`
-   **Database Adapter:** Custom `src/db/connection.js` for dual MySQL/PostgreSQL compatibility.