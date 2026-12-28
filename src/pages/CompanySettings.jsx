import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
import { validateTaxDetails } from "@/lib/validation";

function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  );
}

export default function CompanySettings() {
  const [organization, setOrganization] = useState(null);
  const [canEdit, setCanEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [values, setValues] = useState({ gstin: "", pan: "" });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest("/api/organization")
      .then((data) => {
        if (!active) return;
        setOrganization(data.organization);
        setCanEdit(Boolean(data.canEditTaxDetails));
        setValues({ gstin: data.organization.gstin, pan: data.organization.pan });
      })
      .catch((error) => {
        if (active) setLoadError(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setFormError("");
    setSavedMessage("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = validateTaxDetails({ gstin: values.gstin, pan: values.pan });
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setSubmitting(true);
    setFormError("");
    setSavedMessage("");
    try {
      const data = await apiRequest("/api/organization", {
        method: "PATCH",
        body: { gstin: values.gstin.trim().toUpperCase(), pan: values.pan.trim().toUpperCase() },
      });
      setOrganization(data.organization);
      setValues({ gstin: data.organization.gstin, pan: data.organization.pan });
      setSavedMessage("Company details saved.");
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  const fieldClass = (field) => (errors[field] ? "border-destructive" : "");

  if (loading) {
    return <p className="mx-auto max-w-2xl text-sm text-muted-foreground">Loading company settings...</p>;
  }

  if (loadError) {
    return (
      <p className="mx-auto max-w-2xl text-sm text-destructive" role="alert">
        {loadError}
      </p>
    );
  }

  if (!organization) return null;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Company settings</CardTitle>
          <CardDescription>
            {canEdit
              ? "Edit your company GSTIN and PAN. Every change is recorded in the audit log."
              : "GSTIN and PAN for your company. Only an organization admin can change these."}
          </CardDescription>
        </CardHeader>
        {canEdit ? (
          <form onSubmit={handleSubmit} noValidate>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="company-name">Company name</Label>
                <Input id="company-name" value={organization.name} readOnly disabled />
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
              {formError ? (
                <p className="text-sm text-destructive" role="alert">
                  {formError}
                </p>
              ) : null}
              {savedMessage ? (
                <p className="text-sm text-muted-foreground" role="status">
                  {savedMessage}
                </p>
              ) : null}
            </CardContent>
            <CardFooter>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save changes"}
              </Button>
            </CardFooter>
          </form>
        ) : (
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
        )}
      </Card>
    </div>
  );
}
