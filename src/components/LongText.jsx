import { useState } from 'react';
import { UNKNOWN } from '../format/company.js';

// Long texts (the server allows 5,000 characters) start shortened.
const PREVIEW = 280;

// The server's free text, always rendered as text with its line breaks. `what` names it on the button: "Show the whole note".
export default function LongText({ content, what = 'text', textClass, buttonClass }) {
  const [open, setOpen] = useState(false);
  const text = content ? String(content) : '';
  const long = text.length > PREVIEW;
  if (!text) return <div className={`${textClass} text-secondary`}>{UNKNOWN}</div>;
  return (
    <>
      <div className={textClass}>{long && !open ? `${text.slice(0, PREVIEW)}…` : text}</div>
      {long && <button type="button" className={`btn btn-link btn-sm p-0 ${buttonClass}`} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Show less' : `Show the whole ${what}`}</button>}
    </>
  );
}
