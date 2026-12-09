'use client';

/**
 * Add or edit a member record.
 *
 * Two details here are easy to get wrong and expensive when you do:
 *
 * 1. **A patch sends only what changed.** The API refuses an empty patch, and
 *    `socials` replaces wholesale rather than merging — so sending a partial
 *    socials object would silently delete the links left out. This form sends
 *    the complete object, and only when one of the five actually differs.
 * 2. **The photo is uploaded before the record is written.** /uploads returns
 *    a URL, and that URL is what the member record stores. If the upload
 *    fails, nothing is saved, so a member is never created pointing at an
 *    image that does not exist.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Loader2 } from 'lucide-react';
import Modal from '../components/Modal';
import { Photo } from '../components/ui';
import {
  useCreateTeamMember,
  useTenure,
  useUpdateTeamMember,
  useUploadImage,
} from '../lib/api/hooks';
import {
  ACCENTS,
  SOCIAL_KEYS,
  TEAM_CATEGORIES,
  TEAM_CATEGORY_LABELS,
  type Accent,
  type SocialKey,
  type TeamCategory,
  type TeamMember,
  type TeamMemberPatch,
  type TeamSocials,
} from '../lib/api/types';
import { accentFromColor, ACCENT_HEX } from '../lib/accents';
import { formatBytes, shrinkImage } from '../lib/image';
import { slugError, slugify, sortOrderError, tenureError, urlError } from '../lib/validate';
import styles from './MemberDialog.module.css';

const SOCIAL_LABELS: Record<SocialKey, string> = {
  linkedin: 'LinkedIn',
  twitter: 'X / Twitter',
  github: 'GitHub',
  instagram: 'Instagram',
  website: 'Personal site',
};

interface FormState {
  name: string;
  slug: string;
  role: string;
  category: TeamCategory;
  accent: Accent;
  tenure: string;
  sortOrder: string;
  socials: Record<SocialKey, string>;
  /** The stored URL: either carried over, or returned by a fresh upload. */
  imageUrl: string | null;
}

const EMPTY_SOCIALS: Record<SocialKey, string> = {
  linkedin: '',
  twitter: '',
  github: '',
  instagram: '',
  website: '',
};

function initialState(member: TeamMember | null, defaultTenure: string): FormState {
  if (!member) {
    return {
      name: '',
      slug: '',
      role: '',
      category: 'technical',
      accent: 'blue',
      tenure: defaultTenure,
      sortOrder: '',
      socials: { ...EMPTY_SOCIALS },
      imageUrl: null,
    };
  }

  return {
    name: member.name,
    slug: member.slug,
    role: member.role,
    category: (TEAM_CATEGORIES as readonly string[]).includes(member.category)
      ? (member.category as TeamCategory)
      : 'technical',
    // The API never returns the accent name, only the colour it resolved to.
    accent: accentFromColor(member.color),
    tenure: member.tenure,
    sortOrder: String(member.sortOrder),
    socials: { ...EMPTY_SOCIALS, ...member.socials },
    imageUrl: member.image ?? null,
  };
}

