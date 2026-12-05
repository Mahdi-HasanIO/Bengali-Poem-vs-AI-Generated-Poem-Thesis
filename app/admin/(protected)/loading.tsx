export default function AdminLoading() {
  return (
    <div className="overview-skeleton" aria-busy="true" aria-label="Loading admin page">
      <section className="form-card header-card">
        <div className="skeleton-line skeleton-line--lg" style={{ width: "180px" }} />
        <div className="skeleton-line" style={{ width: "260px", marginTop: "10px" }} />
        <div className="skeleton-line" style={{ width: "100%", height: "16px", marginTop: "16px" }} />
      </section>
      <div className="overview-charts-grid">
        <section className="form-card">
          <div className="skeleton-line" style={{ width: "60%" }} />
          <div className="skeleton-pie-row">
            <div className="skeleton-pie-circle" />
            <div className="skeleton-legend-col">
              <div className="skeleton-line" style={{ width: "85%" }} />
              <div className="skeleton-line" style={{ width: "70%" }} />
              <div className="skeleton-line" style={{ width: "78%" }} />
            </div>
          </div>
        </section>
        <section className="form-card">
          <div className="skeleton-line" style={{ width: "65%" }} />
          <div className="skeleton-bars-row">
            <div className="skeleton-bar" style={{ height: "45%" }} />
            <div className="skeleton-bar" style={{ height: "75%" }} />
            <div className="skeleton-bar" style={{ height: "90%" }} />
            <div className="skeleton-bar" style={{ height: "60%" }} />
            <div className="skeleton-bar" style={{ height: "35%" }} />
          </div>
        </section>
      </div>
    </div>
  );
}
