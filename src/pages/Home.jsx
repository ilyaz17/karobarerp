import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { useAuth } from "@/lib/auth";
import { apiRequest } from "@/lib/api";

export default function Home() {
  const { user } = useAuth();
  const [organization, setOrganization] = useState(null);

  useEffect(() => {
    let active = true;
    apiRequest("/api/organization")
      .then((data) => {
        if (active) setOrganization(data.organization);
      })
      .catch(() => {
        if (active) setOrganization(null);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Welcome, {user?.name}</CardTitle>
          <CardDescription>
            Signed in as {user?.email}
            {user?.role ? ` (${user.role})` : ""}
          </CardDescription>
        </CardHeader>
      </Card>
      {organization ? (
        <Card>
          <CardHeader>
            <CardTitle>Company details</CardTitle>
            <CardDescription>GST and PAN registered at onboarding.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>
              <span className="text-muted-foreground">Company: </span>
              {organization.name}
            </p>
            <p>
              <span className="text-muted-foreground">GSTIN: </span>
              {organization.gstin}
            </p>
            <p>
              <span className="text-muted-foreground">PAN: </span>
              {organization.pan}
            </p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
