import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";
import { defineConfig } from "vitest/config";

// The network comes from the root .env, the connection seam of the project.
// The provider keys come from app/.env and stay on the dev server: the proxy
// adds them to each request, so they never reach the browser bundle.
export default defineConfig(({ command, mode }) => {
  const seam = loadEnv(mode, "..", "");
  const secrets = loadEnv(mode, ".", "");
  const network = seam.CARDANO_NETWORK || "preprod";
  const koiosHost = network === "mainnet" ? "api.koios.rest" : `${network}.koios.rest`;
  // A production build always reads through Koios, the provider that public/_redirects
  // proxies on a static host. The Demeter key only applies to the dev server's proxy.
  const demeterKey = command === "serve" ? secrets.DEMETER_API_KEY : undefined;
  const koiosPath = `/koios-${network}`;
  const demeterPath = `/demeter-${network}`;

  return {
    plugins: [react(), nodePolyfills()],
    define: {
      __NETWORK__: JSON.stringify(network),
      __PROVIDER_PATH__: JSON.stringify(demeterKey ? `${demeterPath}/api/v0` : `${koiosPath}/api/v1`),
      __PROVIDER_KIND__: JSON.stringify(demeterKey ? "demeter" : "koios"),
    },
    build: {
      target: "esnext",
      // @harmoniclabs/cbor is CommonJS with circular requires, where a class extends one
      // that is still loading. Strict requires load every CommonJS module in Node's order.
      commonjsOptions: { strictRequires: true },
    },
    optimizeDeps: { esbuildOptions: { target: "esnext" } },
    resolve: { dedupe: ["@meshsdk/core", "@contracts-library/meshjs"] },
    server: {
      // The app imports the off-chain package and its settings.json from the project root.
      fs: { allow: [".."] },
      proxy: {
        [koiosPath]: {
          target: `https://${koiosHost}`,
          changeOrigin: true,
          rewrite: (path) => path.slice(koiosPath.length),
          headers: secrets.KOIOS_TOKEN
            ? { authorization: `Bearer ${secrets.KOIOS_TOKEN}` }
            : undefined,
        },
        ...(demeterKey && {
          [demeterPath]: {
            target: `https://${demeterKey}.cardano-${network}.blockfrost-m1.demeter.run`,
            changeOrigin: true,
            rewrite: (path) => path.slice(demeterPath.length),
          },
        }),
      },
    },
    test: { environment: "node", include: ["src/**/*.test.ts"] },
  };
});