export default function MemberDialog({
  target,
  defaultTenure,
  onClose,
}: {
  target: TeamMember | 'new' | null;
  defaultTenure: string;
  onClose: () => void;
}) {
  const member = target === 'new' || target === null ? null : target;
  const isNew = target === 'new';

  return (
    <Modal
      open={target !== null}
      title={isNew ? 'Add member' : 'Edit member'}
      subtitle={member?.name}
      onClose={onClose}
      width="wide"
    >
      {target !== null && (
        <Form
          key={member?.id ?? 'new'}
          member={member}
          defaultTenure={defaultTenure}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

function Form({
  member,
  defaultTenure,
  onClose,
}: {
  member: TeamMember | null;
  defaultTenure: string;
  onClose: () => void;
}) {
  const tenure = useTenure();
  const create = useCreateTeamMember();
  const update = useUpdateTeamMember();
  const upload = useUploadImage();

  const [form, setForm] = useState<FormState>(() => initialState(member, defaultTenure));
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  /** Slug follows the name while adding, until the slug is edited by hand. */
  const slugTouched = useRef(member !== null);
  useEffect(() => {
    if (slugTouched.current) return;
    setForm((current) => ({ ...current, slug: slugify(current.name) }));
  }, [form.name]);

  const busy = create.isPending || update.isPending || upload.isPending || preparing;
  const writeError = create.error ?? update.error ?? upload.error ?? null;

  const errors = useMemo(() => {
    const socialErrors: Partial<Record<SocialKey, string>> = {};
    for (const key of SOCIAL_KEYS) {
      const message = urlError(form.socials[key]);
      if (message) socialErrors[key] = message;
    }

    return {
      name: form.name.trim() ? null : 'A name is required.',
      role: form.role.trim() ? null : 'A role is required.',
      slug: slugError(form.slug.trim()),
      tenure: tenureError(form.tenure.trim()),
      sortOrder: sortOrderError(form.sortOrder),
      socials: socialErrors,
    };
  }, [form]);

  const invalid =
    Boolean(errors.name || errors.role || errors.slug || errors.tenure || errors.sortOrder) ||
    Object.keys(errors.socials).length > 0;

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  /** Downscale, upload, and keep the URL. The record is not written yet. */
  const onPickFile = async (file: File | undefined) => {
    if (!file) return;

    setPhotoNote(null);
    setPreparing(true);
    const prepared = await shrinkImage(file);
    setPreparing(false);

    upload.mutate(
      { file: prepared, prefix: 'team' },
      {
        onSuccess: (stored) => {
          set('imageUrl', stored.url);
          setPhotoNote(`Uploaded ${prepared.name} · ${formatBytes(stored.bytes)}`);
          if (fileInput.current) fileInput.current.value = '';
        },
      },
    );
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (invalid || busy) return;

    const socials: TeamSocials = {};
    for (const key of SOCIAL_KEYS) {
      const value = form.socials[key].trim();
      if (value) socials[key] = value;
    }

    if (!member) {
      create.mutate(
        {
          slug: form.slug.trim(),
          name: form.name.trim(),
          role: form.role.trim(),
          category: form.category,
          accent: form.accent,
          tenure: form.tenure.trim(),
          imageUrl: form.imageUrl,
          socials,
          ...(form.sortOrder.trim() ? { sortOrder: Number(form.sortOrder) } : {}),
        },
        { onSuccess: onClose },
      );
      return;
    }

    // Only what changed. An empty patch is a 400 from the API, which is the
    // right answer to pressing Save without editing anything.
    const patch: TeamMemberPatch = {};
    if (form.name.trim() !== member.name) patch.name = form.name.trim();
    if (form.slug.trim() !== member.slug) patch.slug = form.slug.trim();
    if (form.role.trim() !== member.role) patch.role = form.role.trim();
    if (form.category !== member.category) patch.category = form.category;
    if (form.accent !== accentFromColor(member.color)) patch.accent = form.accent;
    if (form.tenure.trim() !== member.tenure) patch.tenure = form.tenure.trim();
    if (Number(form.sortOrder || 0) !== member.sortOrder) {
      patch.sortOrder = Number(form.sortOrder || 0);
    }
    if ((form.imageUrl ?? null) !== (member.image ?? null)) patch.imageUrl = form.imageUrl;

    // Compared as a whole, and sent as a whole: this field replaces rather
    // than merges, so a partial object would delete the links left out.
    const existing = JSON.stringify(normalise(member.socials));
    if (JSON.stringify(normalise(socials)) !== existing) patch.socials = socials;

    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }

    update.mutate({ id: member.id, patch }, { onSuccess: onClose });
  };

  return (
    <form onSubmit={submit} noValidate>
      <div className={styles.grid}>
        <div className="stack">
          <div className="field">
            <label className="label" htmlFor="member-name">
              Name
            </label>
            <input
              id="member-name"
              className={errors.name ? 'input input-invalid' : 'input'}
              value={form.name}
              maxLength={160}
              onChange={(event) => set('name', event.target.value)}
            />
            {errors.name && <p className="field-error">{errors.name}</p>}
          </div>

          <div className="field">
            <label className="label" htmlFor="member-role">
              Role
            </label>
            <input
              id="member-role"
              className={errors.role ? 'input input-invalid' : 'input'}
              value={form.role}
              maxLength={160}
              onChange={(event) => set('role', event.target.value)}
            />
            {errors.role && <p className="field-error">{errors.role}</p>}
          </div>

          <div className="field">
            <label className="label" htmlFor="member-slug">
              Slug
            </label>
            <input
              id="member-slug"
              className={errors.slug ? 'input input-invalid' : 'input'}
              value={form.slug}
              onChange={(event) => {
                slugTouched.current = true;
                set('slug', event.target.value);
              }}
            />
            {errors.slug ? (
              <p className="field-error">{errors.slug}</p>
            ) : (
              <p className="hint">Unique within a session. Changing it changes their URL.</p>
            )}
          </div>

          <div className={styles.pair}>
            <div className="field">
              <label className="label" htmlFor="member-category">
                Team
              </label>
              <select
                id="member-category"
                className="select"
                value={form.category}
                onChange={(event) => set('category', event.target.value as TeamCategory)}
              >
                {TEAM_CATEGORIES.map((name) => (
                  <option key={name} value={name}>
                    {TEAM_CATEGORY_LABELS[name]}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label className="label" htmlFor="member-sort">
                Sort order
              </label>
              <input
                id="member-sort"
                className={errors.sortOrder ? 'input input-invalid' : 'input'}
                value={form.sortOrder}
                inputMode="numeric"
                placeholder="0"
                onChange={(event) => set('sortOrder', event.target.value)}
              />
              {errors.sortOrder && <p className="field-error">{errors.sortOrder}</p>}
            </div>
          </div>

          <div className={styles.pair}>
            <div className="field">
              <label className="label" htmlFor="member-tenure">
                Session
              </label>
              <input
                id="member-tenure"
                className={errors.tenure ? 'input input-invalid' : 'input'}
                value={form.tenure}
                list="member-sessions"
                onChange={(event) => set('tenure', event.target.value)}
              />
              <datalist id="member-sessions">
                {tenure.data?.tenures.map(({ tenure: known }) => (
                  <option key={known} value={known} />
                ))}
              </datalist>
              {errors.tenure && <p className="field-error">{errors.tenure}</p>}
            </div>

            <div className="field">
              <span className="label">Accent</span>
              <div className={styles.accentRow}>
                {ACCENTS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    title={name}
                    aria-label={name}
                    aria-pressed={form.accent === name}
                    className={
                      form.accent === name ? `${styles.swatch} ${styles.swatchOn}` : styles.swatch
                    }
                    style={{ backgroundColor: ACCENT_HEX[name] }}
                    onClick={() => set('accent', name)}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="stack">
          <div className="field">
            <span className="label">Photo</span>
            <div className={styles.photoBox}>
              <Photo src={form.imageUrl} name={form.name || 'New member'} size={84} />
              <div className="stack-sm">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => fileInput.current?.click()}
                >
                  {upload.isPending || preparing ? (
                    <Loader2 size={13} className={styles.spin} aria-hidden="true" />
                  ) : (
                    <ImagePlus size={13} aria-hidden="true" />
                  )}
                  {form.imageUrl ? 'Replace' : 'Upload'}
                </button>

                {form.imageUrl && (
                  <button
                    type="button"
                    className="btn-quiet danger"
                    disabled={busy}
                    onClick={() => {
                      set('imageUrl', null);
                      setPhotoNote(null);
                    }}
                  >
                    Remove photo
                  </button>
                )}
              </div>
            </div>

            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              className="sr-only"
              onChange={(event) => void onPickFile(event.target.files?.[0])}
            />

            <p className="hint">
              {photoNote ??
                'Square headshots work best. Large photos are resized to 1200px here before upload.'}
            </p>
          </div>

          <fieldset className={styles.socialSet}>
            <legend className="label">Links</legend>
            {SOCIAL_KEYS.map((key) => (
              <div className="field" key={key}>
                <label className="hint" htmlFor={`social-${key}`}>
                  {SOCIAL_LABELS[key]}
                </label>
                <input
                  id={`social-${key}`}
                  className={errors.socials[key] ? 'input input-invalid' : 'input'}
                  value={form.socials[key]}
                  placeholder="https://"
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      socials: { ...current.socials, [key]: event.target.value },
                    }))
                  }
                />
                {errors.socials[key] && <p className="field-error">{errors.socials[key]}</p>}
              </div>
            ))}
          </fieldset>
        </div>
      </div>

      {writeError && (
        <p className={`field-error ${styles.formError}`}>{writeError.fieldSummary}</p>
      )}

      <div className={styles.actions}>
        <button type="button" className="btn-quiet" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="btn btn-dark" disabled={busy || invalid}>
          {busy ? 'Saving…' : member ? 'Save changes' : 'Create member'}
        </button>
      </div>
    </form>
  );
}

/** Sorted keys with empties dropped, so two socials objects compare by value. */
function normalise(socials: TeamSocials): [string, string][] {
  return SOCIAL_KEYS.filter((key) => socials[key]?.trim()).map((key) => [
    key,
    socials[key]!.trim(),
  ]);
}
