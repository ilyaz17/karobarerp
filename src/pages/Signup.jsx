import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth";
import { validateTaxDetails } from "@/lib/validation";

function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  );
}

export default function Signup() {
  const navigate = useNavigate();
  const { user, signup } = useAuth();
  const [values, setValues] = useState({
    companyName: "",
    gstin: "",
    pan: "",
    name: "",
    email: "",
    password: "",
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to="/" replace />;

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setFormError("");
  }

  function validate() {
    const next = validateTaxDetails({ gstin: values.gstin, pan: values.pan });
    if (!values.companyName.trim()) next.companyName = "Company name is required";
    if (!values.name.trim()) next.name = "Your name is required";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
      next.email = "A valid email address is required";
    }
    if (values.password.length < 12 || values.password.length > 128) {
      next.password = "Password must be between 12 and 128 characters";
    }
    return next;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = validate();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setSubmitting(true);
    setFormError("");
    try {
      await signup({
        companyName: values.companyName.trim(),
        gstin: values.gstin.trim().toUpperCase(),
        pan: values.pan.trim().toUpperCase(),
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
      });
      navigate("/", { replace: true });
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  const fieldClass = (field) => (errors[field] ? "border-destructive" : "");

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-xl">Create company account</CardTitle>
          <CardDescription>Set up your company and the first admin user.</CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit} noValidate>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="company">Company name</Label>
              <Input
                id="company"
                value={values.companyName}
                onChange={(e) => update("companyName", e.target.value)}
                className={fieldClass("companyName")}
                aria-invalid={Boolean(errors.companyName)}
              />
              <FieldError id="company-error" message={errors.companyName} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="gstin">GSTIN</Label>
                <Input
                  id="gstin"
                  maxLength={15}
                  placeholder="27AAPFU0939F1ZV"
                  value={values.gstin}
                  onChange={(e) => update("gstin", e.target.value.toUpperCase())}
                  className={fieldClass("gstin")}
                  aria-invalid={Boolean(errors.gstin)}
                  aria-describedby={errors.gstin ? "gstin-error" : undefined}
                />
                <FieldError id="gstin-error" message={errors.gstin} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pan">PAN</Label>
                <Input
                  id="pan"
                  maxLength={10}
                  placeholder="AAPFU0939F"
                  value={values.pan}
                  onChange={(e) => update("pan", e.target.value.toUpperCase())}
                  className={fieldClass("pan")}
                  aria-invalid={Boolean(errors.pan)}
                  aria-describedby={errors.pan ? "pan-error" : undefined}
                />
                <FieldError id="pan-error" message={errors.pan} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="name">Your name</Label>
              <Input
                id="name"
                autoComplete="name"
                value={values.name}
                onChange={(e) => update("name", e.target.value)}
                className={fieldClass("name")}
                aria-invalid={Boolean(errors.name)}
              />
              <FieldError id="name-error" message={errors.name} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={values.email}
                onChange={(e) => update("email", e.target.value)}
                className={fieldClass("email")}
                aria-invalid={Boolean(errors.email)}
              />
              <FieldError id="email-error" message={errors.email} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                value={values.password}
                onChange={(e) => update("password", e.target.value)}
                className={fieldClass("password")}
                aria-invalid={Boolean(errors.password)}
              />
              <FieldError id="password-error" message={errors.password} />
            </div>
            {formError ? (
              <p className="text-sm text-destructive" role="alert">
                {formError}
              </p>
            ) : null}
          </CardContent>
          <CardFooter className="flex-col gap-4">
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Creating account..." : "Create account"}
            </Button>
            <p className="text-sm text-muted-foreground">
              Already registered? <Link to="/login" className="underline">Log in</Link>
            </p>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
