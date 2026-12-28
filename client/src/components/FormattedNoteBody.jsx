import React from 'react';

function renderInlineBold(text) {
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={idx} style={{ color: 'var(--magenta-800)' }}>
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    )
  );
}

export default function FormattedNoteBody({ content }) {
  const lines = String(content || '').split(/\r?\n/);
  return (
    <div
      style={{
        background: 'var(--surface-soft)',
        padding: '1rem 1.15rem',
        borderRadius: '10px',
        border: '1px solid var(--border)',
        fontSize: '0.92rem',
        lineHeight: 1.65,
      }}
    >
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} style={{ height: '0.5rem' }} />;
        if (trimmed.startsWith('## ')) {
          return (
            <h4
              key={i}
              style={{
                margin: '0.35rem 0 0.5rem',
                color: 'var(--magenta-800)',
                fontSize: '1.05rem',
              }}
            >
              {trimmed.slice(3)}
            </h4>
          );
        }
        if (trimmed.startsWith('- ')) {
          return (
            <div key={i} style={{ paddingLeft: '0.9rem', marginBottom: '0.3rem' }}>
              • {renderInlineBold(trimmed.slice(2))}
            </div>
          );
        }
        return (
          <p key={i} style={{ margin: '0 0 0.45rem' }}>
            {renderInlineBold(trimmed)}
          </p>
        );
      })}
    </div>
  );
}
