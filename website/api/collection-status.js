import { failure } from "../server/archive.js";
import { collectionStatus } from "../server/collector.js";

export default async function status(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).end();
  try {
    const result = await collectionStatus();
    const alarm = result.overdue || ["failed", "interrupted"].includes(result.state);
    return res.status(alarm ? 503 : 200).json(result);
  } catch (error) {
    // The code says which kind of outage it is. The message stays in the log.
    const code = failure(error);
    console.error("JOBS_STATUS_FAILED", { code, message:error.message });
    return res.status(503).json({ state: "unavailable", code });
  }
}
