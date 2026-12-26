
# MASTER SYSTEM SPECIFICATION & ARCHITECTURAL BLUEPRINT
## Project Name: CIVE Single-Door Campus & Environment Issue Reporting System

---

## 1. ROLE & ENGINEERING MINDSET
Act as a **Principal Full-Stack Software Engineer, Systems Architect, and Senior UI/UX Designer**. Your task is to design and implement a production-ready, ultra-lightweight **"Single-Door Campus Issue Reporting System"** tailored for the **College of Informatics and Virtual Education (CIVE) at the University of Dodoma (UDOM)**.

Do NOT generate vague placeholders, mock functions, or `// TODO` comments. Every component, API route, database query, and UI state must be complete, defensive, and production-ready.

---

## 2. THE REAL-WORLD PROBLEM & ARCHITECTURAL SOLUTION

### A. The Core Problem ("Discovery Friction & Scope Blindness")
On a large university campus like CIVE, critical issues occur every day across **two distinct environments**:
1. **Indoor / Office & Facility Environments:** Lecture halls, computer labs, administrative offices, libraries, and student hostels (e.g., broken projectors, dead Wi-Fi access points, leaking indoor pipes, faulty sockets, broken hostel doors/beds, missing office supplies).
2. **Outdoor / Surrounding Campus Environments:** Roads, walkways, street lighting, drainage systems, uncollected garbage, overgrown bushes, perimeter security, water main bursts outside blocks, and open campus grounds (e.g., dark paths between hostels and lecture blocks at night, broken outdoor water taps, safety hazards around CIVE).

**Why traditional reporting fails:** Students, lecturers, and support staff know **what** the problem is and **where** it is located, but they do NOT know the complex administrative org chart of **which unit** is responsible (`Estates & Works`, `ICT & Lab Support`, `Hostel Warden / Dean of Students`, `Auxiliary Police / Security`, `Environmental/Sanitation Unit`, or `College Administration`). Because of this friction, issues go unreported or get routed to the wrong office.

### B. The Architectural Solution ("Single-Door Smart Routing Engine")
Build a **Single-Door Reporting System** where the reporter NEVER chooses an administrative office or department. Instead, the user interacts with a frictionless **3-Step Guided Interface**:
1. **WHAT happened?** (Visual Category Selection — covering both indoor facilities and outdoor surroundings).
2. **WHERE is it?** (Smart Location Picker — supporting **Indoor Buildings/Rooms**, **Outdoor Campus Zones/Landmarks**, **QR Code scanning** for fixed spots, and **Optional GPS/Pin-Drop** for outdoor surroundings where there are no room numbers).
3. **DETAILS & PRIVACY** (Short description, compressed photo evidence, and an Anonymous Toggle).

Behind the scenes, an **Automated Routing Engine** evaluates `(Category + Location Zone Type)` to route the ticket directly to the exact responsible operational unit, sets an SLA countdown timer, enforces strict privacy rules, and guarantees accountability through a mandatory resolution explanation and a private reporter dispute loop.

---

## 3. PERFORMANCE & LIGHTWEIGHT ENGINEERING RULES (LOW-BANDWIDTH FIRST)
Campus Wi-Fi and mobile data connections experience frequent congestion and high latency. The system MUST load instantaneously (< 1.5 seconds on 3G/4G) and consume minimal data:

1. **Zero Bloat Architecture:**
   - Do NOT install heavy UI component libraries (no Material UI, Ant Design, or Bootstrap JS). Use **Tailwind CSS** (purged in production) and tree-shaken **Lucide SVG icons** only.
   - Keep the initial JavaScript bundle under `150KB` gzipped using route-based code splitting (`React.lazy` / dynamic imports).
2. **Client-Side Image Compression Pipeline:**
   - Raw smartphone photos are 4MB–10MB. Before any image is uploaded to the server, compress and resize it directly in the user's browser using HTML5 `<canvas>` (max width `900px`, WebP/JPEG quality `0.75`, target size `< 180KB`).
3. **Progressive Web App (PWA) & Offline-First Queue:**
   - Configure a lightweight Service Worker to cache static assets (HTML, CSS, JS, icons) so the app shell opens offline or on weak signals.
   - If a user submits a report while offline (e.g., walking near outer campus roads with poor signal), save the payload + compressed image in `IndexedDB` and automatically sync it to the backend once connectivity returns.
