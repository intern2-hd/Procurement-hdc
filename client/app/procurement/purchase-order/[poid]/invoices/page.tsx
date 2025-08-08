
import InvoiceDetailView from '@/components/invoice-detail-view';

/**
 * NOTE: The following implementation is based on the pattern in the user-provided
 * image. This is an unconventional approach for handling route parameters in Next.js.
 * Typically, `params` is a simple object, not a Promise. If this does not resolve
 * the error, the root cause may be elsewhere.
 */

// Based on the image, we define the type for `params` as a Promise.
type PageParams = Promise<{ poid: string }>;

// The props for the page component now use the Promise-based type.
interface InvoicesPageProps {
  params: PageParams;
}

/**
 * Page component to display invoices for a specific purchase order.
 *
 * This version has been modified to follow the async/await pattern shown
 * in the user's image. The component is now `async` and it `await`s the
 * params prop.
 */
export default async function InvoicesPage({ params }: InvoicesPageProps) {
  // Per the image's pattern, we `await` the `params` prop to get the `poid`.
  // At runtime, Next.js passes a plain object for `params`, so the `await`
  // will resolve immediately with the object itself. The typing as a Promise
  // might cause type-checking errors.
  const { poid } = await params;

  return (
    <main className="container mx-auto py-10">
      {/* Pass the lowercase `poid` to the client component */}
      <InvoiceDetailView poId={poid} />
    </main>
  );
}
