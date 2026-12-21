import { useState } from "react";
import type { Config } from "./search";
export function Connection({
  spec,
  csv,
  online,
  setOnline,
}: {
  spec: Config;
  csv: string;
  online: boolean;
  setOnline: (v: boolean) => void;
}) {
  const [url, U] = useState(import.meta.env.VITE_API_URL || ""),
    [token, T] = useState(""),
    [id, I] = useState("lab-v1"),
    [job, J] = useState(""),
    [data, D] = useState(""),
    [pending, P] = useState(false);
  async function request(path: string, body?: unknown) {
    P(true);
    try {
      const base = new URL(url);
      if (
        base.protocol !== "https:" &&
        !(
          base.protocol === "http:" &&
          ["localhost", "127.0.0.1"].includes(base.hostname)
        )
      )
        throw Error("Use HTTPS or localhost");
      const res = await fetch(base.origin + "/api/v1/" + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          ...(token ? { Authorization: "Bearer " + token } : {}),
          "Content-Type":
            typeof body === "string" ? "text/csv" : "application/json",
        },
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        body: typeof body === "string" ? body : JSON.stringify(body),
      });
      const result = await res.json();
      if (!res.ok) throw Error(JSON.stringify(result));
      if (path === "health" && result.status !== "UP")
        throw Error("Health check failed");
      setOnline(true);
      D(JSON.stringify(result, null, 2));
      if (path.endsWith("/verify")) J(result.id);
      if (path === "receipts/import" && result[0]?.jobId) J(result[0].jobId);
    } catch (e) {
      setOnline(false);
      D("Request failed · browser lab available. " + String(e));
    } finally {
      P(false);
    }
  }
  const key = "policies/" + encodeURIComponent(id);
  return (
    <section className="card pad">
      <h2>Connect to Spring Boot</h2>
      <p>
        Only connect to a server you trust. Credentials stay in this tab. The
        public site runs all lab calculations in your browser.
      </p>
      <div className="fields">
        <label>
          API origin
          <input
            type="url"
            value={url}
            placeholder="https://api.example.org"
            onChange={(e) => {
              U(e.target.value);
              setOnline(false);
            }}
          />
        </label>
        <label>
          Admin bearer token
          <input
            type="password"
            autoComplete="off"
            value={token}
            onChange={(e) => T(e.target.value)}
          />
        </label>
        <button disabled={pending} onClick={() => request("health")}>
          Check connection
        </button>
      </div>
      {online && (
        <>
          <p>
            Last health check succeeded. Actions below send the current lab
            source, search configuration or receipt CSV to this server.
          </p>
          <div className="fields">
            <label>
              Policy ID
              <input value={id} onChange={(e) => I(e.target.value)} />
            </label>
            <label>
              Job ID
              <input value={job} onChange={(e) => J(e.target.value)} />
            </label>
          </div>
          <div className="actions">
            {(
              [
                [
                  "Compile on server",
                  "policies/compile",
                  { source: spec.source },
                ],
                ["Save draft", "policies", { id, source: spec.source }],
                ["Validate", key + "/validate", {}],
                [
                  "Verify",
                  key + "/verify",
                  {
                    initial: spec.initial,
                    limit: spec.limit,
                    seed: spec.seed,
                    ceiling: spec.ceiling,
                  },
                ],
                ["Publish", key + "/publish", {}],
                ["Retire", key + "/retire", {}],
                ["Roll back", key + "/rollback", {}],
                ["Policies", "policies"],
                ["Import current CSV", "receipts/import", csv],
                ["Poll job", "jobs/" + encodeURIComponent(job)],
                ["Cases", "reconciliation/cases"],
                ["Audit", "audit"],
              ] as [string, string, unknown?][]
            ).map(([title, path, body]) => (
              <button
                key={title}
                disabled={pending || !token || (title === "Poll job" && !job)}
                onClick={() => request(path, body)}
              >
                {title}
              </button>
            ))}
          </div>
        </>
      )}
      {data && <pre role="status">{data}</pre>}
    </section>
  );
}
