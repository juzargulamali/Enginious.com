import "server-only";
import { supabaseUser } from "@/lib/supabase/server";
import { LEGACY_LIMITS, limitsFromRpc, type BucketLimits } from "@/lib/upload";

/**
 * What the storage buckets accept right now, asked as the signed-in staff user. The database function arrives with the media_phase2
 * migration; when it is missing, fails or answers something unexpected, the earlier 15 MB limits are returned marked as NOT
 * confirmed (see lib/upload.ts). Never throws.
 */
export async function mediaLimits(sb: { rpc: (fn: string) => PromiseLike<{ data: unknown; error: unknown }> }): Promise<BucketLimits> {
  try { return limitsFromRpc(await sb.rpc("cms_media_limits")); } catch { return LEGACY_LIMITS; }
}

/** The same, for a page that has no database client at hand. */
export async function currentMediaLimits(): Promise<BucketLimits> {
  const sb = await supabaseUser();
  return sb ? mediaLimits(sb) : LEGACY_LIMITS;
}
