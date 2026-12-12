import { createServer } from "node:http"
import { handleRequest, getServerInfo } from "./app.mjs"

const PORT = Number(process.env.PORT || 8787)

function listen() {
  const server = createServer((req, res) => {
    handleRequest(req, res).catch((error) => {
      console.error(error)
      try {
        const message = error.message || "Server error"
        const payload = Buffer.from(message, "utf8")
        res.writeHead(500, {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Length": payload.length,
        })
        res.end(payload)
      } catch {
        /* response already closed */
      }
    })
  })

  server.listen(PORT, "127.0.0.1", () => {
    const info = getServerInfo()
    console.log(`LISTENING http://localhost:${PORT}/`)
    console.log(`Attendance ${info.sheetsId} gid=${info.sheetGid}`)
    console.log(`Allowlist ${info.allowlistId} gid=${info.allowlistGid}`)
    console.log(
      `Credentials ${info.credentialsPath} (${info.hasCredentials ? "found" : "MISSING"})`,
    )
  })

  server.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
      console.error(`Port ${PORT} is in use. Set PORT in .env or stop the other process.`)
      process.exit(1)
    }
    throw error
  })
}

listen()
