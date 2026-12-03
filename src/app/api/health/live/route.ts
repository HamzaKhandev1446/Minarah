/** Process liveness only: deliberately independent of all upstream services. */
export function GET() {
  return Response.json(
    { status: "ok" },
    {
      headers: { "Cache-Control": "no-store" },
    },
  );
}
