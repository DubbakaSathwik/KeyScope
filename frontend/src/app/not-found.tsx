import Link from "next/link";

export default function NotFound() {
  return (
    <main className="app mid">
      <h1>Page not found.</h1>
      <p className="q">There is nothing at this address.</p>
      <p>
        <Link className="text-ink" href="/">
          Go to Keyscope
        </Link>
      </p>
    </main>
  );
}
