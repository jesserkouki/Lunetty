"use client";

import FrameAdvisorChat from "./Chat";

export default function FloatingAdvisor({ onClose }: { onClose: () => void }) {
  return <FrameAdvisorChat compact onClose={onClose} />;
}
