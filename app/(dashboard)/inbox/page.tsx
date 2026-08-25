"use client";

import React, { Suspense } from "react";
import InboxContent from "./InboxContent";

export default function InboxPage() {
  return (
    <Suspense fallback={<div className="text-xs text-zinc-400 p-4">Loading inbox...</div>}>
      <InboxContent />
    </Suspense>
  );
}
