import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import handler from "./api/mail.js";
const types = {
  "/index.html": "text/html; charset=utf-8",
  "/mail.js": "text/javascript",
  "/style.css": "text/css",
  "/logo.svg": "image/svg+xml",
};
export const server = createServer(async (req, res) => {
  try {
    const path = req.url === "/" ? "/index.html" : req.url;
    if (path === "/api/mail") {
      let text = "";
      req.setEncoding("utf8");
      for await (const data of req) {
        text += data;
        if (text.length > 150000) throw Error();
      }
      req.body = JSON.parse(text || "{}");
      return await handler(req, res);
    }
    if (!Object.hasOwn(types, path)) {
      res.writeHead(404);
      return res.end();
    }
    const data = await readFile("public" + path);
    res.writeHead(200, { "Content-Type": types[path] });
    res.end(data);
  } catch {
    res.writeHead(400);
    res.end();
  }
});
if (
  process.argv[1]?.endsWith("/server.js") ||
  process.argv[1]?.endsWith("\\server.js")
)
  server.listen(process.env.PORT || 3000, "127.0.0.1");
