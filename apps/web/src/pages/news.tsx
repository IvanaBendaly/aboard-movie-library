import { Link } from 'react-router-dom';
import { useSession } from '../lib/session';
import { NewsLinks, useNews } from '../components/ai';
import {
  EmptyState,
  ErrorState,
  Loading,
  PageHeading,
} from '../components/common';
export function News() {
  const news = useNews();
  const { user } = useSession();
  return (
    <>
      <PageHeading
        eyebrow="FROM THE LAST 30 DAYS"
        title="In the news"
        description="Headlines about films in your catalog. They link to other sites and may contain spoilers."
      />
      {news.isPending ? (
        <Loading label="Loading headlines…" />
      ) : news.error ? (
        <ErrorState error={news.error} retry={() => void news.refetch()} />
      ) : news.data.data.length ? (
        <div className="max-w-4xl">
          <NewsLinks items={news.data.data} films />
          {!user && (
            <Link
              to="/login?next=/news"
              className="mt-6 inline-block text-sm text-primary underline"
            >
              Sign in to see every movie for your age
            </Link>
          )}
        </div>
      ) : (
        <EmptyState title="No headlines right now">
          No recent headlines mention the films available to you.
        </EmptyState>
      )}
    </>
  );
}
