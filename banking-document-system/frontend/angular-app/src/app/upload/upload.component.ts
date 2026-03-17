import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DocumentService } from '../services/document.service';
import { Document, UploadResponse } from '../models/document.model';

@Component({
  selector: 'app-upload',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="upload-page">

      <!-- Upload Card -->
      <div class="card upload-card">
        <div class="card-header">
          <h2>📄 Upload Document for Verification</h2>
          <p>Supported: Passport, National ID, Utility Bill, Bank Statement</p>
        </div>
        <div class="card-body">
          <div class="form-row">
            <div class="form-group">
              <label>User ID</label>
              <input type="text" [(ngModel)]="userId" placeholder="e.g. user123" class="input" />
            </div>
            <div class="form-group">
              <label>Document Type</label>
              <select [(ngModel)]="documentType" class="input">
                <option value="passport">Passport</option>
                <option value="id_card">National ID Card</option>
                <option value="utility_bill">Utility Bill</option>
                <option value="bank_statement">Bank Statement</option>
                <option value="drivers_license">Driver's License</option>
              </select>
            </div>
          </div>

          <div class="dropzone"
               [class.dragover]="isDragging"
               (dragover)="onDragOver($event)"
               (dragleave)="isDragging = false"
               (drop)="onDrop($event)"
               (click)="fileInput.click()">
            <input #fileInput type="file" accept="image/*,.pdf" (change)="onFileSelected($event)" style="display:none" />
            <div *ngIf="!selectedFile" class="dropzone-placeholder">
              <div class="dropzone-icon">📁</div>
              <p>Drag & drop a file here, or <span class="link">click to browse</span></p>
              <small>Images or PDF, max 10MB</small>
            </div>
            <div *ngIf="selectedFile" class="dropzone-file">
              <div class="file-icon">✅</div>
              <div>
                <strong>{{ selectedFile.name }}</strong>
                <br><small>{{ formatSize(selectedFile.size) }}</small>
              </div>
            </div>
          </div>

          <button class="btn-primary" (click)="uploadDocument()" [disabled]="!selectedFile || !userId || isUploading">
            <span *ngIf="!isUploading">🚀 Verify Document</span>
            <span *ngIf="isUploading">⏳ Uploading...</span>
          </button>

          <div *ngIf="errorMessage" class="alert alert-error">⚠️ {{ errorMessage }}</div>
          <div *ngIf="successMessage" class="alert alert-success">✅ {{ successMessage }}</div>
        </div>
      </div>

      <!-- Status Tracker -->
      <div *ngIf="uploadedDocId" class="card status-card">
        <div class="card-header">
          <h2>🔍 Verification Status</h2>
          <button class="btn-secondary" (click)="checkStatus()">↻ Refresh</button>
        </div>
        <div class="card-body">
          <div class="doc-id">Document ID: <code>{{ uploadedDocId }}</code></div>
          <div *ngIf="documentStatus" class="status-track">
            <div class="step" [class.active]="true" [class.done]="true">
              <div class="step-dot">✓</div>
              <div>Uploaded</div>
            </div>
            <div class="step-line"></div>
            <div class="step" [class.active]="documentStatus.status !== 'pending'" [class.done]="documentStatus.status !== 'pending'">
              <div class="step-dot">{{ documentStatus.status !== 'pending' ? '✓' : '2' }}</div>
              <div>OCR Processing</div>
            </div>
            <div class="step-line"></div>
            <div class="step"
                 [class.active]="documentStatus.status === 'verified' || documentStatus.status === 'rejected'"
                 [class.done]="documentStatus.status === 'verified'"
                 [class.failed]="documentStatus.status === 'rejected'">
              <div class="step-dot">{{ documentStatus.status === 'verified' ? '✓' : documentStatus.status === 'rejected' ? '✗' : '3' }}</div>
              <div>Verification</div>
            </div>
            <div class="step-line"></div>
            <div class="step" [class.active]="documentStatus.status === 'verified'" [class.done]="documentStatus.status === 'verified'">
              <div class="step-dot">{{ documentStatus.status === 'verified' ? '✓' : '4' }}</div>
              <div>QR Certificate</div>
            </div>
          </div>
          <div *ngIf="documentStatus" class="status-badge-wrap">
            <span class="status-badge" [class]="'status-' + documentStatus.status">
              {{ documentStatus.status | uppercase }}
            </span>
            <span *ngIf="documentStatus.failureReason" class="failure-reason">
              Reason: {{ documentStatus.failureReason }}
            </span>
          </div>
        </div>
      </div>

      <!-- Documents Table -->
      <div class="card table-card">
        <div class="card-header">
          <h2>📋 Recent Documents</h2>
          <button class="btn-secondary" (click)="loadDocuments()">↻ Refresh</button>
        </div>
        <div class="card-body">
          <div *ngIf="documents.length === 0" class="empty-state">
            No documents yet. Upload your first document above.
          </div>
          <table *ngIf="documents.length > 0" class="doc-table">
            <thead>
              <tr>
                <th>Document ID</th>
                <th>Type</th>
                <th>File Name</th>
                <th>Status</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let doc of documents">
                <td><code>{{ doc.id.substring(0, 8) }}...</code></td>
                <td>{{ doc.documentType }}</td>
                <td>{{ doc.originalName || '—' }}</td>
                <td>
                  <span class="status-badge" [class]="'status-' + doc.status">
                    {{ doc.status | uppercase }}
                  </span>
                </td>
                <td>{{ doc.createdAt | date:'short' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

    </div>
  `,
  styles: [`
    .upload-page { display: flex; flex-direction: column; gap: 24px; }
    .card { background: white; border-radius: 12px; box-shadow: 0 2px 12px rgba(0,0,0,0.08); overflow: hidden; }
    .card-header { padding: 20px 24px 16px; border-bottom: 1px solid #f0f0f0; display: flex; align-items: center; justify-content: space-between; }
    .card-header h2 { font-size: 16px; color: #1a237e; margin: 0; }
    .card-header p { font-size: 13px; color: #888; margin: 4px 0 0; }
    .card-body { padding: 24px; }
    .form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; }
    .form-group { display: flex; flex-direction: column; gap: 6px; }
    .form-group label { font-size: 13px; font-weight: 500; color: #555; }
    .input { padding: 10px 14px; border: 1.5px solid #e0e0e0; border-radius: 8px; font-size: 14px; outline: none; transition: border 0.2s; }
    .input:focus { border-color: #1a237e; }
    .dropzone { border: 2px dashed #c5cae9; border-radius: 10px; padding: 32px; text-align: center; cursor: pointer; transition: all 0.2s; margin-bottom: 20px; }
    .dropzone:hover, .dropzone.dragover { border-color: #1a237e; background: #e8eaf6; }
    .dropzone-icon, .file-icon { font-size: 36px; margin-bottom: 8px; }
    .dropzone-placeholder p { color: #555; margin-bottom: 4px; }
    .dropzone-placeholder small { color: #aaa; font-size: 12px; }
    .link { color: #1a237e; font-weight: 500; }
    .dropzone-file { display: flex; align-items: center; gap: 16px; justify-content: center; }
    .btn-primary { width: 100%; padding: 14px; background: #1a237e; color: white; border: none; border-radius: 8px; font-size: 15px; font-weight: 600; transition: background 0.2s; }
    .btn-primary:hover:not(:disabled) { background: #283593; }
    .btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn-secondary { padding: 8px 16px; background: #e8eaf6; color: #1a237e; border: none; border-radius: 6px; font-size: 13px; font-weight: 500; transition: background 0.2s; }
    .btn-secondary:hover { background: #c5cae9; }
    .alert { padding: 12px 16px; border-radius: 8px; margin-top: 16px; font-size: 14px; }
    .alert-error { background: #ffebee; color: #c62828; }
    .alert-success { background: #e8f5e9; color: #2e7d32; }
    .doc-id { font-size: 13px; color: #666; margin-bottom: 20px; }
    .doc-id code { background: #f5f5f5; padding: 2px 8px; border-radius: 4px; }
    .status-track { display: flex; align-items: center; margin-bottom: 20px; }
    .step { display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 12px; color: #bbb; }
    .step.active { color: #1a237e; }
    .step.done { color: #2e7d32; }
    .step.failed { color: #c62828; }
    .step-dot { width: 32px; height: 32px; border-radius: 50%; border: 2px solid #e0e0e0; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 600; }
    .step.active .step-dot { border-color: #1a237e; color: #1a237e; }
    .step.done .step-dot { border-color: #2e7d32; background: #e8f5e9; color: #2e7d32; }
    .step.failed .step-dot { border-color: #c62828; background: #ffebee; color: #c62828; }
    .step-line { flex: 1; height: 2px; background: #e0e0e0; margin: 0 4px; margin-bottom: 18px; }
    .status-badge-wrap { display: flex; align-items: center; gap: 12px; }
    .status-badge { padding: 4px 14px; border-radius: 20px; font-size: 12px; font-weight: 600; }
    .status-pending { background: #fff3e0; color: #e65100; }
    .status-verified { background: #e8f5e9; color: #2e7d32; }
    .status-rejected { background: #ffebee; color: #c62828; }
    .failure-reason { font-size: 13px; color: #c62828; }
    .doc-table { width: 100%; border-collapse: collapse; font-size: 14px; }
    .doc-table th { background: #f5f5f5; padding: 10px 14px; text-align: left; font-size: 12px; font-weight: 600; color: #666; border-bottom: 2px solid #e0e0e0; }
    .doc-table td { padding: 12px 14px; border-bottom: 1px solid #f5f5f5; }
    .doc-table tr:hover td { background: #fafafa; }
    .empty-state { text-align: center; padding: 40px; color: #aaa; font-size: 14px; }
  `]
})
export class UploadComponent implements OnInit {
  userId = 'user123';
  documentType = 'passport';
  selectedFile: File | null = null;
  isDragging = false;
  isUploading = false;
  errorMessage = '';
  successMessage = '';
  uploadedDocId = '';
  documentStatus: Document | null = null;
  documents: Document[] = [];

  constructor(private documentService: DocumentService) {}

  ngOnInit() {
    this.loadDocuments();
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files?.length) this.selectedFile = input.files[0];
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    this.isDragging = true;
  }

  onDrop(event: DragEvent) {
    event.preventDefault();
    this.isDragging = false;
    if (event.dataTransfer?.files.length) this.selectedFile = event.dataTransfer.files[0];
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
  }

  uploadDocument() {
    if (!this.selectedFile || !this.userId) return;
    this.isUploading = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.documentService.uploadDocument(this.selectedFile, this.userId, this.documentType).subscribe({
      next: (res: UploadResponse) => {
        this.isUploading = false;
        this.successMessage = 'Document uploaded! Verification pipeline started.';
        if (res.documentId) {
          this.uploadedDocId = res.documentId;
          setTimeout(() => this.checkStatus(), 2000);
        }
        this.loadDocuments();
      },
      error: (err) => {
        this.isUploading = false;
        this.errorMessage = err.error?.message || 'Upload failed. Is the API Gateway running on port 3000?';
      }
    });
  }

  checkStatus() {
    if (!this.uploadedDocId) return;
    this.documentService.getDocumentStatus(this.uploadedDocId).subscribe({
      next: (doc) => { this.documentStatus = doc; },
      error: () => {}
    });
  }

  loadDocuments() {
    this.documentService.getAllDocuments(this.userId).subscribe({
      next: (docs) => { this.documents = docs; },
      error: () => {}
    });
  }
}
