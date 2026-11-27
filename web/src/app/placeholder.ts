import { Component } from '@angular/core';

// Temporary M0 page. Replaced by the kiosk shell in M2.
@Component({
  selector: 'app-placeholder',
  template: `
    <main class="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#0A2A5E] text-white">
      <h1 class="text-5xl font-bold">Sahayak</h1>
      <p class="text-2xl text-[#FFC629]">Kiosk coming soon</p>
    </main>
  `,
})
export class Placeholder {}
