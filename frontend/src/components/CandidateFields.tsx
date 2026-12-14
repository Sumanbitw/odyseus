import type { ChangeEvent } from 'react';
import type { ExtractedResume } from '../api/client';
import { Field } from './ui';

export interface ProfileDraft {
  name: string;
  email: string;
  phone: string;
  linkedinUrl: string;
  headline: string;
  currentCtc: string;
  expectedCtc: string;
  noticePeriod: string;
  currentLocation: string;
}

export const EMPTY_PROFILE: ProfileDraft = {
  name: '', email: '', phone: '', linkedinUrl: '', headline: '',
  currentCtc: '', expectedCtc: '', noticePeriod: '', currentLocation: '',
};

const KEYS = Object.keys(EMPTY_PROFILE) as (keyof ProfileDraft)[];

/** Copy résumé values into boxes the recruiter has not typed in yet. */
export function fillDraft(current: ProfileDraft, extracted: ExtractedResume): ProfileDraft {
  const next = { ...current };
  for (const key of KEYS) {
    const value = extracted[key as keyof ExtractedResume];
    if (value && !next[key].trim()) next[key] = value;
  }
  return next;
}

export function LinkedInValue({ value }: { value: string | null | undefined }) {
  if (!value) return <>—</>;
  const href = /^https?:\/\//i.test(value) ? value : /linkedin\.com/i.test(value) ? `https://${value.replace(/^\/\//, '')}` : null;
  if (!href) return <>{value}</>;
  return <a href={href} target="_blank" rel="noreferrer">{value.replace(/^https?:\/\/(www\.)?/i, '')}</a>;
}

export function ProfileFields({
  draft, onChange, showIdentity = true,
}: {
  draft: ProfileDraft;
  onChange: (key: keyof ProfileDraft, value: string) => void;
  showIdentity?: boolean;
}) {
  const set = (key: keyof ProfileDraft) => (e: ChangeEvent<HTMLInputElement>) => onChange(key, e.target.value);
  return (
    <>
      {showIdentity && (
        <>
          <Field label="Full name"><input value={draft.name} onChange={set('name')} required /></Field>
          <Field label="Email"><input type="email" value={draft.email} onChange={set('email')} required /></Field>
        </>
      )}
      <div className="form-row">
        <Field label="Phone"><input value={draft.phone} onChange={set('phone')} placeholder="+91 …" /></Field>
        <Field label="LinkedIn"><input value={draft.linkedinUrl} onChange={set('linkedinUrl')} placeholder="https://linkedin.com/in/…" /></Field>
      </div>
      <div className="form-row">
        <Field label="Current location"><input value={draft.currentLocation} onChange={set('currentLocation')} placeholder="Bengaluru" /></Field>
        <Field label="Notice period"><input value={draft.noticePeriod} onChange={set('noticePeriod')} placeholder="30 days" /></Field>
      </div>
      <div className="form-row">
        <Field label="Current CTC"><input value={draft.currentCtc} onChange={set('currentCtc')} placeholder="18 LPA" /></Field>
        <Field label="Expected CTC"><input value={draft.expectedCtc} onChange={set('expectedCtc')} placeholder="24 LPA" /></Field>
      </div>
      {showIdentity && <Field label="Headline"><input value={draft.headline} onChange={set('headline')} placeholder="Backend engineer, 6 yrs" /></Field>}
    </>
  );
}
