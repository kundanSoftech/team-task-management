# Task Management for Hospitality

A task management system built for hotels, resorts, restaurants and other hospitality businesses. It helps teams across departments (housekeeping, front desk, maintenance, food & beverage, and management) assign, track and complete daily work so guests get a smooth, consistent experience.

---

## Why This Project

Hospitality runs on hundreds of small tasks every day: rooms to clean, requests to answer, repairs to fix, events to set up. When these live in paper logs, group chats or someone's memory, things get missed and guests notice. This project brings every task into one place, with clear owners, deadlines and status.

## Key Features

### Task Management
- Create, assign and prioritize tasks (Low, Medium, High, Urgent)
- Set due dates and times, and recurring tasks (daily, weekly, monthly)
- Track status: **To Do → In Progress → Done → Verified**
- Attach notes, checklists and photos (for example, proof of a completed repair)

### Department Workflows
| Department | Example Tasks |
|---|---|
| Housekeeping | Room cleaning, turndown service, linen changes, inspections |
| Front Desk | Check-in / check-out prep, guest requests, wake-up calls |
| Maintenance | Repairs, preventive maintenance, safety checks |
| Food & Beverage | Kitchen prep, restaurant setup, room service orders |
| Events | Banquet setup, AV checks, teardown |
| Management | Audits, shift handovers, staff scheduling |

### Room & Guest Requests
- Link tasks to room numbers and room status (Vacant, Occupied, Dirty, Clean, Inspected, Out of Order)
- Log guest requests (extra towels, late checkout, special amenities) and route them to the right team
- Track response and completion time for each request

### Staff & Shifts
- Role-based access: Admin, Manager, Supervisor, Staff
- Shift-based task assignment and shift handover notes
- Workload view so supervisors can balance tasks across the team

### Notifications
- Real-time alerts for new, overdue and urgent tasks
- Escalation to a supervisor when a task passes its deadline

### Reports & Analytics
- Task completion rates by department, staff member and shift
- Average response time for guest requests
- Maintenance history per room or asset
- Exportable reports (CSV / PDF)

## User Roles

| Role | Permissions |
|---|---|
| **Admin** | Manage properties, departments, users and settings |
| **Manager** | View all departments, reports and analytics; create and assign tasks |
| **Supervisor** | Assign tasks within their department, verify completed work |
| **Staff** | View and update their own assigned tasks |

## Example Workflow

1. A guest calls the front desk asking for extra pillows in **Room 304**.
2. The front desk agent creates a **Guest Request** task and assigns it to Housekeeping.
3. The housekeeping attendant on shift gets a notification and marks it **In Progress**.
4. Once delivered, the attendant marks it **Done**.
5. The supervisor reviews and marks it **Verified**; the response time is logged for reporting.

## Suggested Tech Stack

> The stack below is a starting point and can be changed to fit the team.

- **Frontend:** React / Next.js with Tailwind CSS
- **Backend:** Node.js (Express or NestJS)
- **Database:** PostgreSQL (or Supabase)
- **Authentication:** Role-based auth (JWT or Supabase Auth)
- **Real-time:** WebSockets / Supabase Realtime for live task updates
- **Mobile:** Responsive web app, optional React Native app for staff on the floor

## Getting Started

```bash
# Clone the repository
git clone <repository-url>
cd task-management

# Install dependencies
npm install

# Set up environment variables
cp .env.example .env

# Start the development server
npm run dev
```

## Roadmap

- [ ] Core task creation, assignment and status tracking
- [ ] Department and role management
- [ ] Room status board
- [ ] Guest request module
- [ ] Notifications and escalations
- [ ] Reports and analytics dashboard
- [ ] Mobile app for staff
- [ ] Multi-property support
- [ ] Integration with Property Management Systems (PMS)

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/your-feature`
3. Commit your changes: `git commit -m "Add your feature"`
4. Push to the branch: `git push origin feature/your-feature`
5. Open a pull request

## License

This project is licensed under the MIT License.
