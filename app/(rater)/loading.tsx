export default function RaterLoading() {
  return (
    <main className="study-shell" aria-busy="true" aria-label="Loading page">
      <section className="form-card header-card">
        <div className="skeleton-line skeleton-line--lg" style={{ width: "55%" }} />
        <div className="skeleton-line" style={{ width: "85%", marginTop: "12px" }} />
        <div className="skeleton-line" style={{ width: "40%", marginTop: "8px" }} />
      </section>
      {[1, 2, 3].map((k) => (
        <section key={k} className="form-card">
          <div className="skeleton-line" style={{ width: "62%" }} />
          <div className="skeleton-line" style={{ width: "100%", height: "38px", marginTop: "12px" }} />
          <div className="skeleton-line" style={{ width: "90%", height: "38px", marginTop: "8px" }} />
        </section>
      ))}
    </main>
  );
}
