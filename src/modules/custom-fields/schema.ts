export const CUSTOM_FIELD_TYPES = [
  "text",
  "number",
  "boolean",
  "date",
  "select",
] as const;

export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export interface CustomFieldDef {
  key: string;
  labelAr: string;
  labelEn: string;
  type: CustomFieldType;
  required?: boolean;
  options?: readonly string[];
}

export type CustomFieldValues = Record<string, unknown>;

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

function isValidValue(def: CustomFieldDef, value: unknown): boolean {
  switch (def.type) {
    case "text":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "boolean":
      return typeof value === "boolean";
    case "date":
      return typeof value === "string" && !Number.isNaN(Date.parse(value));
    case "select":
      return (
        typeof value === "string" &&
        !!def.options &&
        def.options.includes(value)
      );
  }
}

/**
 * Strict validation against a versioned specialty schema.
 * Unknown keys are rejected so tenants cannot drift into a private shape
 * that breaks reporting later.
 */
export function validateCustomFields(
  defs: readonly CustomFieldDef[],
  values: CustomFieldValues,
): ValidationResult {
  const errors: string[] = [];
  const allowed = new Set(defs.map((d) => d.key));

  for (const key of Object.keys(values)) {
    if (!allowed.has(key)) errors.push(`unknown_field:${key}`);
  }
  for (const def of defs) {
    const value = values[def.key];
    if (value === undefined || value === null || value === "") {
      if (def.required) errors.push(`required:${def.key}`);
      continue;
    }
    if (!isValidValue(def, value)) errors.push(`invalid_value:${def.key}`);
  }
  return { ok: errors.length === 0, errors };
}
