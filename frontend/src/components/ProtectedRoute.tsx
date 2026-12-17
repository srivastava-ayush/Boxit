import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { useAuthStore } from "../stores/authStore";
import PageLoader from "./ui/PageLoader";

export default function ProtectedRoute({
  children,
}: {
  children: ReactNode;
}) {
  const user = useAuthStore((state) => state.user);
  const loading = useAuthStore((state) => state.loading);

  if (loading) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}
