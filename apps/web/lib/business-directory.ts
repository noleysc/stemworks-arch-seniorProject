import { listVentures } from "@/lib/auth/ventures";
import { prisma } from "@/lib/db";
import { JADE_EXPERIENCES, JADE_FLOWERS, PAMPERED_SOUL } from "@/lib/tenancy";

export async function businessDirectory() {
  const ventures = listVentures();
  const tenants = await prisma.tenant.findMany({
    where: { key: { in: ventures.map(item => item.key) } },
    select: { key: true, isActive: true, ventures: {
      where: { key: { in: [PAMPERED_SOUL.key, JADE_FLOWERS.key, JADE_EXPERIENCES.key] } },
      select: { appearance: { select: { logoUrl: true } } },
    } },
  });
  return ventures.map(item => {
    const tenant = tenants.find(row => row.key === item.key);
    return { ...item, isActive: tenant?.isActive ?? true,
      logo: tenant?.ventures.find(row => row.appearance?.logoUrl)?.appearance?.logoUrl ?? null };
  });
}
