"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";

export default function McpConnectPage() {
  const [token, setToken] = useState<string>("<YOUR_BEARER_TOKEN>");
  const [origin, setOrigin] = useState<string>("https://your-app.vercel.app");
  const [userEmail, setUserEmail] = useState<string | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.mcpToken) setToken(d.mcpToken);
        if (d?.user?.email) setUserEmail(d.user.email);
      })
      .catch(() => {});
  }, []);

  const mcpUrl = `${origin}/mcp`;

  const cursorConfig = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          command: "npx",
          args: [
            "mcp-remote",
            mcpUrl,
            "--header",
            `Authorization: Bearer ${token}`,
          ],
        },
      },
    },
    null,
    2
  );

  return (
    <div className="min-h-screen bg-white">
      <Navbar userEmail={userEmail} />
      <main className="mx-auto max-w-4xl px-6 py-12">
        <p className="font-mono-label text-xs uppercase text-[#75758a]">STATELESS STREAMABLE HTTP</p>
        <h1 className="mt-2 font-display text-4xl text-[#17171c]">Connect your MCP client</h1>
        <p className="mt-3 text-base text-[#616161]">
          Twiggy Genie exposes all 8 typed commerce tools at <code className="text-[#17171c]">{mcpUrl}</code>{" "}
          with per-user bearer authentication.
        </p>

        {!userEmail && (
          <div className="mt-6 rounded-[16px] bg-[#eeece7] p-5 text-sm">
            <Link href="/login" className="font-medium text-[#1863dc] underline">
              Log in
            </Link>{" "}
            to auto-fill your personal bearer token, or mint an automated test token via{" "}
            <code>POST /api/eval/token</code>.
          </div>
        )}

        <div className="mt-8 space-y-6">
          <section className="rounded-[16px] border border-[#e5e7eb] p-6">
            <h2 className="text-xl text-[#17171c]">1. MCP Inspector</h2>
            <p className="mt-1 text-sm text-[#616161]">
              Run <code>npx @modelcontextprotocol/inspector</code>, select <strong>Streamable HTTP</strong>,
              paste <code>{mcpUrl}</code>, and add header:
            </p>
            <pre className="mt-3 overflow-x-auto rounded-[8px] bg-[#17171c] p-4 text-xs text-[#edfce9]">
              {`Authorization: Bearer ${token}`}
            </pre>
          </section>

          <section className="rounded-[16px] border border-[#e5e7eb] p-6">
            <h2 className="text-xl text-[#17171c]">2. Cursor (mcp.json)</h2>
            <pre className="mt-3 overflow-x-auto rounded-[8px] bg-[#17171c] p-4 text-xs text-[#edfce9]">
              {cursorConfig}
            </pre>
          </section>

          <section className="rounded-[16px] border border-[#e5e7eb] p-6">
            <h2 className="text-xl text-[#17171c]">3. Claude Desktop (via mcp-remote)</h2>
            <pre className="mt-3 overflow-x-auto rounded-[8px] bg-[#17171c] p-4 text-xs text-[#edfce9]">
              {claudeConfig}
            </pre>
          </section>
        </div>
      </main>
    </div>
  );
}
