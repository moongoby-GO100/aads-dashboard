import { writeFileSync } from "node:fs";

const [fingerprint, ...extra] = process.argv.slice(2);
if (extra.length || !/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(fingerprint ?? "")) {
  console.error("Expected one uppercase colon-separated SHA-256 certificate fingerprint");
  process.exit(1);
}

const statements = [{
  relation: ["delegate_permission/common.handle_all_urls"],
  target: {
    namespace: "android_app",
    package_name: "kr.newtalk.aads.agent",
    sha256_cert_fingerprints: [fingerprint],
  },
}];
writeFileSync(new URL("../public/.well-known/assetlinks.json", import.meta.url), `${JSON.stringify(statements, null, 2)}\n`);
