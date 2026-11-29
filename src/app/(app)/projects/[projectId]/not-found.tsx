import Link from "next/link";

export default function ProjectNotFound() {
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-semibold">Project not found</h1>
      <p className="text-slate-600">It doesn&apos;t exist, or you haven&apos;t been added to it.</p>
      <Link href="/projects" className="text-teal-700 underline">
        Back to projects
      </Link>
    </div>
  );
}
