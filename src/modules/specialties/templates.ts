import type { CustomFieldDef } from "@/modules/custom-fields/schema";

/**
 * Specialty templates are versioned data, not code branches in core models.
 * The same Appointment/Encounter core serves both specialties below.
 */
export interface SpecialtyTemplate {
  code: string;
  nameAr: string;
  nameEn: string;
  encounterSections: readonly string[];
  cancellationReasons: readonly string[];
  encounterCustomFields: readonly CustomFieldDef[];
  appointmentCustomFields: readonly CustomFieldDef[];
}

export const DENTAL_TEMPLATE: SpecialtyTemplate = {
  code: "DENTAL",
  nameAr: "طب الأسنان",
  nameEn: "Dentistry",
  encounterSections: ["diagnosis", "procedure", "prescription", "imaging"],
  cancellationReasons: [
    "patient_request",
    "doctor_unavailable",
    "emergency",
    "other",
  ],
  encounterCustomFields: [
    { key: "toothNumber", labelAr: "رقم السن", labelEn: "Tooth number", type: "number", required: true },
    {
      key: "painScale",
      labelAr: "شدة الألم",
      labelEn: "Pain scale",
      type: "select",
      required: true,
      options: ["none", "mild", "moderate", "severe"],
    },
  ],
  appointmentCustomFields: [
    { key: "chiefComplaint", labelAr: "الشكوى الرئيسية", labelEn: "Chief complaint", type: "text" },
  ],
};

export const PHYSIOTHERAPY_TEMPLATE: SpecialtyTemplate = {
  code: "PHYSIOTHERAPY",
  nameAr: "العلاج الطبيعي",
  nameEn: "Physiotherapy",
  encounterSections: ["assessment", "session_note", "home_exercise"],
  cancellationReasons: [
    "patient_request",
    "therapist_unavailable",
    "other",
  ],
  encounterCustomFields: [
    {
      key: "rangeOfMotion",
      labelAr: "مدى الحركة",
      labelEn: "Range of motion",
      type: "text",
    },
    {
      key: "sessionNumber",
      labelAr: "رقم الجلسة",
      labelEn: "Session number",
      type: "number",
      required: true,
    },
  ],
  appointmentCustomFields: [
    { key: "referralSource", labelAr: "مصدر الإحالة", labelEn: "Referral source", type: "text" },
  ],
};

export const DERMATOLOGY_TEMPLATE: SpecialtyTemplate = {
  code: "DERMATOLOGY",
  nameAr: "الأمراض الجلدية",
  nameEn: "Dermatology",
  encounterSections: ["assessment", "procedure", "prescription", "imaging"],
  cancellationReasons: ["patient_request", "doctor_unavailable", "other"],
  encounterCustomFields: [
    {
      key: "lesionType",
      labelAr: "نوع الآفة",
      labelEn: "Lesion type",
      type: "select",
      options: ["rash", "mole", "acne", "eczema", "other"],
    },
    {
      key: "durationMonths",
      labelAr: "المدة (أشهر)",
      labelEn: "Duration (months)",
      type: "number",
    },
  ],
  appointmentCustomFields: [
    { key: "chiefComplaint", labelAr: "الشكوى الرئيسية", labelEn: "Chief complaint", type: "text" },
  ],
};

export const GENERAL_PRACTICE_TEMPLATE: SpecialtyTemplate = {
  code: "GENERAL_PRACTICE",
  nameAr: "الطب العام",
  nameEn: "General Practice",
  encounterSections: ["diagnosis", "prescription", "note"],
  cancellationReasons: ["patient_request", "doctor_unavailable", "other"],
  encounterCustomFields: [
    {
      key: "symptomDurationDays",
      labelAr: "مدة الأعراض (أيام)",
      labelEn: "Symptom duration (days)",
      type: "number",
      required: true,
    },
    {
      key: "fever",
      labelAr: "يوجد حرارة",
      labelEn: "Fever present",
      type: "boolean",
    },
  ],
  appointmentCustomFields: [
    { key: "chiefComplaint", labelAr: "الشكوى الرئيسية", labelEn: "Chief complaint", type: "text" },
  ],
};

export const SPECIALTY_TEMPLATES: readonly SpecialtyTemplate[] = [
  DENTAL_TEMPLATE,
  PHYSIOTHERAPY_TEMPLATE,
  DERMATOLOGY_TEMPLATE,
  GENERAL_PRACTICE_TEMPLATE,
];
