import { Helmet } from 'react-helmet-async';
import { PLATFORM_NAME } from '@roomdekho/shared';

export function Seo({ title, description, image, noindex }) {
  const full = title ? `${title} · ${PLATFORM_NAME}` : `${PLATFORM_NAME} – Find Your Perfect PG & Room`;
  return (
    <Helmet>
      <title>{full}</title>
      {description && <meta name="description" content={description} />}
      <meta property="og:title" content={full} />
      {description && <meta property="og:description" content={description} />}
      {image && <meta property="og:image" content={image} />}
      <meta property="og:type" content="website" />
      {noindex && <meta name="robots" content="noindex" />}
    </Helmet>
  );
}