4. **Lean API & Database Queries:**
   - Never return base64 images inside JSON lists. Store uploaded images on disk/object storage and return lightweight relative URLs (`/uploads/...`).
   - Enforce cursor or offset pagination (`limit=15`) on all ticket lists.
   - Add composite database indexes on `tickets(assigned_unit, status)`, `tickets(reporter_id, created_at)`, and `routing_rules(category_id, zone_type)`.

---

## 4. UI/UX DESIGN PRINCIPLES & STRICT INTERFACE RULES
Follow established human-computer interaction laws so first-time users need zero training:

1. **Hick's Law (Minimize Cognitive Load):**
   - Present a maximum of **6–8 clear, high-contrast visual category cards** using everyday language (Swahili/English friendly labels), avoiding bureaucratic jargon.
2. **Fitts's Law (Mobile Thumb-Zone Ergonomics):**
   - Over 85% of campus reporters use smartphones. All interactive cards, dropdowns, and primary buttons must have a minimum touch target height of `48px` with at least `8px` spacing.
3. **Dual-Mode Location UX (Indoor vs. Outdoor Surroundings):**
   - **Mode 1 — QR Code Deep-Link (`/report?loc=cive-lab-3`):** Scanning a QR sticker on a lab door, lecture hall, or hostel wall automatically skips the location step and displays a green verified location pill.
   - **Mode 2 — Smart Cascading Selector:** Let users switch smoothly between **"Inside Building / Office"** (`Building` -> `Floor/Room`) and **"Outdoor / Campus Surroundings"** (`Zone/Road/Area` + optional *"Attach Current GPS Coordinates"* button for open outdoor spots like broken streetlights or footpaths).
4. **Jakob's Law & Visual Status Semantics:**
   - Use universally recognized status badges with both color and text/icon (for colorblind accessibility):
     - `SUBMITTED` -> Slate/Blue (`Clock` icon)
     - `IN_PROGRESS` -> Amber/Orange (`Wrench` icon)
     - `RESOLVED` -> Emerald Green (`CheckCircle` icon)
     - `REOPENED` -> Crimson Red (`AlertTriangle` icon — high priority alert for staff)
5. **Defensive UX & Instant Feedback:**
   - Show skeleton loading placeholders instead of blank white screens.
   - Disable submit buttons during network requests to prevent duplicate tickets.
   - Upon submission, immediately display a high-visibility **Tracking Code** (e.g., `CIVE-2026-0108`) with a one-tap copy button.

---

## 5. COMPLETE DATABASE SCHEMA (RELATIONAL / NORMALIZED)
Design the database with the following tables and constraints:

1. **`users` (Campus SSO Identity):**
   - `id` (UUID, PK)
   - `sso_id` (VARCHAR UNIQUE NOT NULL — Student RegNo e.g., `T23-03-04512` or Staff PF Number)
   - `full_name` (VARCHAR NOT NULL)
   - `email` (VARCHAR UNIQUE NOT NULL)
   - `role` (ENUM: `'STUDENT'`, `'STAFF'`, `'UNIT_HANDLER'`, `'ADMIN'`)
   - `department_unit` (ENUM NULLABLE: `'ESTATES'`, `'ICT'`, `'WARDEN'`, `'SECURITY'`, `'ENVIRONMENT'`, `'ADMIN_OFFICE'`)
   - `created_at` (TIMESTAMP)

2. **`categories` (Universal Campus Issues):**
   - `id` (SERIAL, PK)
   - `name` (VARCHAR NOT NULL) — Seed with:
     1. *Water, Plumbing & Drainage* (Indoor & Outdoor pipes/drains)
     2. *Electricity, Lighting & Power* (Room sockets, blackouts, outdoor street lights)
     3. *Internet, Wi-Fi & Lab Equipment* (Computer labs, projectors, routers)
     4. *Buildings, Furniture & Offices* (Doors, windows, desks, AC, office equipment)
     5. *Hostel & Accommodation* (Beds, washrooms, room locks)
     6. *Environment, Sanitation & Grounds* (Garbage, bushes, outdoor cleanliness, roads)
     7. *Security & Emergency Safety* (Theft, suspicious activity, dark unsafe paths, hazards)
   - `icon_name` (VARCHAR)
   - `default_priority` (ENUM: `'LOW'`, `'MEDIUM'`, `'HIGH'`, `'CRITICAL'`)

