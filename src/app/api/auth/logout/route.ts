import { NextResponse } from "next/server";
import { signOutUser } from "@/lib/auth/session";

export async function POST() {
  await signOutUser();
  return NextResponse.json({ ok: true });
}
