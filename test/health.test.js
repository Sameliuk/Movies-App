import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import net from "node:net"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

function getFreePort() {
    return new Promise((resolve, reject) => {
        const srv = net.createServer()
        srv.unref()
        srv.on("error", reject)
        srv.listen(0, "127.0.0.1", () => {
            const { port } = srv.address()
            srv.close(() => resolve(port))
        })
    })
}

function startServer(port, dbPath) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, ["app.js"], {
            cwd: root,
            env: {
                ...process.env,
                PORT: String(port),
                DB_PATH: dbPath,
                JWT_SECRET: process.env.JWT_SECRET || "test-secret",
            },
            stdio: ["ignore", "pipe", "pipe"],
        })
        let output = ""
        const onData = (chunk) => {
            output += chunk
            if (output.includes("Server is running")) {
                resolve(child)
            }
        }
        child.stdout.on("data", onData)
        child.stderr.on("data", onData)
        child.on("error", reject)
        child.on("exit", (code) => {
            reject(new Error(`server exited early with code ${code}:\n${output}`))
        })
    })
}

test("GET /health returns 200 and {\"status\":\"ok\"}", async (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), "health-test-"))
    const port = await getFreePort()
    const server = await startServer(port, path.join(dir, "test.sqlite"))
    t.after(() => {
        server.kill()
        rmSync(dir, { recursive: true, force: true })
    })

    const res = await fetch(`http://127.0.0.1:${port}/health`)
    assert.equal(res.status, 200)
    assert.match(res.headers.get("content-type") ?? "", /application\/json/)
    assert.deepEqual(await res.json(), { status: "ok" })
})
