import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="eyebrow">404</p>
      <h1 className="mt-2 text-2xl font-bold text-navy-950">Page not found</h1>
      <p className="mt-2 max-w-sm text-zinc-600">This page doesn&apos;t exist, or you don&apos;t have access to it.</p>
      <Link href="/" className="mt-6 font-semibold text-navy-700 hover:underline">Go home</Link>
    </div>
  );
}
