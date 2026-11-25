
import InvoiceDetailView from '@/components/invoice-detail-view';

/**
 * NOTE: The following implementation is based on the pattern in the user-provided
 * image. This is an unconventional approach for handling route parameters in Next.js.
 * Typically, `params` is a simple object, not a Promise. If this does not resolve
 * the error, the root cause may be elsewhere.
 */

// Based on the image, we define the type for `params` as a Promise.
type PageParams = Promise<{ poid: string }>;

interface InvoicesPageProps {
  params: PageParams;
}

export default async function InvoicesPage({ params }: InvoicesPageProps) {
  const { poid } = await params;

  return (
    <main className="container mx-auto py-10">
      {/* Pass the lowercase `poid` to the client component */}
      <InvoiceDetailView poId={poid} />
    </main>
  );
}
