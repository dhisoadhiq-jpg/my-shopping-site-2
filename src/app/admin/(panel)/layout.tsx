import type { Metadata } from 'next';
import Link from 'next/link';
import { SubmitButton } from '@/components/ui';
import { requireStaff, ROLE_LABELS, type Permission } from '@/lib/auth';
import { adminSignOut } from '../auth-actions';
import { AdminNav } from './nav';

export const metadata: Metadata = { title: { default: 'Admin', template: '%s · Fihaara admin' }, robots: { index: false, follow: false } };

const LINKS: { href: string; label: string; permission: Permission }[] = [
  { href: '/admin', label: 'Dashboard', permission: 'dashboard.view' },
  { href: '/admin/orders', label: 'Orders', permission: 'orders.view' },
  { href: '/admin/products', label: 'Products', permission: 'catalog.read' },
  { href: '/admin/stock', label: 'Stock', permission: 'catalog.read' },
  { href: '/admin/categories', label: 'Categories', permission: 'products.manage' },
  { href: '/admin/customers', label: 'Customers', permission: 'customers.manage' },
  { href: '/admin/users', label: 'Users & roles', permission: 'users.manage' },
  { href: '/admin/settings', label: 'Settings', permission: 'settings.manage' },
  { href: '/admin/audit', label: 'Audit log', permission: 'audit.view' },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  const links = LINKS.filter((l) => staff.can(l.permission)).map(({ href, label }) => ({ href, label }));

  return (
    <div className="min-h-screen bg-stone-50 lg:grid lg:grid-cols-[230px_1fr]">
      <aside className="print:hidden border-b border-stone-200 bg-white lg:min-h-screen lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between px-4 py-4 lg:block">
          <Link href="/admin" className="text-lg font-semibold text-brand-800">
            Fihaara admin
          </Link>
          <p className="text-xs text-stone-500 lg:mt-1">
            {staff.email} · {ROLE_LABELS[staff.role] ?? staff.role}
          </p>
        </div>
        <AdminNav links={links} />
        <div className="flex gap-2 px-4 py-4 lg:flex-col">
          <Link href="/" className="btn btn-sm" target="_blank">
            View shop
          </Link>
          <form action={adminSignOut}>
            <SubmitButton className="btn btn-sm w-full">Sign out</SubmitButton>
          </form>
        </div>
      </aside>
      <main className="min-w-0 p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}
