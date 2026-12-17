import { ListSkeleton } from "@/components/page-skeleton";

// /cuentas: KPIs de saldo y teselas en rejilla.
export default function Loading() {
  return <ListSkeleton tiles stats />;
}
