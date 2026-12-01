import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

async function RedirectToStore(): Promise<never> {
  await connection();
  return redirect("/store");
}

export default function FreeDestinationRedirectPage() {
  return (
    <Suspense fallback={null}>
      <RedirectToStore />
    </Suspense>
  );
}
