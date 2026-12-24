# FIDS Accounting ERP

**FIDS Accounting ERP** is a modern, database-connected enterprise resource planning and accounting application inspired by structured accounting software (such as TallyPrime). Built from the ground up as a full-stack, production-ready system, it features multi-company management, corporate parent groups, branch governance, server-enforced access control, and live MongoDB persistence.

---

## Architecture & Directory Structure

The project follows a clean separation of concerns between client and server:

```text
fids-accounting-erp/
├── client/                      # React 19 + Vite frontend
│   ├── src/
│   │   ├── api/                 # Modular API service clients
│   │   ├── components/
│   │   │   ├── common/          # Reusable UI badges, modals, feedback states
│   │   │   └── layout/          # Sidebar, Topbar, AppLayout
│   │   ├── context/             # AuthContext, CompanyContext
│   │   ├── pages/               # Dashboard, Companies, Groups, Branches, Users, Roles, Settings
│   │   ├── routes/              # Protected routing & permission gates
│   │   └── styles/              # Design tokens and ERP layout CSS
│   ├── vite.config.js           # Vite dev proxy configuration
│   └── package.json
├── server/                      # Express.js + Mongoose backend
│   ├── src/
│   │   ├── config/              # Environment validator and MongoDB connection
│   │   ├── controllers/         # Company, branch, group, user, role, auth controllers
│   │   ├── middleware/          # JWT authentication, RBAC, company isolation, errors
│   │   ├── models/              # User, Role, Company, Branch, Group, Transaction
│   │   ├── routes/              # RESTful API route declarations
│   │   ├── services/            # Bootstrap service (roles & Super Admin)
│   │   ├── utils/               # JWT token and standard response helpers
│   │   ├── app.js               # Express application configuration & security
│   │   └── server.js            # Server entry point
│   ├── scripts/                 # CLI administrative initialization scripts
│   ├── tests/                   # Automated test suites (node:test + supertest)
│   ├── .env.example             # Server configuration template
│   └── package.json
├── scripts/                     # Root dev launcher
├── .gitignore
├── README.md
└── package.json                 # Root convenience scripts
```

---

## Prerequisites

- **Node.js**: v18.0.0 or later (Tested on Node.js v24.18.1)
- **npm**: v9.0.0 or later
- **Database**: MongoDB Atlas cluster (or local MongoDB v6.0+)

---

## Installation Steps

1. **Clone or open the repository**:
   ```bash
   cd "new accounting module"
   ```

2. **Install backend dependencies**:
   ```bash
   cd server
   npm install
   ```

3. **Install frontend dependencies**:
   ```bash
   cd ../client
   npm install
   ```

4. **Return to root directory**:
   ```bash
   cd ..
   ```

---

## Environment Variable Setup

Copy `server/.env.example` to `server/.env`:

```bash
cp server/.env.example server/.env
```

Edit `server/.env` to choose between Local MongoDB (development) and MongoDB Atlas (shared/production) without modifying application code:

```env
PORT=5000
NODE_ENV=development

# Option 1: Local MongoDB Development URI
MONGODB_URI=mongodb://127.0.0.1:27017/fids_accounting_erp

# Option 2: MongoDB Atlas Connection URI (keep commented for local dev; swap via env for Atlas)
# MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-host>/<database>?retryWrites=true&w=majority

# Frontend URL for CORS
CLIENT_ORIGIN=http://localhost:5173

# Security Secrets (Must be unique and strong)
JWT_SECRET=your_jwt_secret_min_32_chars_long_placeholder
SESSION_SECRET=your_session_secret_min_32_chars_long_placeholder
JWT_EXPIRES_IN=24h

# One-time Super Admin Bootstrap Secret
SUPER_ADMIN_SETUP_KEY=your_super_admin_setup_key_secret_placeholder
```

> **Note**: `server/.env` is ignored by Git in `.gitignore` to prevent secret leakage. Never commit passwords or connection strings to source control.

---

## MongoDB Atlas Configuration Instructions

To connect FIDS ERP to MongoDB Atlas:

