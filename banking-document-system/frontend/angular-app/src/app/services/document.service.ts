/**
 * DocumentService
 * Handles all HTTP communication with the API Gateway.
 *
 * All requests go through http://localhost:3000/api (the gateway),
 * which proxies them to the correct microservice.
 */
import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError, interval } from 'rxjs';
import { switchMap, takeWhile, catchError, startWith } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { Document, UploadResponse, QRResponse, DocumentStatus } from '../models/document.model';

@Injectable({ providedIn: 'root' })
export class DocumentService {
  private readonly api = environment.apiUrl;

  constructor(private http: HttpClient) {}

  /**
   * Upload a document to the Upload Service via the API Gateway.
   * @param file      The file to upload (PDF/PNG/JPG ≤ 5MB)
   * @param userId    The user's ID
   * @param docType   The type of document
   */
  upload(file: File, userId: string, docType: string): Observable<UploadResponse> {
    const form = new FormData();
    form.append('file', file);
    form.append('userId', userId);
    form.append('documentType', docType);
    return this.http
      .post<UploadResponse>(`${this.api}/documents/upload`, form)
      .pipe(catchError(this.handleError));
  }

  /**
   * Get a single document's current status.
   */
  getDocument(id: string): Observable<Document> {
    return this.http
      .get<Document>(`${this.api}/documents/${id}`)
      .pipe(catchError(this.handleError));
  }

  /**
   * List all documents.
   */
  listDocuments(): Observable<Document[]> {
    return this.http
      .get<Document[]>(`${this.api}/documents`)
      .pipe(catchError(this.handleError));
  }

  /**
   * Fetch QR code for a verified document.
   */
  getQRCode(documentId: string): Observable<QRResponse> {
    return this.http
      .get<QRResponse>(`${this.api}/qr/${documentId}`)
      .pipe(catchError(this.handleError));
  }

  /**
   * Poll document status every 3 seconds until it reaches a terminal state.
   * Stops when status === 'verified' or 'rejected'.
   */
  pollDocumentStatus(id: string): Observable<Document> {
    const terminalStates: DocumentStatus[] = ['verified', 'rejected'];
    return interval(3000).pipe(
      startWith(0),
      switchMap(() => this.getDocument(id)),
      takeWhile(
        (doc) => !terminalStates.includes(doc.status),
        true // emit the last (terminal) value
      ),
      catchError(this.handleError)
    );
  }

  private handleError(err: HttpErrorResponse) {
    const message =
      err.error?.error || err.error?.message || err.message || 'Unknown error';
    return throwError(() => new Error(message));
  }
}
