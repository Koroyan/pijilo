import { market } from "@/config/market";
import { requireAdmin } from "@/lib/admin/auth";
import { adminCatalog } from "@/lib/server/products";
import { requestCounts } from "@/lib/server/requests";
import { orderCounts } from "@/lib/server/sales";
import { getSettings } from "@/lib/server/settings";
import { AdminShell } from "@/components/admin/AdminShell";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const low = getSettings().lowStock;
  const counts = {
    orders: orderCounts().paid ?? 0,
    requests: requestCounts().new ?? 0,
    low: adminCatalog().filter((p) => p.stock !== null && p.stock <= low && !p.hidden).length,
  };
  return (
    <AdminShell counts={counts} testMode={market.payment.testMode}>
      {children}
    </AdminShell>
  );
}
