import React from 'react';

export default function UniversityCrest({ size = 42 }) {
  return (
    <img
      src="/mewar-logo.png"
      alt="Mewar University Logo"
      style={{
        height: size,
        width: 'auto',
        objectFit: 'contain',
        display: 'block',
        flexShrink: 0,
        borderRadius: 6,
        background: '#ffffff',
        padding: 2,
      }}
    />
  );
}
