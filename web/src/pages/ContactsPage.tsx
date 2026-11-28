import React, { useState } from 'react';
import { ArrowDown, ArrowUp, MessageSquare, Pencil, Phone, Plus, Trash2, UserPlus } from 'lucide-react';
import { useKavach } from '../context/KavachContext';
import { api } from '../lib/api';
import type { TrustedContact } from '../types';

const INDIAN_MOBILE_PATTERN = /^(\+91|91|0)?[6-9]\d{9}$/;

function normalizeIndianPhone(raw: string): string {
  const cleaned = raw.replace(/[\s\-().]/g, '');
  if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^0[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned.slice(1)}`;
  if (/^91[6-9]\d{9}$/.test(cleaned)) return `+${cleaned}`;
  return cleaned;
}

export function ContactsPage() {
  const { contacts, setContacts } = useKavach();

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<TrustedContact | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState('Family');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setRelation('Family');
    setError(null);
    setShowForm(true);
  };

  const handlePickFromPhone = async () => {
    setError(null);
    try {
      const nav = navigator as Navigator & {
        contacts?: {
          select: (
            props: string[],
            opts?: { multiple?: boolean },
          ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
        };
      };
      if (!nav.contacts?.select) {
        setError('Contact picker is not supported on this device. Please enter the number manually.');
        return;
      }
      const picked = await nav.contacts.select(['name', 'tel'], { multiple: false });
      if (picked && picked[0]) {
        if (picked[0].name?.[0]) setName(picked[0].name[0]);
        if (picked[0].tel?.[0]) setPhone(normalizeIndianPhone(picked[0].tel[0]));
      }
    } catch {
      setError('Could not read phone contacts. Please enter the number manually.');
    }
  };

  const openEdit = (c: TrustedContact) => {
    setEditing(c);
    setName(c.name);
    setPhone(c.phone);
    setRelation(c.relation);
    setError(null);
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Please enter the contact name.');
      return;
    }

    const cleanedPhone = normalizeIndianPhone(phone);
    if (!INDIAN_MOBILE_PATTERN.test(cleanedPhone)) {
      setError('Enter a valid 10-digit Indian mobile number (e.g. 9876543210 or +919876543210).');
      return;
    }

    setBusy(true);
    try {
      if (editing) {
        const res = await api.updateContact(editing.contactId, {
          name: name.trim(),
          phone: cleanedPhone,
          relation: relation.trim() || 'Trusted Contact',
        });
        setContacts(res.contacts);
      } else {
        const res = await api.createContact({
          name: name.trim(),
          phone: cleanedPhone,
          relation: relation.trim() || 'Trusted Contact',
        });
        setContacts(res.contacts);
      }
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save contact');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (contactId: string) => {
    setBusy(true);
    try {
      const res = await api.deleteContact(contactId);
      setContacts(res.contacts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete contact');
    } finally {
      setBusy(false);
    }
  };

  const movePriority = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= contacts.length) return;
    const copy = [...contacts];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    const reordered = copy.map((c, idx) => ({ ...c, priority: idx + 1 }));
    setContacts(reordered);
    try {
      const res = await api.reorderContacts(reordered.map((c) => c.contactId));
      setContacts(res.contacts);
    } catch {
      // Keep optimistic state if offline briefly
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Trusted Contacts</h1>
          <p className="mt-0.5 text-sm text-ink-muted dark:text-[#9AA1AE]">
            Alerted via SMS in priority order when SOS or Safe Walk triggers.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          disabled={contacts.length >= 10}
          className="flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-sm font-semibold text-paper disabled:opacity-50 dark:bg-[#F4F1EC] dark:text-ink"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSave}
          className="space-y-3 rounded-2xl border border-paper-border bg-white p-4 dark:border-night-border dark:bg-night-surface"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-sans text-base font-semibold">
              {editing ? 'Edit Contact' : 'New Trusted Contact'}
            </h2>
            {!editing && (
              <button
                type="button"
                onClick={handlePickFromPhone}
                className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-paper-border px-2.5 text-xs font-semibold dark:border-night-border"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                Pick from phone
              </button>
            )}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-[#9AA1AE]">
              Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Meera Sharma"
              className="min-h-[48px] w-full rounded-xl border border-paper-border bg-paper px-3 text-sm focus:border-ink focus:outline-none dark:border-night-border dark:bg-night"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-[#9AA1AE]">
              Mobile Number (India +91)
            </label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+919876543210"
              className="min-h-[48px] w-full rounded-xl border border-paper-border bg-paper px-3 text-sm tabular-nums focus:border-ink focus:outline-none dark:border-night-border dark:bg-night"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-[#9AA1AE]">
              Relationship
            </label>
            <input
              type="text"
              value={relation}
              onChange={(e) => setRelation(e.target.value)}
              placeholder="Mother, Sister, Roommate"
              className="min-h-[48px] w-full rounded-xl border border-paper-border bg-paper px-3 text-sm focus:border-ink focus:outline-none dark:border-night-border dark:bg-night"
            />
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-signal-soft p-2.5 text-xs text-signal">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-[50px] flex-1 rounded-xl border border-paper-border text-sm font-semibold dark:border-night-border"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[50px] flex-1 rounded-xl bg-ink text-sm font-semibold text-paper dark:bg-[#F4F1EC] dark:text-ink"
            >
              {busy ? 'Saving...' : 'Save Contact'}
            </button>
          </div>
        </form>
      )}

      {contacts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-paper-border bg-white p-6 text-center text-sm text-ink-muted dark:border-night-border dark:bg-night-surface dark:text-[#9AA1AE]">
          No trusted contacts added yet. Tap Add above to configure your emergency circle.
        </div>
      ) : (
        <ul className="space-y-2.5">
          {contacts.map((c, idx) => (
            <li
              key={c.contactId}
              className="flex items-center justify-between gap-3 rounded-2xl border border-paper-border bg-white p-4 dark:border-night-border dark:bg-night-surface"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-paper-subtle text-xs font-bold tabular-nums dark:bg-night-elevated">
                    {idx + 1}
                  </span>
                  <span className="truncate font-semibold">{c.name}</span>
                  <span className="rounded-md bg-paper-subtle px-2 py-0.5 text-[11px] text-ink-muted dark:bg-night-elevated dark:text-[#9AA1AE]">
                    {c.relation}
                  </span>
                </div>
                <div className="mt-1 pl-8 text-sm tabular-nums text-ink-muted dark:text-[#9AA1AE]">
                  {c.phone}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <a
                  href={`tel:${c.phone}`}
                  aria-label={`Call ${c.name}`}
                  className="flex h-11 w-10 items-center justify-center rounded-lg border border-paper-border text-safe dark:border-night-border"
                >
                  <Phone className="h-4 w-4" aria-hidden="true" />
                </a>
                <a
                  href={`sms:${c.phone}`}
                  aria-label={`Message ${c.name}`}
                  className="flex h-11 w-10 items-center justify-center rounded-lg border border-paper-border text-ink dark:border-night-border dark:text-[#F4F1EC]"
                >
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => movePriority(idx, -1)}
                  aria-label={`Move ${c.name} up in priority`}
                  className="flex h-11 w-10 items-center justify-center rounded-lg border border-paper-border disabled:opacity-30 dark:border-night-border"
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={idx === contacts.length - 1}
                  onClick={() => movePriority(idx, 1)}
                  aria-label={`Move ${c.name} down in priority`}
                  className="flex h-11 w-10 items-center justify-center rounded-lg border border-paper-border disabled:opacity-30 dark:border-night-border"
                >
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(c)}
                  aria-label={`Edit ${c.name}`}
                  className="flex h-11 w-10 items-center justify-center rounded-lg border border-paper-border dark:border-night-border"
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(c.contactId)}
                  aria-label={`Delete ${c.name}`}
                  className="flex h-11 w-10 items-center justify-center rounded-lg border border-paper-border text-signal dark:border-night-border"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
