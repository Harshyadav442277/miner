import { createServer } from "node:http";
import { handleRequest } from "./handler.js";

const port = Number(process.env.PORT ?? 8090);
createServer((req, res) => void handleRequest(req, res)).listen(port, () => process.stdout.write(`listening on :${port}\n`));
