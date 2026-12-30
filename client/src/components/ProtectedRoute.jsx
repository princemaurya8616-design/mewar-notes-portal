import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import MewarLoaderScreen from './MewarLoaderScreen.jsx';

/**
 * Enforces route protection using server-authenticated session state.
 * Never trusts client-side URL tampering or mismatched roles.
 */
export default function ProtectedRoute({
  allowedType,
  allowedRoles = [],
  children,
}) {
  const { loading, authenticated, userType, user } = useAuth();

  if (loading) {
    return (
      <MewarLoaderScreen
        title="Aapka data search ho raha hai..."
        subtitle="Mewar University session verify ho raha hai"
      />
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
