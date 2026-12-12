# BD Train Tracker

Role-based train schedule and information system for Bangladesh Railway (CSE 3292 project).

**Stack:** Node.js + Express (REST API), PostgreSQL, plain HTML/JS frontend, JWT + bcrypt, role-based access control.

## Data
Real Bangladesh Railway intercity timetable: 120 train services (60 trains x 2 directions), 26 stations, with origin departure, destination arrival and weekly off day. Source: official Bangladesh Railway intercity lists (Eastern and Western zone). Mail, commuter, local and international trains are not included.

## Features (MVP)
- Train search (from / to) with departure, arrival, duration
- Train details: intermediate stops + platform ("Not announced" until a Station Master updates it)
- Login / register with roles: Passenger, Station Master, Data Manager, Admin
- Station Master updates platform only for the assigned station (who + when recorded)
- Data Manager submits a timetable, Admin approves/rejects before it becomes public
- Audit log for important actions
- Portal UI (Tailwind, needs internet for the CDN): passenger search cards, route modal, staff/admin workspace, login/register
- Subscribe + platform-change alerts (stored in the browser; weather tab is demo data, live weather API is later work)

## Run (Windows)
1. Install Node.js, PostgreSQL 19.
2. Double-click `setup.bat` (one time)
3. Double-click `start.bat`, then open http://localhost:3000

## Demo users (password: `123456`)
| Email | Role |
|---|---|
| admin@test.com | Admin |
| sm@test.com | Station Master (Dhaka) |
| dm@test.com | Data Manager |
| p@test.com | Passenger |

## Folders
- `database/` schema.sql, seed.sql
- `backend/` Express API
- `frontend/` index.html (main portal), simple.html (old plain version)
