/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useEffect, useRef, useState } from "react";

/** Owner-supplied logo. Hides itself when the URL fails to load so guests never see a broken image. */
export function SpaLogo({ src, alt }: { src: string; alt: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // A server-rendered image can fail before hydration attaches onError.
    const image = ref.current;
    setFailed(Boolean(image && image.complete && image.naturalWidth === 0));
  }, [src]);

  return (
    // eslint-disable-next-line @next/next/no-img-element -- arbitrary owner-supplied host; next/image needs an allowlist
    <img
      ref={ref}
      src={src}
      alt={alt}
      hidden={failed}
      onLoad={() => setFailed(false)}
      onError={() => setFailed(true)}
      className="h-12 w-auto max-w-[12rem] object-contain"
    />
  );
}
