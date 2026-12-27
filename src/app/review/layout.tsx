import { ClipboardCheck } from "lucide-react";
import { StaffShell, type NavItem } from "@/components/shell/StaffShell";
import { requireRole } from "@/lib/auth/dal";

const nav: NavItem[] = [{ href: "/review", label: "My review queue", icon: <ClipboardCheck /> }];

export default async function ReviewLayout({ children }: LayoutProps<"/review">) {
  const user = await requireRole("REVIEWER");
  return (
    <StaffShell user={user} nav={nav}>
      {children}
    </StaffShell>
  );
}
