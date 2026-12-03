export function FavouritesStatus({
  savedCount,
  loadedCount,
  busy,
  error,
}: {
  savedCount: number;
  loadedCount: number;
  busy: boolean;
  error: string;
}) {
  if (savedCount === 0 || busy) return null;
  if (error)
    return (
      <p className="public-feedback" role="status">
        Your {savedCount} saved {savedCount === 1 ? "mosque is" : "mosques are"}{" "}
        still saved on this device. We could not load the latest information.
        Please try again.
      </p>
    );
  if (loadedCount < savedCount)
    return (
      <p className="public-feedback" role="status">
        Some saved mosques are currently unavailable in the directory. Your
        saved selection has been kept.
      </p>
    );
  return null;
}
