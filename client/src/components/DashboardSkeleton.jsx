import React from 'react';

function HeaderSkeletonBar() {
  return (
    <div className="mu-skel-navbar" aria-hidden="true">
      <div className="mu-skel-navbar-left">
        <span className="mu-skel-line" style={{ width: 38, height: 38, borderRadius: 12 }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span className="mu-skel-line" style={{ width: 150, height: 14 }} />
          <span className="mu-skel-line" style={{ width: 110, height: 10 }} />
        </div>
      </div>
      <div className="mu-skel-navbar-right">
        <span className="mu-skel-line" style={{ width: 78, height: 32, borderRadius: 999 }} />
        <span className="mu-skel-line" style={{ width: 78, height: 32, borderRadius: 999 }} />
      </div>
    </div>
  );
}

export default function DashboardSkeleton({
  variant = 'student',
  withShell = false,
}) {
  if (variant === 'viewer') {
    return (
      <div className="mu-viewer-skel" aria-busy="true" aria-label="Loading file preview">
        <div className="mu-viewer-skel-toolbar">
          <span className="mu-skel-line" style={{ width: 140, height: 14 }} />
          <span className="mu-skel-line" style={{ width: 110, height: 28, borderRadius: 999 }} />
        </div>
        <div className="mu-viewer-skel-sheet">
          <span className="mu-skel-line" style={{ width: '58%', height: 22 }} />
          <span className="mu-skel-line" style={{ width: '92%', height: 13 }} />
          <span className="mu-skel-line" style={{ width: '88%', height: 13 }} />
          <span className="mu-skel-line" style={{ width: '76%', height: 13 }} />
          <span
            className="mu-skel-line"
            style={{ width: '100%', height: 180, borderRadius: 14, marginTop: 8 }}
          />
          <span className="mu-skel-line" style={{ width: '85%', height: 13, marginTop: 6 }} />
          <span className="mu-skel-line" style={{ width: '64%', height: 13 }} />
        </div>
      </div>
    );
  }

  if (variant === 'table') {
    return (
      <div className="mu-skel-table" aria-busy="true" aria-label="Loading records">
        {[1, 2, 3, 4, 5].map((row) => (
          <div key={row} className="mu-skel-table-row">
            <span className="mu-skel-line" style={{ width: '18%', height: 14 }} />
            <span className="mu-skel-line" style={{ width: '26%', height: 14 }} />
            <span className="mu-skel-line" style={{ width: '16%', height: 14 }} />
            <span className="mu-skel-line" style={{ width: '22%', height: 14 }} />
            <span className="mu-skel-line" style={{ width: '12%', height: 24, borderRadius: 8 }} />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'chat') {
    return (
      <div className="mu-feed-skel-wrap" aria-busy="true" aria-label="Loading channel messages">
        <div className="mu-feed-skel-list">
          <div className="mu-feed-skel-card">
            <div className="mu-feed-skel-head">
              <span className="mu-skel-line" style={{ width: 32, height: 32, borderRadius: 10 }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                <span className="mu-skel-line" style={{ width: 150, height: 12 }} />
                <span className="mu-skel-line" style={{ width: 92, height: 10 }} />
              </div>
            </div>
            <span className="mu-skel-line" style={{ width: '92%', height: 12 }} />
            <span className="mu-skel-line" style={{ width: '74%', height: 12 }} />
            <span
              className="mu-skel-line"
              style={{ width: '100%', height: 126, borderRadius: 12, marginTop: 4 }}
            />
          </div>

          <div className="mu-feed-skel-card is-outgoing-skel">
            <div className="mu-feed-skel-head">
              <span className="mu-skel-line" style={{ width: 110, height: 12 }} />
              <span className="mu-skel-line" style={{ width: 64, height: 10 }} />
            </div>
            <span className="mu-skel-line" style={{ width: '88%', height: 12 }} />
            <span className="mu-skel-line" style={{ width: '58%', height: 12 }} />
          </div>

          <div className="mu-feed-skel-card">
            <div className="mu-feed-skel-head">
              <span className="mu-skel-line" style={{ width: 32, height: 32, borderRadius: 10 }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                <span className="mu-skel-line" style={{ width: 168, height: 12 }} />
                <span className="mu-skel-line" style={{ width: 84, height: 10 }} />
              </div>
            </div>
            <span className="mu-skel-line" style={{ width: '86%', height: 48, borderRadius: 12 }} />
            <span className="mu-skel-line" style={{ width: '62%', height: 12 }} />
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'staff') {
    const content = (
      <div className="mu-dash-container mu-skel-wrap" aria-busy="true" aria-label="Loading dashboard">
        <div className="mu-skel-hero" />
        <div className="mu-stats-grid">
          <div className="mu-skel-stat" />
          <div className="mu-skel-stat" />
          <div className="mu-skel-stat" />
          <div className="mu-skel-stat" />
        </div>
        <div className="mu-grid-2">
          <div className="mu-skel-panel" />
          <div className="mu-skel-panel" />
        </div>
      </div>
    );

    if (!withShell) return content;
    return (
      <div className="mu-dash-shell">
        <HeaderSkeletonBar />
        {content}
      </div>
    );
  }

  const studentContent = (
    <div className="mu-dash-container mu-student-float-main" aria-busy="true" aria-label="Loading student notes">
      <div className="mu-student-desktop-grid">
        <aside className="mu-student-sidebar mu-desktop-only" aria-hidden="true">
          <div className="mu-sidebar-card">
            <div className="mu-skel-line" style={{ width: '55%', height: 12 }} />
            <div className="mu-skel-line" style={{ width: '75%', height: 18, marginBottom: 8 }} />
            <div className="mu-skel-pill-row" />
            <div className="mu-skel-pill-row" />
            <div className="mu-skel-pill-row" />
            <div className="mu-skel-pill-row" />
          </div>
        </aside>

        <div className="mu-student-content-col">
          <div className="mu-student-content-inner mu-skel-wrap">
            <div className="mu-skel-hero" />

            <div className="mu-skel-section-head">
              <div className="mu-skel-line" style={{ width: 210, height: 24, borderRadius: 999 }} />
            </div>

            <div className="mu-subject-dir-grid">
              {[1, 2, 3, 4].map((item) => (
                <div key={item} className="mu-skel-subject-card">
                  <div className="mu-skel-subject-head" />
                  <div className="mu-skel-subject-body">
                    <div className="mu-skel-chips">
                      <span className="mu-skel-line" style={{ width: 58, height: 22, borderRadius: 999 }} />
                      <span className="mu-skel-line" style={{ width: 58, height: 22, borderRadius: 999 }} />
                      <span className="mu-skel-line" style={{ width: 58, height: 22, borderRadius: 999 }} />
                    </div>
                    <div className="mu-skel-foot">
                      <span className="mu-skel-line" style={{ width: 130, height: 24, borderRadius: 999 }} />
                      <span className="mu-skel-line" style={{ width: 72, height: 16 }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (!withShell) return studentContent;
  return (
    <div className="mu-dash-shell mu-student-float-shell">
      <HeaderSkeletonBar />
      {studentContent}
    </div>
  );
}