3. **`locations` (Indoor Facilities + Outdoor Surroundings):**
   - `id` (SERIAL, PK)
   - `qr_code_slug` (VARCHAR UNIQUE NOT NULL — e.g., `'cive-lab-3'`, `'cive-lra-1'`, `'hostel-b-104'`, `'cive-main-gate-road'`, `'cive-admin-block'`)
   - `environment_type` (ENUM: `'INDOOR'`, `'OUTDOOR'`)
   - `zone_type` (ENUM: `'HOSTEL'`, `'LAB'`, `'LECTURE_HALL'`, `'OFFICE'`, `'OUTDOOR_PATH_ROAD'`, `'OUTDOOR_GROUNDS'`)
   - `building_or_zone_name` (VARCHAR NOT NULL — e.g., `'CIVE Admin Block'`, `'Computer Lab Block'`, `'Hostel Block A'`, `'CIVE - Chimwaga Connecting Road'`, `'CIVE Cafeteria Surroundings'`)
   - `specific_spot` (VARCHAR — e.g., `'Principal Office Corridor'`, `'Lab 3'`, `'Room 204'`, `'Near Streetlight Pole #4'`)

4. **`routing_rules` (Dynamic Brain: Category + Zone -> Responsible Unit):**
   - `id` (SERIAL, PK)
   - `category_id` (FK -> `categories.id`)
   - `zone_type` (VARCHAR NOT NULL — matches `locations.zone_type` or `'ANY'`)
   - `assigned_unit` (VARCHAR NOT NULL — `'ESTATES'`, `'ICT'`, `'WARDEN'`, `'SECURITY'`, `'ENVIRONMENT'`, `'ADMIN_OFFICE'`)
   - `sla_hours` (INT DEFAULT 48)
   - `UNIQUE(category_id, zone_type)`

5. **`tickets` (Core Reports):**
   - `id` (UUID, PK)
   - `ticket_code` (VARCHAR UNIQUE NOT NULL — e.g., `'CIVE-2026-0001'`)
   - `reporter_id` (FK -> `users.id` NOT NULL)
   - `is_anonymous` (BOOLEAN DEFAULT FALSE)
   - `category_id` (FK -> `categories.id` NOT NULL)
   - `location_id` (FK -> `locations.id` NOT NULL)
   - `gps_lat` (DECIMAL(10, 7) NULLABLE — for outdoor pin-drops)
   - `gps_lng` (DECIMAL(10, 7) NULLABLE)
   - `custom_spot_note` (VARCHAR(150) NULLABLE — extra landmark detail)
   - `assigned_unit` (VARCHAR NOT NULL)
   - `assigned_staff_id` (FK -> `users.id` NULLABLE)
   - `description` (TEXT NOT NULL)
   - `evidence_url` (TEXT NULLABLE)
