"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { AdminRole } from "@/lib/auth/admin";

interface NavItem {
  href: string;
  label: string;
  superadminOnly?: boolean;
}

const NAV_ITEMS: readonly NavItem[] = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/coverage", label: "Coverage" },
  { href: "/admin/raters", label: "Raters" },
  { href: "/admin/responses", label: "Responses" },
  { href: "/admin/export", label: "Export" },
  { href: "/admin/settings", label: "Settings" },
  { href: "/admin/admins", label: "Admins", superadminOnly: true },
  { href: "/admin/audit", label: "Audit log" },
];

export function AdminShell({
  email,
  role,
  studyOpen,
  dataIsDemo,
  children,
}: {
  email: string;
  role: AdminRole;
  studyOpen: boolean;
  dataIsDemo: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/admin/session", { method: "DELETE" });
    } finally {
      router.replace("/admin/login");
      router.refresh();
    }
  }

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.superadminOnly || role === "superadmin"
  );

  return (
    <div className="admin-page-shell">
      <header className="admin-topbar">
        <div className="admin-topbar__inner">
          <div className="admin-topbar__left">
            <span className="admin-topbar__title">Bangla Poetry Study Admin</span>
            <span
              className={`admin-badge ${
                studyOpen ? "admin-badge--open" : "admin-badge--closed"
              }`}
            >
              {studyOpen ? "Open" : "Closed"}
            </span>
            {dataIsDemo && (
              <span className="admin-badge admin-badge--demo">Demo data</span>
            )}
          </div>
          <div className="admin-topbar__right">
            <span>
              {email} ({role})
            </span>
            <button
              type="button"
              className="secondary-button"
              onClick={handleSignOut}
              disabled={signingOut}
            >
              {signingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        </div>
      </header>

      <div className="admin-body">
        <nav className="admin-nav" aria-label="Admin navigation">
          {visibleItems.map((item) => {
            const isActive =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`admin-nav__link ${
                  isActive ? "admin-nav__link--active" : ""
                }`}
                aria-current={isActive ? "page" : undefined}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <main className="admin-main">{children}</main>
      </div>
    </div>
  );
}
