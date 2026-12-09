export type GuidanceReviewStatus = 'draft' | 'approved' | 'revoked';

export interface DoctorCareGuidanceOut {
  guidance_id: string;
  patient_id: string;
  report_id: string | null;
  facility_id: string | null;
  clinician_staff_id: string;
  clinician_name: string;
  clinician_role: 'doctor';
  clinician_approved: boolean;
  approved_recommendation: string;
  medicine_name: string | null;
  prescribed_dosage: string | null;
  prescribed_duration: string | null;
  allergy_review_completed: boolean;
  contraindication_review_completed: boolean;
  prescribed_at: string;
  review_status: GuidanceReviewStatus;
  created_at: string;
  updated_at: string;
}

export interface DoctorCareGuidanceCreateInput {
  patient_id: string;
  report_id?: string | null;
  clinician_approved: boolean;
  approved_recommendation: string;
  medicine_name?: string | null;
  prescribed_dosage?: string | null;
  prescribed_duration?: string | null;
  allergy_review_completed: boolean;
  contraindication_review_completed: boolean;
  review_status?: GuidanceReviewStatus;
}
