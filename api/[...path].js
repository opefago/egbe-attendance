import { handleRequest } from "../server/app.mjs"

export default async function handler(req, res) {
  try {
    await handleRequest(req, res, { serveFiles: false })
  } catch (error) {
    console.error(error)
    if (!res.headersSent) {
      res.statusCode = 500
      res.setHeader("Content-Type", "application/json; charset=utf-8")
      res.end(JSON.stringify({ error: error.message || "Server error" }))
    }
  }
}
