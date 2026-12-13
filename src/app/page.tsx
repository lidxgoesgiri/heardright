// Placeholder until the frontend lands; the API lives under /api.
export default function Home() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 640, margin: "4rem auto", padding: "0 1rem" }}>
      <h1>HeardRight</h1>
      <p>
        Backend is running. Check <a href="/api/health">/api/health</a> or open the sample report at{" "}
        <a href="/api/demo/sample">/api/demo/sample</a>.
      </p>
    </main>
  );
}
