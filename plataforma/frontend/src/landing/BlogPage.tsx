import { ArrowLeft, ArrowRight } from 'lucide-react';

import { day } from '../dates';
import { hrefOf } from '../router';
import { Loaded } from '../ui/Loaded';
import { RichText } from '../ui/RichText';
import { useLoad } from '../ui/useLoad';
import { fetchPost, fetchPosts, type Landing, type Post, type PostCard } from './api';
import { Band, Closing, PageHead } from './blocks';
import { useHead } from './head';
import { pages } from './pages';
import { Go, H2, WIDE } from './parts';
import type { PageProps } from './ProductPages';
import { texts } from './texts';

const t = texts.blog;

/** Todos los artículos publicados. */
export function PostList({ landing, ...head }: PageProps) {
  const [posts, error] = useLoad(fetchPosts, 'posts');
  return (
    <>
      <PageHead label={t.title} {...head} />
      <section className={`${WIDE} py-14.5 @[820px]:py-22`}>
        <Loaded value={posts} error={error}>
          {(list) => (list.length === 0 ? <p>{t.empty}</p> : <PostCards posts={list} />)}
        </Loaded>
      </section>
      <Closing landing={landing} />
    </>
  );
}

export function PostCards({ posts, under = 'h2' }: { posts: PostCard[]; under?: 'h2' | 'h3' }) {
  const Heading = under;
  return (
    <ul className="grid gap-5 @[820px]:grid-cols-3">
      {posts.map((post) => (
        <li key={post.id} className="grid">
          <Go
            to={`${pages.blog}/${post.slug}`}
            className="group border-line border-t-site-amber bg-surface hover:border-brand flex flex-col gap-2 rounded-xl border border-t-4 p-6.5 no-underline"
          >
            <span className="text-brand-ink text-sm font-semibold">{post.category}</span>
            <Heading className="text-[1.3rem] leading-tight font-bold tracking-[-0.02em] break-words">
              {post.title}
            </Heading>
            <span className="text-muted break-words">{post.summary}</span>
            <span className="text-brand-ink mt-auto flex min-h-11 items-center gap-2 font-semibold">
              {t.read}
              <ArrowRight aria-hidden="true" className="size-4" />
            </span>
          </Go>
        </li>
      ))}
    </ul>
  );
}

/** Un artículo, y otros para seguir leyendo. */
export function Article({ slug, landing }: { slug: string; landing: Landing }) {
  const [post, error] = useLoad((signal) => fetchPost(slug, signal), slug);
  const others = landing.posts.filter((one) => one.slug !== slug).slice(0, 3);
  useHead(post ? `${post.title} · NexoSkill` : 'NexoSkill', post?.summary ?? '');
  return (
    <>
      <div className="mx-auto grid max-w-200 gap-4.5 px-[max(1.125rem,4cqw)] pt-14 pb-17.5">
        <Go
          to={pages.blog}
          className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold no-underline"
        >
          <ArrowLeft aria-hidden="true" className="size-5" /> {t.all}
        </Go>
        <Loaded value={post} error={error}>
          {(shown) => <PostView post={shown} />}
        </Loaded>
      </div>
      {others.length > 0 && (
        <Band tone="tint">
          <h2 className={`${H2} mb-6.5`}>{t.next}</h2>
          <PostCards posts={others} under="h3" />
        </Band>
      )}
      <Closing landing={landing} />
    </>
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
