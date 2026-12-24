import { ArrowLeft } from 'lucide-react';
import { useEffect } from 'react';

import { day } from '../dates';
import { hrefOf, usePath } from '../router';
import { Loaded } from '../ui/Loaded';
import { RichText } from '../ui/RichText';
import { useLoad } from '../ui/useLoad';
import { fetchPost, fetchPosts, type Post, type PostCard } from './api';
import { texts } from './texts';

const t = texts.blog;

/** El blog de NexoSkill: la lista, o un artículo. */
export function BlogPage() {
  const slug = usePath().split('/')[2] ?? '';
  return (
    <div className="bg-page text-ink min-h-dvh">
      <header className="bg-side text-side-ink">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 px-5 py-3 sm:px-8">
          <a
            href="/"
            className="font-display mr-auto flex min-h-11 items-center text-xl font-bold no-underline"
          >
            {texts.brand}
          </a>
          <a href="/blog" className="flex min-h-11 items-center px-2 font-semibold no-underline">
            {t.title}
          </a>
        </div>
      </header>
      <main className="@container mx-auto max-w-6xl px-5 py-10 sm:px-8">
        {slug === '' ? <List /> : <Article slug={slug} />}
      </main>
    </div>
  );
}

function List() {
  const [posts, error] = useLoad(fetchPosts, 'posts');
  useHead(`${t.title} · NexoSkill`, t.about);
  return (
    <div className="grid gap-8">
      <div className="grid gap-2">
        <h1 className="text-4xl font-bold">{t.title}</h1>
        <p className="text-muted text-lg">{t.about}</p>
      </div>
      <Loaded value={posts} error={error}>
        {(list) => (list.length === 0 ? <p>{t.empty}</p> : <PostCards posts={list} />)}
      </Loaded>
    </div>
  );
}

export function PostCards({ posts, under = 'h2' }: { posts: PostCard[]; under?: 'h2' | 'h3' }) {
  const Heading = under;
  return (
    <ul className="divide-line border-line divide-y border-y">
      {posts.map((post) => (
        <li
          key={post.id}
          className="grid items-start gap-x-8 gap-y-4 py-6 @2xl:grid-cols-[1fr_16rem]"
        >
          {post.image && (
            <img
              src={hrefOf(post.image)}
              alt=""
              loading="lazy"
              className="aspect-video w-full object-cover @2xl:order-last"
            />
          )}
          <div className="grid max-w-prose gap-2">
            <p className="text-muted flex flex-wrap gap-x-4">
              <span>{post.category}</span>
              {post.published_at && <span>{day(post.published_at)}</span>}
            </p>
            <Heading className="text-2xl leading-tight font-bold break-words">
              <a href={`/blog/${post.slug}`} className="no-underline hover:underline">
                {post.title}
              </a>
            </Heading>
            <p className="break-words">{post.summary}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Article({ slug }: { slug: string }) {
  const [post, error] = useLoad((signal) => fetchPost(slug, signal), slug);
  useHead(post ? `${post.title} · NexoSkill` : 'NexoSkill', post?.summary ?? '');
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <a href="/blog" className="flex min-h-11 items-center gap-2 justify-self-start underline">
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.all}
      </a>
      <Loaded value={post} error={error}>
        {(shown) => <PostView post={shown} />}
      </Loaded>
    </div>
  );
}

/** El artículo como lo verá quien lee: también es la vista previa de quien escribe. */
export function PostView({ post }: { post: Omit<Post, 'id' | 'slug'> }) {
  return (
    <article className="grid gap-6">
      <header className="grid gap-3">
        <p className="text-muted">
          {post.category}
          {post.published_at && ` · ${day(post.published_at)}`} · {t.minutes(post.body)}
        </p>
        <h1 className="text-4xl leading-tight font-bold text-balance break-words">{post.title}</h1>
        <p className="text-muted text-xl break-words">{post.summary}</p>
      </header>
      {post.image && (
        <img src={hrefOf(post.image)} alt="" className="w-full rounded-2xl object-cover" />
      )}
      <div className="text-lg break-words">
        <RichText text={post.body} />
      </div>
    </article>
  );
}

/** Lo que muestran la pestaña y los buscadores. */
function useHead(title: string, description: string) {
  useEffect(() => {
    document.title = title;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'description';
      document.head.append(meta);
    }
    meta.content = description;
  }, [title, description]);
}
