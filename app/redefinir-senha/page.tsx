import { requireAuth } from '@/lib/data';
import RedefinirSenhaForm from './RedefinirSenhaForm';

export default async function RedefinirSenhaPage() {
  const { email } = await requireAuth();
  return <RedefinirSenhaForm userEmail={email} />;
}
