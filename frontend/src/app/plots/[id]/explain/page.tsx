"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";

export default function ExplainRedirectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  useEffect(() => {
    const params =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
    params.set("ask", "1");
    router.replace(`/plots/${id}?${params.toString()}`);
  }, [id, router]);

  return null;
}
