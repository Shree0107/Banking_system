export interface Document {
  id: string;
  userId: string;
  documentType: string;
  status: 'pending' | 'verified' | 'rejected';
  originalName?: string;
  verifiedAt?: string;
  qrCodePath?: string;
  failureReason?: string;
  createdAt: string;
}

export interface UploadResponse {
  success: boolean;
  message: string;
  documentId?: string;
  document?: Document;
}
