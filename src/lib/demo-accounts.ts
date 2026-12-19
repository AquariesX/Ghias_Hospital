export const DEMO_ROLE_USERS: Record<
  "ADMIN" | "DOCTOR" | "NURSE" | "RECEPTIONIST",
  { email: string; username: string }
> = {
  ADMIN: { email: "demo.admin@ghias-demo.local", username: "demo_admin" },
  DOCTOR: { email: "demo.doctor@ghias-demo.local", username: "demo_doctor" },
  NURSE: { email: "demo.nurse@ghias-demo.local", username: "demo_nurse" },
  RECEPTIONIST: {
    email: "demo.frontdesk@ghias-demo.local",
    username: "demo_frontdesk",
  },
};
