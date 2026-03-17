import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { UploadResponse, Document } from '../models/document.model';

@Injectable({
  providedIn: 'root'
})
export class DocumentService {
  private apiUrl = 'http://localhost:3000';

  constructor(private http: HttpClient) {}

  uploadDocument(file: File, userId: string, documentType: string): Observable<UploadResponse> {
    const formData = new FormData();
    formData.append('document', file);
    formData.append('userId', userId);
    formData.append('documentType', documentType);
    return this.http.post<UploadResponse>(`${this.apiUrl}/api/documents/upload`, formData);
  }

  getDocumentStatus(documentId: string): Observable<Document> {
  return this.http.get<Document>(`${this.apiUrl}/api/documents/status/${documentId}`);
}

  getAllDocuments(userId: string): Observable<Document[]> {
  return this.http.get<Document[]>(`${this.apiUrl}/api/documents?userId=${userId}`);
}
}