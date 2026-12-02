import { Button } from '../../components/ui/index.jsx';
import { Seo } from '../../lib/useSeo.jsx';

export default function NotFound({ message = 'The page you were looking for does not exist.' }) {
  return (
    <div className="container-page grid min-h-[60vh] place-items-center py-16 text-center">
      <Seo title="Not found" noindex />
      <div>
        <p className="text-6xl font-extrabold text-brand-500">404</p>
        <h1 className="mt-3 text-2xl font-bold">We can't find that page</h1>
        <p className="mt-2 text-slate-600">{message}</p>
        <div className="mt-6 flex justify-center gap-3"><Button to="/search" variant="dark">Browse PGs</Button><Button to="/" variant="outline">Go home</Button></div>
      </div>
    </div>
  );
}
