import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="container-page max-w-md py-20 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-stone-600">The page you are looking for does not exist or is no longer available.</p>
      <Link href="/" className="btn btn-primary mt-6">
        Back to the shop
      </Link>
    </div>
  );
}
