import React, { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

/**
 * Enforces route protection by verifying server-authenticated session state.
 * Never trusts client-side URL tampering or mismatched roles.
 */
export default function ProtectedRoute({
  allowedType,
  allowedRoles = [],
  children,
}) {
  const { loading, authenticated, userType, user, refreshSession } = useAuth();

  // Re-verify session with backend when entering a protected route
  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  if (loading) {
    return (
      <div className="mu-spinner-wrap">
        <span>Verifying authenticated session...</span>
      </div>
    );
  }

  if (!authenticated || !user) {
    return (
      <Navigate
        to={allowedType === 'staff' ? '/staff-login' : '/'}
        replace
      />
    );
  }

  if (userType !== allowedType) {
    // Student trying to access staff dashboard -> send back to /student-dashboard
    // Staff trying to access student dashboard -> send to their own staff dashboard
    if (userType === 'student') {
      return <Navigate to="/student-dashboard" replace />;
    }
    if (user.role === 'chief_admin') {
      return <Navigate to="/chief-admin" replace />;
    }
    if (user.role === 'hod') {
      return <Navigate to="/hod-dashboard" replace />;
    }
    if (user.role === 'teacher') {
      return <Navigate to="/teacher-dashboard" replace />;
    }
    return <Navigate to="/" replace />;
  }

  if (
    allowedType === 'staff' &&
    allowedRoles.length > 0 &&
    !allowedRoles.includes(user.role)
  ) {
    // Teacher trying to access HOD/Chief Admin, or HOD trying to access Chief Admin
    if (user.role === 'chief_admin') {
      return <Navigate to="/chief-admin" replace />;
    }
    if (user.role === 'hod') {
      return <Navigate to="/hod-dashboard" replace />;
    }
    if (user.role === 'teacher') {
      return <Navigate to="/teacher-dashboard" replace />;
    }
    return <Navigate to="/staff-login" replace />;
  }

  return children;
}
