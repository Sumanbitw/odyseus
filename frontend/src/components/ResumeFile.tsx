import { useEffect, useRef, useState } from 'react';
import { fetchResume, uploadResume, type ExtractedResume } from '../api/client';
import { Button, ErrorNote, Field, Modal } from './ui';

const RESUME_ACCEPT = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Pick a résumé, store it, and hand back whatever could be read from it. */
export function ResumePicker({
  onParsed, hint = 'PDF or Word. Empty fields below are filled from the file, and you can correct them.',
}: {
  onParsed: (fileId: string, extracted: ExtractedResume) => void;
  hint?: string;
}) {
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const [name, setName] = useState('');
  return (
    <Field label="Resume" hint={hint}>
      <input
        type="file"
        accept={RESUME_ACCEPT}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setPending(true);
          setError(null);
          try {
            const result = await uploadResume(file);
            setName(result.resumeFile.fileName);
            onParsed(result.resumeFile.id, result.extracted);
          } catch (err) {
            setError(err);
          } finally {
            setPending(false);
          }
        }}
      />
      {pending && <span className="field-hint">Reading the resume…</span>}
      {name && !pending && <span className="field-hint">{name}</span>}
      <ErrorNote error={error} />
    </Field>
  );
}

/** A link the browser is allowed to open. file:// paths are not. */
export function webResumeUrl(url?: string | null) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  return url;
}

/** File name from a local path that was saved instead of the file itself. */
export function localResumeName(url?: string | null) {
  if (!url || webResumeUrl(url)) return null;
  const raw = url.replace(/^file:\/\//i, '');
  const name = raw.split(/[/\\]/).filter(Boolean).pop() || raw;
  try { return decodeURIComponent(name); } catch { return name; }
}

/** Opens a stored resume in the page, or a web link in a new tab. */
export function OpenResume({ resumeFileId, resumeUrl }: { resumeFileId?: string | null; resumeUrl?: string | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [viewer, setViewer] = useState<{ url: string; name: string } | null>(null);
  const viewerRef = useRef(viewer);
  viewerRef.current = viewer;
  useEffect(() => () => {
    if (viewerRef.current) URL.revokeObjectURL(viewerRef.current.url);
  }, []);

  const webUrl = webResumeUrl(resumeUrl);
  if (!resumeFileId && !webUrl) return null;

  function close() {
    if (viewer) URL.revokeObjectURL(viewer.url);
    setViewer(null);
  }

  async function open() {
    setError(null);
    if (!resumeFileId && webUrl) {
      window.open(webUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    setBusy(true);
    try {
      if (!resumeFileId) return;
      const file = await fetchResume(resumeFileId);
      const url = URL.createObjectURL(file.blob);
      const pdf = file.mime.includes('pdf') || file.fileName.toLowerCase().endsWith('.pdf');
      if (pdf) {
        if (viewer) URL.revokeObjectURL(viewer.url);
        setViewer({ url, name: file.fileName });
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = file.fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <Button type="button" size="sm" variant="secondary" busy={busy} onClick={open}>Open resume</Button>
      {error ? <span style={{ display: 'block', marginTop: 6 }}><ErrorNote error={error} /></span> : null}
      {viewer && (
        <Modal title={viewer.name} onClose={close} wide>
          <iframe title={viewer.name} src={viewer.url} style={{ width: '100%', height: '70vh', border: '1px solid var(--line)', borderRadius: 12, background: '#fff' }} />
          <div className="modal-actions">
            <a className="btn btn-secondary btn-sm" href={viewer.url} target="_blank" rel="noreferrer">Open in new tab</a>
            <a className="btn btn-primary btn-sm" href={viewer.url} download={viewer.name}>Download</a>
          </div>
        </Modal>
      )}
    </span>
  );
}
