# Real Estate CRM

A lightweight, production-ready Real Estate Leads Management CRM for internal sales teams.

## Tech Stack

- **Backend**: Node.js + Express 4
- **Frontend**: EJS server-rendered templates
- **Database**: MySQL
- **Styling**: Bootstrap 5
- **Auth**: Session-based (express-session + bcryptjs)
- **Security**: CSRF protection (csurf), SQL injection prevention (parameterized queries)

## Quick Start (Local)

### 1. Prerequisites
- Node.js 16+
- MySQL 5.7+ or 8.0+

### 2. Clone / Copy project files

### 3. Install dependencies
```bash
npm install
```

### 4. Configure environment
```bash
cp .env.example .env
# Edit .env with your MySQL credentials and a strong SESSION_SECRET
```

### 5. Create database and tables
```bash
mysql -u root -p < schema.sql
```

### 6. Seed sample data
```bash
npm run seed
```

### 7. Run locally
```bash
npm start
# or for auto-restart on file changes:
npm run dev
```

App will be available at: http://localhost:3000

## Default Credentials

| Role    | Email                   | Password    |
|---------|-------------------------|-------------|
| Admin   | admin@recrm.com         | Admin@123   |
| Manager | manager1@recrm.com      | Manager@123 |
| Manager | manager2@recrm.com      | Manager@123 |
| Manager | manager3@recrm.com      | Manager@123 |
| Manager | manager4@recrm.com      | Manager@123 |
| Manager | manager5@recrm.com      | Manager@123 |
| Staff   | staff1@recrm.com        | Staff@123   |
| Staff   | staff2@recrm.com        | Staff@123   |
| ...     | staff3–10@recrm.com     | Staff@123   |

**Change all passwords immediately after first login in production!**

## Environment Variables

```
PORT=3000                         # Port to listen on
DB_HOST=localhost                 # MySQL host
DB_PORT=3306                      # MySQL port
DB_NAME=recrm                     # Database name
DB_USER=root                      # MySQL user
DB_PASSWORD=yourpassword          # MySQL password
SESSION_SECRET=change-this-now   # Long random string for session encryption
NODE_ENV=production               # production or development
```

## Hostinger Deployment Guide

### 1. Upload files
Upload all project files (excluding `node_modules`) to your Hostinger hosting directory via FTP or File Manager.

### 2. Set up MySQL
- Create a MySQL database in Hostinger's control panel (hPanel → Databases)
- Import `schema.sql` via phpMyAdmin
- Note your DB credentials

### 3. Install Node.js packages
In Hostinger terminal (SSH):
```bash
cd /path/to/crm
npm install --production
```

### 4. Configure environment
- Create a `.env` file with your production credentials
- Set `NODE_ENV=production`
- Set `SESSION_SECRET` to a long random string (min 32 chars)
- Set `DB_*` values from Hostinger hPanel

### 5. Seed data (first time only)
```bash
npm run seed
```

### 6. Start the application
In Hostinger Node.js app panel:
- Set startup file to: `src/index.js`
- Set PORT to the assigned port
- Or use the Hostinger Node.js app runner

For Hostinger shared hosting with Node.js support:
```bash
npm start
```

Use PM2 for process management if available:
```bash
npm install -g pm2
pm2 start src/index.js --name recrm
pm2 save
pm2 startup
```

### 7. Configure .htaccess (if using Apache proxy)
```apache
RewriteEngine On
RewriteRule ^(.*)$ http://localhost:3000/$1 [P,L]
```

## Project Structure

```
crm/
├── src/
│   ├── index.js              # Entry point
│   ├── app.js                # Express app setup
│   ├── db/
│   │   ├── connection.js     # MySQL connection pool
│   │   └── seed.js           # Database seeder
│   ├── middleware/
│   │   └── auth.js           # Role-based access control
│   ├── routes/
│   │   ├── auth.js           # Login/logout
│   │   ├── dashboard.js      # Dashboard
│   │   ├── leads.js          # Leads CRUD + follow-up/visit/assign
│   │   ├── projects.js       # Project management
│   │   ├── users.js          # User management
│   │   ├── reports.js        # Performance reports
│   │   ├── customFields.js   # Custom field management
│   │   └── profile.js        # Profile + password change
│   └── views/
│       ├── layouts/main.ejs  # Shared layout (sidebar, topbar)
│       ├── auth/login.ejs    # Login page
│       ├── dashboard/        # Dashboard views
│       ├── leads/            # Lead list, form, detail
│       ├── projects/         # Project management
│       ├── users/            # User management
│       ├── reports/          # Performance reports
│       ├── custom-fields/    # Custom field admin
│       └── profile/          # Profile page
├── public/                   # Static assets
├── schema.sql                # Database schema (DDL)
├── .env.example              # Environment template
├── package.json              # Dependencies
└── README.md                 # This file
```

## Key Design Decisions

- **Role access**: Enforced at SQL level, not just UI
- **Custom fields**: Stored in `lead_custom_fields` (definitions) and `lead_custom_field_values` (values)
- **Activity log**: Every lead action writes to `lead_activity_logs`
- **Reports**: Auto-generated from lead activity, no manual input
- **Sessions**: Server-side with 8-hour expiry
- **Passwords**: bcrypt-hashed (10 rounds)
- **CSRF**: csurf middleware on all POST forms

## Intentionally Excluded

- Payment gateway, customer portal, WhatsApp API
- Email/SMS notifications, push notifications
- AI features, real-time sync, bulk import
- Docker, Redis, MongoDB, Firebase
