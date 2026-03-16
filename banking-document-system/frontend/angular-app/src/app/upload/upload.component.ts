/**
 * UploadComponent — Angular 17 Standalone Component
 *
 * Features:
 *  - File picker + drag-and-drop
 *  - Client-side validation: PDF/PNG/JPG, max 5MB
 *  - Document type selector
 *  - Upload with progress feedback
 *  - Status polling (every 3 seconds)
 *  - QR code display on verification success
 *  - Failure reason display on rejection
 *  - History table of all submissions
 */
import {
  Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClientModule } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { DocumentService } from '../services/document.service';
import { Document, DocumentType } from '../models/document.model';

@Component({
  selector: 'app-upload',
  standalone: true,
  imports: [CommonModule, FormsModule, HttpClientModule],
  templateUrl: './upload.component.html',
  styleUrls: ['./upload.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UploadComponent implements OnInit, OnDestroy {
  // ── Form state ──────────────────────────────────────────────
  selectedFile: File | null = null;
  userId = `USER${Math.floor(1000 + Math.random() * 9000)}`;
  documentType: DocumentType = 'passport';
  isDragging = false;

  // ── UI state ────────────────────────────────────────────────
  stage: 'idle' | 'selected' | 'uploading' | 'processing' | 'verified' | 'rejected' = 'idle';
  statusMessage = '';
  errorMessage = '';

  // ── Result data ─────────────────────────────────────────────
  currentDocumentId: string | null = null;
  currentDocument: Document | null = null;
  qrCodeBase64 = '';
  documents: Document[] = [];

  // ── Config ──────────────────────────────────────────────────
  readonly ALLOWED_TYPES = ['application/pdf', 'image/png', 'image/jpeg'];
  readonly MAX_SIZE_MB = 5;
  readonly DOCUMENT_TYPES: { value: DocumentType; label: string }[] = [
    { value: 'passport',       label: '🛂 Passport' },
    { value: 'id_card',        label: '🪪 National ID Card' },
    { value: 'utility_bill',   label: '💡 Utility Bill' },
    { value: 'bank_statement', label: '🏦 Bank Statement' },
    { value: 'cv',             label: '📄 CV / Resume' },
  ];

  private pollSub?: Subscription;

  constructor(
    private docService: DocumentService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadHistory();
  }

  ngOnDestroy(): void {
    this.pollSub?.unsubscribe();
  }

  // ── File selection ──────────────────────────────────────────
  onFileInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files?.[0]) this.processFile(input.files[0]);
  }

  onDragOver(e: DragEvent): void { e.preventDefault(); this.isDragging = true; }
  onDragLeave(): void             { this.isDragging = false; }
  onDrop(e: DragEvent): void {
    e.preventDefault();
    this.isDragging = false;
    const file = e.dataTransfer?.files[0];
    if (file) this.processFile(file);
  }

  private processFile(file: File): void {
    this.errorMessage = '';
    this.qrCodeBase64 = '';

    if (!this.ALLOWED_TYPES.includes(file.type)) {
      this.errorMessage = 'Invalid file type. Please upload a PDF, PNG, or JPG.';
      return;
    }
    if (file.size > this.MAX_SIZE_MB * 1024 * 1024) {
      this.errorMessage = `File is too large (${(file.size / 1024 / 1024).toFixed(1)}MB). Max is ${this.MAX_SIZE_MB}MB.`;
      return;
    }

    this.selectedFile = file;
    this.stage = 'selected';
    this.statusMessage = `Ready: ${file.name} (${(file.size / 1024).toFixed(0)}KB)`;
    this.cdr.markForCheck();
  }

  // ── Upload ───────────────────────────────────────────────────
  upload(): void {
    if (!this.selectedFile) return;

    this.stage = 'uploading';
    this.statusMessage = 'Uploading document…';
    this.pollSub?.unsubscribe();

    this.docService.upload(this.selectedFile, this.userId, this.documentType).subscribe({
      next: (res) => {
        if (!res.success) {
          this.setError(res.error || 'Upload failed');
          return;
        }
        this.currentDocumentId = res.documentId;
        this.stage = 'processing';
        this.statusMessage = 'Document uploaded. Waiting for OCR & verification…';
        this.cdr.markForCheck();
        this.startPolling(res.documentId);
      },
      error: (err) => this.setError(err.message),
    });
  }

  // ── Polling ──────────────────────────────────────────────────
  private startPolling(id: string): void {
    this.pollSub = this.docService.pollDocumentStatus(id).subscribe({
      next: (doc) => {
        this.currentDocument = doc;

        if (doc.status === 'verified') {
          this.stage = 'verified';
          this.statusMessage = 'Document verified successfully!';
          this.loadQRCode(id);
          this.loadHistory();
        } else if (doc.status === 'rejected') {
          this.stage = 'rejected';
          this.errorMessage = doc.failure_reason || 'Verification failed. Please re-upload a valid document.';
          this.loadHistory();
        } else {
          this.statusMessage = `Processing… (${doc.status})`;
        }

        this.cdr.markForCheck();
      },
      error: (err) => this.setError(err.message),
    });
  }

  // ── QR code ─────────────────────────────────────────────────
  private loadQRCode(id: string): void {
    this.docService.getQRCode(id).subscribe({
      next: (res) => {
        this.qrCodeBase64 = res.qrCode;
        this.cdr.markForCheck();
      },
      error: () => {}, // QR might not be ready yet — non-fatal
    });
  }

  // ── History ──────────────────────────────────────────────────
  loadHistory(): void {
    this.docService.listDocuments().subscribe({
      next: (docs) => { this.documents = docs; this.cdr.markForCheck(); },
      error: () => {},
    });
  }

  // ── Reset ────────────────────────────────────────────────────
  reset(): void {
    this.selectedFile = null;
    this.stage = 'idle';
    this.statusMessage = '';
    this.errorMessage = '';
    this.qrCodeBase64 = '';
    this.currentDocumentId = null;
    this.currentDocument = null;
    this.pollSub?.unsubscribe();
    this.cdr.markForCheck();
  }

  // ── Helpers ──────────────────────────────────────────────────
  private setError(msg: string): void {
    this.stage = 'rejected';
    this.errorMessage = msg;
    this.cdr.markForCheck();
  }

  getStatusBadgeClass(status: string): string {
    return {
      pending:    'badge-gray',
      processing: 'badge-blue',
      verified:   'badge-green',
      rejected:   'badge-red',
    }[status] || 'badge-gray';
  }
}
