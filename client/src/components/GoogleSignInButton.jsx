import React from 'react';

export function GoogleSignInButton({
  onClick,
  loading = false,
  label = 'Continue with Google',
  loadingLabel = 'Signing in with Google...',
  style = {}
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.65rem',
        width: '100%',
        background: '#FFFFFF',
        color: '#202020',
        border: '1px solid #dcd7ce',
        padding: '0.78rem 1rem',
        borderRadius: '8px',
        fontWeight: 600,
        fontSize: '0.88rem',
        cursor: loading ? 'wait' : 'pointer',
        boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
        ...style
      }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.13H1.03v3.14C3.04 21.15 7.21 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.03 14.02A7.18 7.18 0 0 1 4.65 12c0-.7.12-1.39.38-2.02V6.84H1.03A11.97 11.97 0 0 0 0 12c0 1.93.46 3.76 1.03 5.16l4-3.14Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.15 15.3 0 12 0 7.21 0 3.04 2.85 1.03 6.84l4 3.14C6.01 6.94 8.76 4.75 12 4.75Z"
        />
      </svg>
      <span>{loading ? loadingLabel : label}</span>
    </button>
  );
}
