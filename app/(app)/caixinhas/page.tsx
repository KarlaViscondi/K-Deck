import {
  requireAuth,
  getOrCreateUserSettings,
  getSavingsBoxes,
  getSavingsTransactions,
} from '@/lib/data';
import { calculateSavingsBoxSummary } from '@/lib/calculations';
import { getTodayIsoBR } from '@/lib/months';
import CaixinhasClient from './CaixinhasClient';

export default async function CaixinhasPage() {
  const { supabase, userId } = await requireAuth();
  const todayIso = getTodayIsoBR();

  const [settings, boxes, transactions] = await Promise.all([
    getOrCreateUserSettings(supabase, userId),
    getSavingsBoxes(supabase, userId),
    getSavingsTransactions(supabase, userId),
  ]);

  const txByBox = new Map<string, typeof transactions>();
  for (const tx of transactions) {
    const list = txByBox.get(tx.box_id) ?? [];
    list.push(tx);
    txByBox.set(tx.box_id, list);
  }

  const summaries = boxes.map((box) =>
    calculateSavingsBoxSummary(
      box,
      txByBox.get(box.id) ?? [],
      settings.cdi_annual_rate,
      todayIso
    )
  );

  return (
    <CaixinhasClient
      cdiAnnualRate={settings.cdi_annual_rate}
      initialHideSavings={settings.hide_savings_values}
      summaries={summaries}
    />
  );
}
