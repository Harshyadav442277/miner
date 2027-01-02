import type { IncomingMessage, ServerResponse } from "node:http";
import { handleRequest } from "../src/handler.js";

/** vercel.json sends every path here, so routing lives in handler.ts alone. */
export default (req: IncomingMessage, res: ServerResponse): Promise<void> => handleRequest(req, res);
