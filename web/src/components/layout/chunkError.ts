/** A lazy page whose chunk no longer exists after a deploy. */
export function isChunkLoadError(error: Error): boolean {
  return /dynamically imported module|Importing a module script failed|Failed to fetch|ChunkLoadError/i.test(
    `${error.name} ${error.message}`,
  );
}
