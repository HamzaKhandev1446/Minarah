"use client";
import Link from "next/link";
export default function AdminError({ reset }: { reset: () => void }) {
  return <main id="main" className="detail-shell">
    <h1>Mosque administration is unavailable</h1>
    <p>We could not load or confirm this operation. If you just saved or published, check the latest timetable and history before submitting again.</p>
    <div className="actions"><button type="button" className="button" onClick={reset}>Try loading again</button><Link href="/admin">My mosques</Link><Link href="/auth/login">Sign in</Link></div>
  </main>;
}
