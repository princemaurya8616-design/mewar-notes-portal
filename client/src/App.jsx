import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import OfflineIndicator from './components/OfflineIndicator.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { UploadProvider } from './context/UploadContext.jsx';
import ChiefAdminDashboard from './pages/ChiefAdminDashboard.jsx';
import HodDashboard from './pages/HodDashboard.jsx';
import StaffLoginPage from './pages/StaffLoginPage.jsx';
import StudentDashboard from './pages/StudentDashboard.jsx';
import StudentLoginPage from './pages/StudentLoginPage.jsx';
import TeacherDashboard from './pages/TeacherDashboard.jsx';

export default function App() {
  return (
    <AuthProvider>
      <UploadProvider>
        <OfflineIndicator />
        <BrowserRouter>
        <Routes>
          {/* Default Public Homepage — Student Login Only */}
          <Route path="/" element={<StudentLoginPage />} />

          {/* Dedicated Staff Login (Chief Admin, HOD, Teacher) */}
          <Route path="/staff-login" element={<StaffLoginPage />} />

          {/* Protected Student Dashboard */}
          <Route
            path="/student-dashboard"
            element={
              <ProtectedRoute allowedType="student">
                <StudentDashboard />
              </ProtectedRoute>
            }
          />

          {/* Protected Chief Admin Dashboard */}
          <Route
            path="/chief-admin"
            element={
              <ProtectedRoute
                allowedType="staff"
                allowedRoles={['chief_admin']}
              >
                <ChiefAdminDashboard />
              </ProtectedRoute>
            }
          />

          {/* Protected HOD Dashboard */}
          <Route
            path="/hod-dashboard"
            element={
              <ProtectedRoute allowedType="staff" allowedRoles={['hod']}>
                <HodDashboard />
              </ProtectedRoute>
            }
          />

          {/* Protected Teacher Dashboard */}
          <Route
            path="/teacher-dashboard"
            element={
              <ProtectedRoute allowedType="staff" allowedRoles={['teacher']}>
                <TeacherDashboard />
              </ProtectedRoute>
            }
          />

          {/* Fallback to Default Student Homepage */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
      </UploadProvider>
    </AuthProvider>
  );
}
