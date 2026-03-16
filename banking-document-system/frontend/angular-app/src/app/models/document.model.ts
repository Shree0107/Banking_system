/**
 * Document model — mirrors the PostgreSQL documents table.
 */
export interface Document {
  id: string;
  user_id: string;
  document_type: DocumentType;
  document_path: string;
  original_name?: string;
  status: DocumentStatus;
  verified_at: string | null;
  qr_code_path: string | null;
  failure_reason: string | null;
  created_at: string;
}

export type DocumentStatus = 'pending' | 'processing' | 'verified' | 'rejected';

export type DocumentType =
  | 'passport'
  | 'id_card'
  | 'utility_bill'
  | 'bank_statement'
  | 'cv'
  | 'unknown';

export interface UploadResponse {
  success: boolean;
  documentId: string;
  message: string;
  status: DocumentStatus;
  queued: boolean;
  error?: string;
}

export interface QRResponse {
  success: boolean;
  documentId: string;
  verifiedAt: string;
  qrCode: string;       // base64 data URI
  qrImageUrl: string;
}
