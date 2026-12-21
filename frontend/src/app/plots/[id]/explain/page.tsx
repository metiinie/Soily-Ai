"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";

export default function ExplainRedirectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  useEffect(() => {
    const qs = typeof window !== "undefined" ? window.location.search : "";
    router.replace(`/plots/${id}${qs}`);
  }, [id, router]);

  return null;
}
