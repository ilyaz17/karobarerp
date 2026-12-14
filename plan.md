# **Karobar ERP: SaaS Product Plan**

**Product:** Karobar ERP (working name, can be changed)  
**Target:** Indian MSMEs and corporate teams  
**Model:** Multi-tenant SaaS, core plus add-on modules  
**Timeline:** 4 weeks, 4 phases  
**Scope:** 15 modules (10 core \+ 5 add-ons)

## **1\. Product Overview**

Karobar ERP is a cloud ERP built for Indian businesses. It covers GST-ready billing, inventory, purchases, accounts, HR, and reports in one place. Small businesses start with the core modules and add extra modules as they grow. Corporate teams can use the same platform with higher limits, more users, and advanced add-ons.

## **2\. Target Customers**

> * **MSME (1 to 50 users):** traders, distributors, retail shops, small manufacturers, service firms. Needs simple billing, GST, stock, and basic accounts.  
> * **Corporate (50+ users):** multi-branch companies needing approvals, roles, payroll, manufacturing, and integrations.

## **3\. Tech Stack**

| Layer | Choice |
| :---- | :---- |
| Frontend | React (pure JavaScript, no TypeScript), Vite, React Router, TanStack Query |
| UI | shadcn/ui \+ Tailwind CSS, Lucide icons, TanStack Table, Recharts |
| Backend | Node.js, Express.js (pure JavaScript) |
| Database | MySQL 8 with Prisma or Sequelize (decided in Week 1\) |
| Auth | JWT access and refresh tokens, bcrypt, role-based access control (RBAC) |
| Payments | Razorpay (subscriptions, payment links, webhooks, UPI, cards, netbanking) |
| Files | S3-compatible storage for invoices, PDFs, and attachments |
| Jobs | BullMQ with Redis for emails, PDFs, reminders, and webhooks |
| Dev tools | Claude Code and Antigravity for coding, review, and test generation |
| Hosting | Docker, Nginx, managed MySQL, CI/CD via GitHub Actions |

*Note: MySQL is used in place of MongoDB, so the stack is MERN with MySQL.*

## **4\. Module Plan (15 Modules)**

### **Core Modules (10)**

| \# | Module | Key Features |
| :---- | :---- | :---- |
| C1 | Org and Auth | Company onboarding, GSTIN and PAN capture, users, roles, permissions, login, password reset |
| C2 | CRM and Leads | Leads, contacts, pipeline stages, follow-up reminders, lead to customer conversion |
| C3 | Sales and Invoicing | Quotes, sales orders, GST invoices (CGST, SGST, IGST), credit notes, PDF output, HSN/SAC |
| C4 | Purchase and Vendors | Vendor master, purchase orders, GRN, bills, debit notes, payables |
| C5 | Inventory and Warehouse | Items, categories, units, stock in and out, batch and expiry, low stock alerts, stock transfer |
| C6 | Accounts and Ledger | Chart of accounts, journal entries, receivables and payables aging, GST summary, expense tracking |
| C7 | HR and Attendance | Employee master, attendance, leave, salary structure (basic) |
| C8 | Billing and Subscriptions | Razorpay plans, subscriptions, add-on purchase, tenant invoices, trial, dunning |
| C9 | Dashboard and Reports | Sales, purchase, stock, and cash dashboards; exports to Excel and PDF |
| C10 | Settings, Audit and Notifications | Company settings, number series, templates, audit log, email and in-app notifications |

### **Add-on Modules (5)**

| \# | Add-on | Key Features |
| :---- | :---- | :---- |
| A1 | Point of Sale (POS) | Fast billing screen, barcode, cash and UPI split, shift close, offline draft |
| A2 | Manufacturing | Bill of materials, work orders, production entry, scrap and wastage |
| A3 | Projects and Timesheets | Projects, tasks, time logs, project cost and profit view |
| A4 | E-Invoice and E-Way Bill | IRN generation, e-way bill support, GSTN-linked status tracking |
| A5 | Payroll and Statutory | Payslips, PF, ESI, professional tax, TDS basic, salary reports |

## **5\. Phase Plan (4 Weeks)**

### **Phase 1 (Week 1): Foundation**

> * Repo setup, environment, Docker, CI pipeline, coding standards for Claude Code and Antigravity  
> * MySQL schema for tenants, users, roles, and permissions; ORM setup  
> * Module C1: onboarding, login, JWT auth, RBAC  
> * Module C10 base: settings, number series, audit log  
> * App shell in shadcn/ui: sidebar, topbar, theme, tables, forms, toasts  
> * **Exit criteria:** a company can sign up, log in, set up GST details, and invite users with roles.

### **Phase 2 (Week 2): Sales, Money and Billing**

