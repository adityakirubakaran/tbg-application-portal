import { ClipboardList, Download, FileText, LayoutDashboard, ListOrdered, ScrollText, Settings, Users, UserCog } from "lucide-react";
import { StaffShell, type NavItem } from "@/components/shell/StaffShell";
import { requireRole } from "@/lib/auth/dal";

const nav: NavItem[] = [
  { href: "/admin", label: "Overview", exact: true, icon: <LayoutDashboard /> },
  { href: "/admin/forms", label: "Forms", icon: <FileText /> },
  { href: "/admin/ranking", label: "Overall ranking", icon: <ListOrdered /> },
  { href: "/admin/applicants", label: "Applicants", icon: <Users /> },
  { href: "/admin/assignments", label: "Review progress", icon: <ClipboardList /> },
  { href: "/admin/users", label: "Team & roles", icon: <UserCog /> },
  { href: "/admin/export", label: "Email export", icon: <Download /> },
  { href: "/admin/settings", label: "Settings", icon: <Settings /> },
  { href: "/admin/audit", label: "Audit log", icon: <ScrollText /> },
];

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requireRole("ADMIN");
  return (
    <StaffShell user={user} nav={nav}>
      {children}
    </StaffShell>
  );
}