Use code with caution.
• status (ENUM: 'SUBMITTED', 'IN_PROGRESS', 'RESOLVED', 'REOPENED', 'CLOSED')
• priority (ENUM: 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL')
• sla_deadline (TIMESTAMP NOT NULL)
• created_at (TIMESTAMP)
• updated_at (TIMESTAMP)
6. ticket_history (Immutable Audit Trail):
	• id (SERIAL, PK)
	• ticket_id (FK -> tickets.id ON DELETE CASCADE)
	• actor_id (FK -> users.id NOT NULL)
	• actor_display_label (VARCHAR NOT NULL — e.g., 'Anonymous Reporter', 'Student (T23-03-...)', 'Estates Officer')
	• action_type (ENUM: 'CREATED', 'STATUS_CHANGED', 'RESOLVED', 'DISPUTED', 'ESCALATED')
	• old_status (VARCHAR NULLABLE)
	• new_status (VARCHAR NOT NULL)
	• note (TEXT NOT NULL)
	• attachment_url (TEXT NULLABLE)
	• created_at (TIMESTAMP)

6. MANDATORY BUSINESS LOGIC, PRIVACY & ACCOUNTABILITY RULES

1. Automated Routing Execution (POST /api/tickets):
	• Fetch zone_type from locations via location_id.
	• Look up routing_rules matching (category_id, zone_type). If no specific rule exists, fallback to (category_id, 'ANY').
	• Seed smart routing rules covering both indoor and outdoor campus life:
		• Internet, Wi-Fi & Lab Equipment + LAB / OFFICE -> ICT
		• Hostel & Accommodation + HOSTEL -> WARDEN
		• Water/Electricity + HOSTEL -> WARDEN (or ESTATES)
		• Water/Electricity + LECTURE_HALL / OFFICE / OUTDOOR_PATH_ROAD -> ESTATES
		• Environment, Sanitation & Grounds + OUTDOOR_GROUNDS / OUTDOOR_PATH_ROAD -> ENVIRONMENT
		• Security & Emergency Safety + ANY -> SECURITY (Auto-upgrade priority = 'CRITICAL', sla_hours = 4)
	• Set sla_deadline = created_at + sla_hours and write the 'CREATED' event to ticket_history.
2. Zero-Leak Anonymity Protection:
	• When ticket.is_anonymous === true, the backend response serializer MUST strip reporter.full_name, reporter.sso_id, and reporter.email before sending data to UNIT_HANDLER or ADMIN endpoints, replacing them with { full_name: "Anonymous Campus User", sso_id: "HIDDEN" }.
	• However, reporter_id remains stored internally so the ticket still appears in the original reporter's "My Reports" dashboard and allows them to dispute resolutions privately.
3. Mandatory Staff Resolution Proof (PATCH /api/tickets/:id/resolve):
	• Only users whose department_unit === ticket.assigned_unit (or ADMIN) can resolve the ticket.
	• The endpoint MUST reject any request where resolution_note is missing or shorter than 15 characters.
	• Optional proof_photo upload is supported so maintenance staff can attach a photo of the fixed pipe/light/equipment.
	• Append a 'RESOLVED' entry to ticket_history.
4. Private Reporter Dispute / Re-open Loop (POST /api/tickets/:id/dispute):
	• If a staff member prematurely marks an issue as RESOLVED when it is still broken, ONLY the original reporter_id sees a "Dispute / Not Resolved" button on their ticket detail view.
	• Other campus users cannot view or access this ticket.
	• Submitting a dispute requires a dispute_reason (min 10 characters), sets status = 'REOPENED', resets sla_deadline for urgent follow-up, and appends a 'DISPUTED' entry to ticket_history while keeping all earlier history intact.
5. SLA Overdue Detection:
	• Include a lightweight helper that marks tickets where NOW() > sla_deadline AND status NOT IN ('RESOLVED', 'CLOSED') as is_overdue: true so unit heads and the College Principal dashboard can spot neglected issues immediately.

7. STEP-BY-STEP IMPLEMENTATION INSTRUCTIONS

Build this system cleanly in sequential phases. Start immediately by asking me to confirm my preferred stack (Recommended: React + Vite + Tailwind CSS for the lightweight PWA frontend, and Node.js + Express + Prisma + SQLite/PostgreSQL for the backend) — or if I reply "Start", immediately execute Phase 1:
• Phase 1 (Project & Database Setup): Initialize the folder structure, database schema, indexes, and a comprehensive CIVE Seed Script containing realistic indoor locations (Labs, Lecture Rooms, Admin Offices, Hostels), outdoor surroundings (Campus Roads, Gates, Streetlights, Grounds), routing rules, and demo accounts (STUDENT, UNIT_HANDLER for Estates/ICT/Warden/Security, and ADMIN).
• Phase 2 (Backend REST API & Security Middleware): Implement SSO mock login (JWT), RBAC guards, Automated Routing Engine, DTO anonymization filter, Multer image upload endpoint, Mandatory Resolution endpoint, and Private Dispute endpoint.
• Phase 3 (Lightweight Mobile-First Frontend): Build:
	1. 3-Step Smart Reporter Wizard (with QR ?loc= auto-fill, Indoor/Outdoor toggle, optional GPS capture, browser-side image compression, and Anonymous switch).
	2. Reporter "My Tickets" Timeline (showing full audit history + the private Dispute modal on RESOLVED tickets).
	3. Unit Handler Operational Queue (filtered by unit, overdue badges, and Mandatory Resolution modal).
	4. Admin / Principal Overview & Routing Rules Editor (allowing admins to update routing rules without touching code).

