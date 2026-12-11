import React from 'react';
import { preloginLang } from '../../lib/business';
import { pick } from '../../lib/i18n';

/** If a screen crashes, show a friendly message with a reload button instead of a blank page. The khata stays saved. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const lang = preloginLang();
    const L = (h: string, e: string, hi: string) => pick(lang, h, e, hi);
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-4 text-center">
        <div className="bg-white rounded-3xl border border-line shadow-xl p-6 max-w-sm space-y-3">
          <h1 className="text-lg font-black text-brand-900">{L('Kuch gadbad ho gayi', 'Something went wrong', 'कुछ गड़बड़ हो गई')} 😕</h1>
          <p className="text-sm text-muted">{L('Aapka khata surakshit hai. Page dobara kholein.', 'Your khata is safe. Please reload the page.', 'आपका खाता सुरक्षित है। पेज दोबारा खोलें।')}</p>
          <button onClick={() => window.location.reload()} className="w-full py-3 rounded-xl bg-brand-900 text-white font-bold">
            {L('Dobara kholein', 'Reload', 'दोबारा खोलें')}
          </button>
        </div>
      </div>
    );
  }
}