1. Create a free or dedicated cluster at [MongoDB Atlas](https://www.mongodb.com/cloud/atlas).
2. Under **Security > Database Access**, create a database user with `readWriteAnyDatabase` privileges.
3. Under **Security > Network Access**, add your server's IP address (or development machine IP). Avoid permanently opening `0.0.0.0/0`.
4. Click **Connect > Drivers (Node.js)** and copy your connection string:
   ```text
   mongodb+srv://<username>:<password>@cluster0.abcde.mongodb.net/fids_accounting_erp?retryWrites=true&w=majority
   ```
5. Paste this connection string into `server/.env` as `MONGODB_URI`.

---

## Secure Initial Super Admin Setup

FIDS Accounting ERP does **not** hardcode default passwords. The initial Super Admin account is initialized via a secure bootstrap process:

There is no web setup page. The Super Admin can only be created by someone with shell access to the server:

1. Check that `MONGODB_URI` points to the intended database, and set `SUPER_ADMIN_SETUP_KEY`.
2. Run the setup script inside `server/`, repeating the database name to confirm it:
   ```bash
   cd server
   read -rs ADMIN_PASSWORD && export ADMIN_PASSWORD
   npm run setup:admin -- --confirm-db=<database_name>
   unset ADMIN_PASSWORD
   ```
3. Remove `SUPER_ADMIN_SETUP_KEY` from the server configuration.

The script does nothing if a Super Admin already exists. If the database has other users but no Super Admin, it stops: check for a wrong `MONGODB_URI` first, and add `--allow-existing-users` only if a new Super Admin is really intended.

Canonical Super Admin email is `Admin@fids.local` (stored lowercase as `admin@fids.local`).

---

## Commands to Run the Application (Local Development)

1. **Start Local MongoDB (`127.0.0.1:27017`):**
   ```powershell
   & "C:\Users\dell\AppData\Local\Programs\mongodb-server\bin\mongod.exe" --dbpath "C:\Users\dell\AppData\Local\Programs\mongodb-server\data" --port 27017 --bind_ip 127.0.0.1 --replSet rs0
   ```
2. **Start Backend Server (`http://localhost:5000`):**
   ```powershell
   cd server
   node --watch-path=src --watch-path=.env src/server.js
   ```
3. **Start Frontend Vite Server (`http://localhost:5173`):**
   ```powershell
   cd client
   node .\node_modules\vite\bin\vite.js
   ```

| Command | Working Directory | Description |
| :--- | :--- | :--- |
| `npm run dev:all` | Root | Starts both backend (`:5000`) and frontend (`:5173`) concurrently |
| `npm run dev:server` | Root (or `cd server && npm run dev`) | Starts backend with file-watching |
| `npm run dev:client` | Root (or `cd client && npm run dev`) | Starts Vite React development server |
| `npm test` | Root (or `cd server && npm test`) | Executes automated integration tests |
| `npm run build` | Root (or `cd client && npm run build`) | Builds production frontend bundle |

---

## API Endpoint Documentation

All responses conform to standard JSON envelopes:
- Success: `{ "success": true, "data": { ... } }`
- Error: `{ "success": false, "error": { "code": "ERROR_CODE", "message": "..." } }`

### Health & Diagnostics
- `GET /api/health` — Application status, uptime, environment.
- `GET /api/health/db` — Live MongoDB connection ping (returns 200 or 503).

### Authentication
- `POST /api/auth/setup-admin` — Disabled (404) on every running server; enabled only inside `npm test`.
- `GET /api/auth/setup-status` — Always reports complete; kept only for browser tabs running an older frontend.
- `POST /api/auth/login` — Sign in with email & password (rate-limited).
- `POST /api/auth/logout` — Revokes session and clears HTTP-only cookie.
- `GET /api/auth/me` — Current authenticated session, roles, and company scope.

### Companies
- `GET /api/companies` — Lists authorized companies (search, status filter).
- `POST /api/companies` — Creates a company (validates FY & books beginning dates).
- `GET /api/companies/:id` — Retrieves company with branch count & last entry date.
- `PATCH /api/companies/:id` — Alters company details.
- `PATCH /api/companies/:id/status` — Archives or activates company.
- `GET /api/companies/:id/last-entry` — Fetches last entry date derived from transactions.

### Group Companies
- `GET /api/groups` — Lists company groups and member companies.
- `POST /api/groups` — Creates organizational parent group.
- `GET /api/groups/:id` — Retrieves group details.
- `PATCH /api/groups/:id` — Updates group details.
- `POST /api/groups/:id/members` — Attaches member company.
- `DELETE /api/groups/:id/members/:companyId` — Detaches member company (records preserved).

### Branch Management
- `GET /api/companies/:companyId/branches` — Lists branches under parent company.
- `POST /api/companies/:companyId/branches` — Creates branch (code unique per company).
- `GET /api/branches/:id` — Branch details.
- `PATCH /api/branches/:id` — Alters branch details.
- `PATCH /api/branches/:id/status` — Toggles active/inactive status.

### Users & Roles
- `GET /api/users` — Lists users with pagination and search.
- `POST /api/users` — Creates user with assigned roles and company scope.
- `PATCH /api/users/:id` — Alters user details and permissions.
- `PATCH /api/users/:id/status` — Disables or activates account (protects last Super Admin).
- `GET /api/roles` — Lists roles and extensible permission registry.
- `POST /api/roles` — Creates custom role.

---

## Database Model Overview

- **User**: Name, unique normalized email, bcrypt password hash, status (`active`/`disabled`), roles array, explicit `assignedCompanies` array, last login date.
- **Role**: Key, name, description, permission identifiers (`SYSTEM_PERMISSIONS`), `isSystem` flag.
- **Company**: Legal name, mailing name, address, city, state, country, pinCode, contact details (phone, mobile, email, whatsapp, website), financial year start date, books beginning date (validated: books >= FY start), currency code (`INR`), currency symbol (`₹`), group link, status (`active`/`archived`).
- **Group**: Name, description, member companies array, status.
- **Branch**: Parent company reference, name, uppercase branch code (compound unique index `{ company: 1, code: 1 }`), address, contact, status (`active`/`inactive`).
- **Transaction**: Foundation supporting last-entry-date queries with `{ company: 1, status: 1, date: -1 }` index.

---

## Authentication & Permission Model

- **Super Admin (`super_admin`)**: Unrestricted administrative authority across all companies and modules.
- **Company Admin (`company_admin`)**: Management of assigned companies, branches, and authorized operations.
- **Accountant (`accountant`)**: Operational accounting records and reports for assigned companies.
- **Viewer (`viewer`)**: Read-only oversight for assigned companies.

**Data Isolation Enforcement**: Protected endpoints evaluate the user's `assignedCompanies` on the server. If a non-super-admin user requests records from an unassigned company, the request is rejected with `403 FORBIDDEN`.

---

## Automated Testing

Run the automated test suite covering all 17 integration specifications:

```bash
cd server
npm test
```

### Verified Test Cases
1. System bootstrap & idempotent lock
2. Login with valid & invalid credentials (generic 401 response)
3. Role seeding & regular user creation
4. Server-enforced authorization checks (unauthorized access rejected)
5. Company date validation (books beginning date preceding FY start rejected)
6. Company creation & listing persistence in MongoDB
7. Company alteration persistence in MongoDB
8. Branch creation & duplicate code rejection per company
9. Group creation & member linking
10. Multi-company data isolation verification
11. Dynamic derivation of last entry date from transactions
12. Immediate revocation of disabled user access
13. Super Admin safeguard (prevent removing last Super Admin)
14. Health check endpoint status
15. Database connection health ping
16. Disconnection error simulation (503 response) and automatic recovery
17. Standardized 404 handler verification

---

## Troubleshooting Guide

- **Database Disconnected (`503 DATABASE_UNAVAILABLE`)**:
  - Verify MongoDB service is running (`Get-Service -Name *mongo*`).
  - Check Atlas IP whitelist under **Network Access**.
  - Verify credentials in `server/.env`.
- **E11000 Duplicate Key Error**:
  - Email addresses, group names, and branch codes within a company must be unique.
- **CORS Error**:
  - Ensure `CLIENT_ORIGIN` in `server/.env` matches `http://localhost:5173`.
- **PowerShell Script Execution Error on Windows**:
  - If `npm` gives an execution policy error on Windows, run `npm.cmd` directly.

---

## Future Roadmap

The FIDS ERP architecture is structured to support seamless modular expansion:
- Chart of Accounts & Hierarchical Ledgers
- Multi-currency transactions & Forex adjustments
- Double-entry Voucher Engine (Journal, Payment, Receipt, Contra)
- GST compliance, e-Way bill, and e-Invoicing integration
- Inventory management, stock items, and godown tracking
- Real-time Financial Statements (Trial Balance, P&L, Balance Sheet, Cash Flow)
