/**
 * The ONE production registration site for the app-agent seam (Spec #3289, Landing A,
 * ST-2).
 *
 * Every registered application's agent-readable surface is registered here, exactly
 * once, keyed by id. This is the single call site of `registerAppAgent` in product
 * code — a second one would re-open "which registration is authoritative" (G-525).
 *
 * The registry is populated by the eager `allApplications` barrel (each
 * `applications/<id>/index.ts` calls `registerApplication` as a module side effect),
 * so importing the barrel first guarantees every app is present. The enumeration is
 * deduped by id (`dedupeByApplicationId`), so a double-registered app contributes ONE
 * source, matching the check's denominator.
 */
import '../../applications/allApplications';
import { dedupeByApplicationId, getApplications } from '../../applications/applicationRegistry';
import { registerAppAgent } from './index';

/**
 * Register every application's agent-readable surface with the seam.
 *
 * Idempotent and safe to call more than once (registration is keyed by id), but the
 * production caller (`main.tsx`) calls it exactly once.
 */
export function registerAppAgents(): void {
  for (const app of dedupeByApplicationId(getApplications())) {
    registerAppAgent(app.id, { components: () => app.agentComponents() });
  }
}
