import { NavLink, Outlet } from "react-router-dom";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

// Sidebar entries are grouped by module. Only C1 (Org and Auth) exists so far.
const navGroups = [
  { group: "Org and Auth (C1)", items: [{ to: "/", label: "Overview" }] },
];

function Sidebar() {
  return (
    <aside className="hidden w-60 shrink-0 border-r bg-card md:flex md:flex-col">
      <div className="flex h-14 items-center border-b px-4 font-semibold">Karobar ERP</div>
      <nav className="flex-1 space-y-6 p-4">
        {navGroups.map((g) => (
          <div key={g.group}>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{g.group}</p>
            <ul className="space-y-1">
              {g.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end
                    className={({ isActive }) =>
                      cn(
                        "block rounded-md px-3 py-2 text-sm",
                        isActive ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-accent",
                      )
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}

function Topbar() {
  return (
    <header className="flex h-14 items-center justify-between border-b bg-card px-4">
      <span className="font-semibold md:hidden">Karobar ERP</span>
      <span className="hidden text-sm text-muted-foreground md:inline">Company name appears here after onboarding</span>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" asChild>
          <NavLink to="/login">Log in</NavLink>
        </Button>
        <Button size="sm" asChild>
          <NavLink to="/signup">Sign up</NavLink>
        </Button>
      </div>
    </header>
  );
}

export default function AppShell() {
  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
