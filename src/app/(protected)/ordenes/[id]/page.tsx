'use client';

import { use, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Spinner } from '@/components/ui/Spinner';

export default function OrdenDetalleRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();

  useEffect(() => {
    router.replace(`/ordenes?ot=${encodeURIComponent(id)}`);
  }, [id, router]);

  return (
    <div className="flex-1 flex flex-col items-center justify-center bg-[#FAF9F6]">
      <Spinner size="md" />
      <span className="text-[13px] text-[#6B7472] mt-2">Abriendo orden...</span>
    </div>
  );
}
