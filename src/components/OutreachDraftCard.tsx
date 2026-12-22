'use client';

import { useState } from 'react';

// Outreach stays a draft in the dashboard. "Send email" opens the user's own mail app
// with the text filled in; nothing is sent until they press send there.
export function OutreachDraftCard({ title, company, message, founder = false }: { title: string; company: string; message: string; founder?: boolean }) {
  const [subject, setSubject] = useState(`Interest in ${title} — ${company}`);
  const [body, setBody] = useState(message);
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');

  async function copy() {
    try { await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`); setNote('Copied.'); }
    catch { setNote('Select the text and copy it manually.'); }
  }
  function send() {
    window.location.href = `mailto:${encodeURIComponent(to.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setNote('Opened in your email app. Nothing is sent until you press send there.');
  }

  return <div className="card document-status-card">
    <div className="kicker">{founder ? 'Founder outreach' : 'Outreach draft'}</div>
    <h3>{founder ? 'Short founder note' : 'Message to the hiring team'}</h3>
    <label className="field-label">To (optional)<input className="input" type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@company.com" /></label>
    <label className="field-label">Subject<input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
    <textarea className="input" rows={8} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Editable outreach draft" />
    <div className="document-actions">
      <button className="btn" type="button" onClick={copy}>Copy</button>
      <button className="btn primary" type="button" onClick={send}>Send email</button>
      <button className="btn" type="button" onClick={() => { setBody(message); setNote('Reset to the generated draft.'); }}>Reset</button>
    </div>
    {note ? <p className="small muted">{note}</p> : <p className="small muted">Review before sending. The dashboard never sends messages on its own.</p>}
  </div>;
}
