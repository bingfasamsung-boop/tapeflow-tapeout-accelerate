export { fetchVersionedArtifact } from "./fetchArtifacts.esm.js";

export async function importFetchVersionedArtifact() {
  return import("./fetchArtifacts.esm.js");
}
