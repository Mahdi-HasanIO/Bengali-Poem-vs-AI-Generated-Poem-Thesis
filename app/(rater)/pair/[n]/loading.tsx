export default function PairLoading() {
  return (
    <main className="study-shell study-shell--wide" aria-busy="true" aria-label="Loading poem pair">
      <div className="study-form-column">
        <section className="form-card header-card pair-status-card">
          <div className="skeleton-line skeleton-line--lg" style={{ width: "140px" }} />
          <div className="skeleton-line" style={{ width: "120px" }} />
        </section>
      </div>
      <div className="poems-grid">
        <section className="form-card">
          <div className="skeleton-line" style={{ width: "80px" }} />
          <div className="skeleton-line" style={{ width: "85%", marginTop: "16px" }} />
          <div className="skeleton-line" style={{ width: "72%", marginTop: "10px" }} />
          <div className="skeleton-line" style={{ width: "80%", marginTop: "10px" }} />
          <div className="skeleton-line" style={{ width: "68%", marginTop: "10px" }} />
        </section>
        <section className="form-card">
          <div className="skeleton-line" style={{ width: "80px" }} />
          <div className="skeleton-line" style={{ width: "78%", marginTop: "16px" }} />
          <div className="skeleton-line" style={{ width: "88%", marginTop: "10px" }} />
          <div className="skeleton-line" style={{ width: "70%", marginTop: "10px" }} />
          <div className="skeleton-line" style={{ width: "76%", marginTop: "10px" }} />
        </section>
      </div>
      <div className="study-form-column">
        <section className="form-card">
          <div className="skeleton-line" style={{ width: "50%" }} />
          <div className="skeleton-line" style={{ width: "320px", maxWidth: "100%", height: "44px", marginTop: "12px" }} />
        </section>
      </div>
    </main>
  );
}
