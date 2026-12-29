import { SignIn } from "@clerk/nextjs";
import { randomUUID } from "node:crypto";
import { connection } from "next/server";

import AuthHandoffMarker from "@/components/auth/auth-handoff-marker";

export default async function Page() {
  await connection();
  const handoff = randomUUID();
  const completionUrl = `/auth/complete?flow=sign-in&handoff=${handoff}`;

  return (
    <section className="flex min-h-[calc(100vh-5rem)] items-center justify-center bg-landing-bg px-4 py-12 sm:py-16">
      <div className="flex w-full justify-center">
        <AuthHandoffMarker flow="sign-in" handoff={handoff} />
        <SignIn fallbackRedirectUrl={completionUrl} />
      </div>
    </section>
  );
}
