import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { UploadComponent } from './upload/upload.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, UploadComponent],
  template: `
    <div class="app-shell">
      <header class="app-header">
        <div class="header-inner">
          <div class="logo">
            <span class="logo-icon">🏦</span>
            <span class="logo-text">Banking Document Verification</span>
          </div>
          <div class="header-status">
            <span class="status-dot"></span>
            <span>System Online</span>
          </div>
        </div>
      </header>
      <main class="app-main">
        <app-upload></app-upload>
      </main>
      <footer class="app-footer">
        <p>Banking Document Verification System &copy; 2026 — Enterprise Microservices Platform</p>
      </footer>
    </div>
  `,
  styles: [`
    .app-shell {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
    }
    .app-header {
      background: linear-gradient(135deg, #1a237e 0%, #283593 100%);
      color: white;
      padding: 0 24px;
      height: 64px;
      display: flex;
      align-items: center;
      box-shadow: 0 2px 8px rgba(0,0,0,0.2);
    }
    .header-inner {
      width: 100%;
      max-width: 1200px;
      margin: 0 auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .logo {
      display: flex;
      align-items: center;
      gap: 12px;
      font-size: 18px;
      font-weight: 600;
    }
    .logo-icon { font-size: 24px; }
    .header-status {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      opacity: 0.9;
    }
    .status-dot {
      width: 8px;
      height: 8px;
      background: #69f0ae;
      border-radius: 50%;
      animation: pulse 2s infinite;
    }
    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.4; }
    }
    .app-main {
      flex: 1;
      padding: 32px 24px;
      max-width: 1200px;
      margin: 0 auto;
      width: 100%;
    }
    .app-footer {
      background: #1a237e;
      color: rgba(255,255,255,0.6);
      text-align: center;
      padding: 16px;
      font-size: 12px;
    }
  `]
})
export class AppComponent {}
