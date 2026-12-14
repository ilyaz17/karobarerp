import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <div className="mx-auto max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle>Welcome to Karobar ERP</CardTitle>
          <CardDescription>No company is set up yet. Next steps will appear here.</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Button asChild>
            <a href="/signup">Create company account</a>
          </Button>
          <Button variant="secondary" asChild>
            <a href="/login">Log in</a>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
