/**
 * Shows a message the way WhatsApp will: *bold*, _italic_, line breaks kept, long links wrapped
 * inside the bubble instead of overflowing it.
 */
import React from 'react';

function renderLine(line: string, key: number) {
  const parts: React.ReactNode[] = [];
  const re = /(\*[^*\n]+\*|_[^_\n]+_|https?:\/\/\S+|upi:\/\/\S+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(line))) {
    if (m.index > last) parts.push(line.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('*')) parts.push(<b key={i++}>{tok.slice(1, -1)}</b>);
    else if (tok.startsWith('_')) parts.push(<i key={i++} className="text-gray-500">{tok.slice(1, -1)}</i>);
    else parts.push(<span key={i++} className="text-[#027EB5] underline break-all">{tok}</span>);
    last = m.index + tok.length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return (
    <span key={key}>
      {parts}
      {'\n'}
    </span>
  );
}

export const WhatsAppText: React.FC<{ text: string; className?: string }> = ({ text, className }) => (
  <p className={`whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${className ?? ''}`}>{text.split('\n').map(renderLine)}</p>
);

/** WhatsApp-style chat bubble with the time. */
export const WhatsAppBubble: React.FC<{ text: string }> = ({ text }) => (
  <div className="p-4 rounded-2xl bg-[#E5DDD5]/60 border border-emerald-100 min-h-[140px]">
    <div className="bg-white p-3.5 rounded-2xl rounded-tl-xs shadow-sm text-xs sm:text-sm text-[#123D31] max-w-[95%] leading-relaxed font-devanagari min-w-0">
      <WhatsAppText text={text} />
      <span className="text-[10px] text-gray-400 block text-right mt-1">
        {new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
      </span>
    </div>
  </div>
);
