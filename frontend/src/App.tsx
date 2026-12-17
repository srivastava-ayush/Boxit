import { Suspense, lazy, useEffect } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Link,
  Outlet,
  useLocation,
} from "react-router";
import { ReactLenis } from "lenis/react";
import Navbar from "./components/ui/Navbar";
import PageLoader from "./components/ui/PageLoader";
import ErrorBoundary from "./components/ErrorBoundary";
import ProtectedRoute from "./components/ProtectedRoute";
import Home from "./components/pages/Home";
import { useAuthStore } from "./stores/authStore";

// Route-level code splitting keeps TensorFlow.js, Three.js and the auth pages
// out of the initial landing-page bundle.
const Learn = lazy(() => import("./components/pages/Learn"));
const Select = lazy(() => import("./components/pages/Select"));
const Train = lazy(() => import("./components/pages/Train"));
const Login = lazy(() => import("./components/pages/Login"));
const Signup = lazy(() => import("./components/pages/Signup"));
const ProfilePage = lazy(() => import("./components/pages/Profile"));
const Test = lazy(() => import("./components/pages/Test"));
const PasswordReset = lazy(() => import("./components/pages/PasswordReset"));
const ForgotPassword = lazy(() => import("./components/pages/ForgotPassword"));
const VerifyEmail = lazy(() => import("./components/pages/VerifyEmail"));

/** Pages that share the top navigation bar. */
function MarketingLayout() {
  return (
    <>
      <Navbar />
      <Suspense fallback={<PageLoader />}>
        <Outlet />
      </Suspense>
    </>
  );
}

function SmoothScroll() {
  const { pathname } = useLocation();

  // Lenis scroll hijacking fights the training HUD and the test page.
  if (pathname === "/train" || pathname === "/test") return null;

  return <ReactLenis root />;
}

function AppRoutes() {
  const location = useLocation();

  return (
    <ErrorBoundary key={location.pathname}>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route element={<MarketingLayout />}>
            <Route path="/" element={<Home />} />
            <Route path="/learn" element={<Learn />} />
            <Route path="/select" element={<Select />} />
            <Route path="/train" element={<Train />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/reset-password" element={<PasswordReset />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
          </Route>

          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />

          <Route path="/test" element={<Test />} />

          <Route
            path="*"
            element={
              <div className="p-6">
                404 Not Found go to
                <Link className="border p-4 m-4" to="/">
                  Home
                </Link>
              </div>
            }
          />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

function App() {
  const fetchUser = useAuthStore((state) => state.fetchUser);

  useEffect(() => {
    fetchUser();
  }, [fetchUser]);

  return (
    <Router>
      <SmoothScroll />
      <AppRoutes />
    </Router>
  );
}

export default App;
