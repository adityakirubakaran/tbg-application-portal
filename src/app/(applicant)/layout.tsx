import { ApplicantHeader } from "@/components/shell/ApplicantHeader";
import { getCurrentUser } from "@/lib/auth/dal";

export default async function ApplicantLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <div className="flex min-h-screen flex-col">
      <ApplicantHeader user={user} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">{children}</main>
      <footer className="border-t border-zinc-200 py-6 text-center text-xs text-zinc-500">
        The Berkeley Group · UC Berkeley · Questions? Email <a className="font-semibold text-navy-700" href="mailto:recruitment@theberkeleygroup.org">recruitment@theberkeleygroup.org</a>
      </footer>
    </div>
  );
}
