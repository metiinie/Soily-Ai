"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";

export default function HarvestRedirectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  useEffect(() => {
    router.replace(`/plots/${id}?artifact=harvest`);
  }, [id, router]);

  return null;
}
