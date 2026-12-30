import { PageNote, PageTitle } from '../ui/PageTitle';
import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { fromLocal, toLocal, when } from '../dates';
import type { Post } from '../landing/api';
import { PostView } from '../landing/BlogPage';
import { card, Tag } from '../participation/common';
import { landingUrl } from '../place';
import { useOpening } from '../router';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { api } from './api';
import { suggestSlug } from './slug';
import { texts } from './texts';

const t = texts.blog;

/** Los artículos del blog: escribir, programar y publicar. */
export function Posts() {
  const [posts, error, setPosts] = useLoad(api.posts, 'posts');
  const [editing, setEditing] = useState<string | null>(null);
  const post = posts?.find((p) => p.id === editing) ?? null;
  useOpening(true, () => setEditing('new'));
  const add = <Button onClick={() => setEditing('new')}>{t.write}</Button>;
  return (
    <main className="page-frame grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <PageTitle>{t.title}</PageTitle>
          <PageNote>{t.detail}</PageNote>
        </div>
        {editing === null && add}
      </div>
      {editing !== null ? (
        <Editor
          key={editing}
          post={post}
          categories={[...new Set((posts ?? []).map((p) => p.category))].sort((a, b) =>
            a.localeCompare(b, 'es'),
          )}
          onSaved={(list, id) => {
            setPosts(list);
            setEditing(id);
          }}
          onBack={() => setEditing(null)}
        />
      ) : (
        <Loaded value={posts} error={error}>
          {(list) =>
            list.length === 0 ? (
              <Empty action={add}>{t.empty}</Empty>
            ) : (
              <ul className="grid gap-4">
                {list.map((item) => (
                  <li key={item.id} className={card}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="grid min-w-0 flex-1 basis-56 gap-1">
                        <h2 className="text-xl font-bold break-words">{item.title}</h2>
                        <p className="text-muted">
                          {item.category}
                          {item.published_at && ` · ${when(item.published_at)}`}
                        </p>
                      </div>
                      <Tag ok={stateOf(item) === 'live'} warn={stateOf(item) !== 'live'}>
                        {t.states[stateOf(item)]}
                      </Tag>
                    </div>
                    <div className="flex flex-wrap items-center gap-4">
                      <Button
                        look="plain"
                        aria-label={`${t.edit}: ${item.title}`}
                        onClick={() => setEditing(item.id)}
                      >
                        {t.edit}
                      </Button>
                      {stateOf(item) === 'live' && (
                        <a
                          href={`${landingUrl()}blog/${item.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-11 items-center underline"
                        >
                          {t.see}
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      )}
    </main>
  );
}

const stateOf = (post: Post) =>
  post.published_at === null
    ? 'draft'
    : Date.parse(fromLocal(toLocal(post.published_at)) ?? '') > Date.now()
      ? 'waiting'
      : 'live';

function Editor({
  post,
  categories,
  onSaved,
  onBack,
}: {
  post: Post | null;
  /** Las que ya usa algún artículo. */
  categories: string[];
  onSaved: (list: Post[], id: string | null) => void;
  onBack: () => void;
}) {
  const [draft, setDraft] = useState({
    title: post?.title ?? '',
    slug: post?.slug ?? '',
    summary: post?.summary ?? '',
    category: post?.category ?? categories[0] ?? t.firstCategory,
    body: post?.body ?? '',
    at: toLocal(post?.published_at ?? null),
  });
  /** Se está escribiendo una que todavía no está en la lista. */
  const [isNew, setIsNew] = useState(false);
  const [saved, setSaved] = useState(false);
  const [removing, setRemoving] = useState(false);
  const change = (next: Partial<typeof draft>) => {
    setDraft((now) => ({ ...now, ...next }));
    setSaved(false);
  };
  const save = async (published_at: string | null) => {
    const { data, id } = await api.savePost(post?.id ?? null, {
      title: draft.title,
      slug: draft.slug,
      summary: draft.summary,
      category: draft.category,
      body: draft.body,
      published_at,
    });
    change({ at: toLocal(published_at) });
    setSaved(true);
    setIsNew(false);
    onSaved(data, id);
  };
  const publish = useSubmit(() => save(fromLocal(draft.at) ?? new Date().toISOString()));
  const keep = useSubmit(() => save(null));
  const fields = { ...publish.fields, ...keep.fields };
  const problem = publish.message ?? keep.message;
  const field = (name: 'title' | 'slug' | 'summary' | 'category' | 'body') => ({
    value: draft[name],
    error: fields[name],
    onChange: (e: { target: { value: string } }) => change({ [name]: e.target.value }),
  });
  return (
    <div className="grid gap-6">
      <Button look="plain" className="justify-self-start" onClick={onBack}>
        {t.back}
      </Button>
      <div className="grid items-start gap-8 lg:grid-cols-2">
        <div className="grid gap-6">
          <form onSubmit={publish.onSubmit} noValidate className="grid gap-5">
            {problem && <Notice>{problem}</Notice>}
            <Field
              label={t.heading}
              maxLength={90}
              {...field('title')}
              onChange={(e) =>
                // La dirección sigue al título hasta que se publica o se cambia a mano
                change({
                  title: e.target.value,
                  ...(post === null && draft.slug === suggestSlug(draft.title)
                    ? { slug: suggestSlug(e.target.value) }
                    : {}),
                })
              }
            />
            <Field label={t.slug} hint={t.slugHint} maxLength={80} {...field('slug')} />
            <TextArea
              label={t.summary}
              hint={t.summaryHint}
              rows={2}
              maxLength={200}
              {...field('summary')}
            />
            <Select
              label={t.category}
              options={{
                ...Object.fromEntries(
                  (categories.length > 0 ? categories : [t.firstCategory]).map((c) => [c, c]),
                ),
                '': t.newCategory,
              }}
              value={isNew ? '' : draft.category}
              error={isNew ? undefined : fields.category}
              onChange={(e) => {
                setIsNew(e.target.value === '');
                change({ category: e.target.value });
              }}
            />
            {isNew && (
              <Field label={t.categoryName} maxLength={40} autoFocus {...field('category')} />
            )}
            <TextEditor
              size="full"
              label={t.body}
              rows={16}
              maxLength={20000}
              value={draft.body}
              error={fields.body}
              onChange={(body) => change({ body })}
            />
            <Field
              label={t.at}
              hint={t.atHint}
              type="datetime-local"
              value={draft.at}
              error={fields.published_at}
              onChange={(e) => change({ at: e.target.value })}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={publish.busy || keep.busy}>
                {post?.published_at ? t.saveLive : t.publish}
              </Button>
              <Button look="plain" disabled={publish.busy || keep.busy} onClick={keep.run}>
                {post?.published_at ? t.unpublish : t.saveDraft}
              </Button>
              <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
                {saved && t.saved}
              </p>
            </div>
          </form>
          {post === null ? (
            <p className="text-muted">{t.imageLater}</p>
          ) : (
            <>
              <Picture post={post} onSaved={(list) => onSaved(list, post.id)} />
              <Button look="plain" className="justify-self-start" onClick={() => setRemoving(true)}>
                {t.remove}
              </Button>
            </>
          )}
        </div>
        <figure className="grid gap-2 lg:sticky lg:top-4">
          <figcaption className="font-semibold">{t.preview}</figcaption>
          <div inert className="border-line max-h-[80dvh] overflow-y-auto rounded-2xl border-2 p-5">
            <PostView
              post={{
                ...draft,
                title: draft.title || t.heading,
                image: post?.image ?? null,
                published_at: fromLocal(draft.at),
              }}
            />
          </div>
        </figure>
      </div>
      {removing && post && (
        <Confirm
          title={t.removeAsk(post.title)}
          detail={t.removeDetail}
          action={t.removeYes}
          onConfirm={async () => onSaved(await api.removePost(post.id), null)}
          onClose={() => setRemoving(false)}
        />
      )}
    </div>
  );
}

function Picture({ post, onSaved }: { post: Post; onSaved: (list: Post[]) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const form = useSubmit(async () => {
    onSaved(await api.savePostImage(post.id, file));
    setFile(null);
  });
  return (
    <form onSubmit={form.onSubmit} noValidate className="border-line grid gap-3 border-t pt-5">
      <Field
        label={t.image}
        hint={texts.landing.imageHint}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="py-2.5"
        error={form.fields.image ?? form.message ?? undefined}
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" look="plain" disabled={form.busy || file === null}>
          {t.saveImage}
        </Button>
        {post.image && file === null && (
          <Button look="plain" disabled={form.busy} onClick={form.run}>
            {texts.landing.removeImage}
          </Button>
        )}
      </div>
    </form>
  );
}
