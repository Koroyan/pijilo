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
  const products = adminCatalog();
  const counts = {
    orders: orderCounts().paid ?? 0,
    requests: requestCounts().new ?? 0,
    // Counted products running low (0 … low) and products sold "to order" that still have to come in.
    low: products.filter((p) => p.stock !== null && p.stock >= 0 && p.stock <= low && !p.hidden).length,
    owed: products.filter((p) => p.stock !== null && p.stock < 0).length,
  };
  return (
    <AdminShell counts={counts} testMode={market.payment.testMode}>
      {children}
    </AdminShell>
  );
}
