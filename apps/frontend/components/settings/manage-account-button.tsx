"use client";

import { useClerk } from "@clerk/nextjs";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ManageAccountButton() {
  const { openUserProfile } = useClerk();

  return (
    <Button
      type="button"
      variant="secondary"
      onClick={() => openUserProfile()}
      aria-haspopup="dialog"
      className="min-h-touch-target w-full sm:min-h-control sm:w-auto"
    >
      <Settings2 aria-hidden="true" className="h-4 w-4" />
      Manage account
    </Button>
  );
}
