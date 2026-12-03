import type { Metadata } from 'next';
import { AdminPanel } from '@/components/shirts/AdminPanel';

export const metadata: Metadata = { title: 'Shirts admin · CSE-D', robots: { index: false, follow: false } };

export default function AdminPage() {
  return <AdminPanel />;
}
