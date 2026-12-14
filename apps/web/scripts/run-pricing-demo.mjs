/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { pricingDemoEnvironment } from "./pricing-demo-env.mjs";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const child = spawn(process.execPath, [next, "dev", "-H", "127.0.0.1", "-p", "43124"], {
  stdio: "inherit",
  env: {
    ...pricingDemoEnvironment(),
    STEMWORKS_DEMO_NEXT: "true",
    ALLOW_DEMO_LOGIN: "true",
    STAFF_AUTH_REQUIRED: "false",
    STRIPE_SECRET_KEY: "",
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "",
    JADE_EVENTS_STRIPE_SECRET_KEY: "",
    NEXT_PUBLIC_JADE_EVENTS_STRIPE_PUBLISHABLE_KEY: "",
    FORCE_STRIPE_CHARGES: "0",
    MESSAGING_EMAIL_PROVIDER: "demo",
    JADE_EVENTS_MESSAGING_EMAIL_PROVIDER: "demo",
  },
});
child.on("exit", (code) => { process.exitCode = code ?? 1; });
child.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