> * Module C2: CRM and leads  
> * Module C3: quotes, sales orders, GST invoices, PDF output  
> * Module C6: basic ledger, receivables, payments received  
> * Module C8: Razorpay plans, subscription checkout, webhooks, tenant invoices  
> * **Exit criteria:** a tenant can create a GST invoice, receive a payment through Razorpay, and pay for its own subscription.

### **Phase 3 (Week 3): Operations and Reporting**

> * Module C4: vendors, purchase orders, bills  
> * Module C5: items, stock ledger, transfers, alerts  
> * Module C7: employees, attendance, leave  
> * Module C9: dashboards and Excel and PDF export  
> * **Exit criteria:** a full cycle works: purchase, stock in, sale, stock out, and reports update correctly.

### **Phase 4 (Week 4): Add-ons, Hardening and Launch**

> * Add-ons in priority order: A1 POS, A4 E-Invoice, A5 Payroll, A2 Manufacturing, A3 Projects  
> * Load testing, security review (RBAC checks, input validation, rate limiting), backup and restore test  
> * Pilot with 5 to 10 MSMEs, bug fixing, onboarding guide, and short product videos  
> * **Exit criteria:** pilot customers can sign up, pay, and run daily work without help from the team.

## **6\. UI Points**

> * Use shadcn/ui components throughout for a consistent look. Build reusable blocks for data tables, filters, forms, and detail pages.  
> * Sidebar navigation grouped by module. Show only the modules the tenant has and the user's role can access.  
> * Responsive layout: desktop first for back-office work, with a mobile-friendly POS and attendance screen.  
> * Indian number format (lakh and crore) and INR currency symbol across the app and in PDFs.  
> * Invoice and quote templates with GSTIN, HSN/SAC, tax breakup, and bank details. Support a logo and two or three theme colors.  
> * Light and dark themes. Keyboard shortcuts for fast billing (new invoice, save, search).  
> * Empty states with clear next steps. Inline validation and friendly error messages.  
> * English first, with Hindi and Tamil labels planned for later.  
> * Every list has search, filter, sort, pagination, and CSV export.

## **7\. Proposed SaaS Plans (Draft)**

| Plan | Target | Price (per month, excl. GST) | Limits |
| :---- | :---- | :---- | :---- |
| Starter | Small MSME | ₹999 | 3 users, core modules (C1 to C6), 500 invoices |
| Growth | Growing MSME | ₹2,999 | 10 users, all core modules, 2,500 invoices, 1 add-on |
| Business | Corporate | ₹7,999 | 50 users, all core modules, 3 branches, 3 add-ons |
| Enterprise | Large corporate | Custom | Unlimited users, all add-ons, SLA, dedicated support |

Add-ons (monthly, per module): POS ₹499, E-Invoice ₹499, Payroll ₹799, Manufacturing ₹999, Projects ₹499. Annual billing gets 2 months free. Prices are placeholders for validation during the pilot.

## **8\. Razorpay Integration**

> * Use Razorpay Subscriptions for recurring plans and add-ons, with plan IDs stored in settings.  
> * Use Payment Links or Standard Checkout for invoices sent to customers.  
> * Verify every webhook signature. Make webhook handlers idempotent using the event ID.  
> * Handle payment failures with retry and dunning emails. Suspend the tenant after the grace period.  
> * Store only Razorpay IDs and status. Never store card or UPI details.

## **9\. Team and Roles (Suggested)**

> * 1 product owner or founder  
> * 2 full stack developers (MERN and MySQL)  
> * 1 UI developer (shadcn/ui and Tailwind)  
> * 1 QA engineer (part-time)  
> * Claude Code and Antigravity used by all developers for scaffolding, refactoring, tests, and code review

## **10\. Risks and Mitigation**

| Risk | Mitigation |
| :---- | :---- |
| 4 weeks is tight for 15 modules | Core is firm. Add-ons ship as a beta with limited features and grow after launch. |
| GST rules change | Keep tax rules in a config table. Review every quarter. |
| Multi-tenant data leaks | Tenant ID on every table, middleware checks, automated tests for isolation. |
| Payment webhook errors | Idempotent handlers, event logs, retry queue, daily reconciliation report. |
| Poor internet at customer sites | Offline draft in POS, small payloads, cached master data. |

## **11\. Success Metrics (First 90 Days)**

> * 10 paying tenants, with at least 5 on Growth or higher  
> * Monthly churn below 5%  
> * Average invoice creation time under 60 seconds  
> * Payment success rate above 95% through Razorpay  
> * Core uptime of 99.5% or better

## **12\. Next Steps**

> 1. Confirm product name and pricing draft.  
> 2. Set up repo, MySQL, and Razorpay test account (Day 1).  
> 3. Start Phase 1 build with the agreed module order.